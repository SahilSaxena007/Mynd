package app.mynd.recorder

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Base64
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.ByteOrder

// What the service tells the JS module. Set by MyndRecorderModule; the service runs in the same process.
interface RecorderListener {
  fun onAudio(base64: String, seconds: Double)
  fun onStatus(status: Map<String, Any?>)
}

object Recorder {
  @Volatile var listener: RecorderListener? = null
  @Volatile var service: RecorderService? = null
}

// Records 16 kHz mono 16-bit PCM to a WAV file in the app's private storage, and hands each quarter
// second to JS for the live transcript. The file is the source of truth: it is flushed to disk every
// second, so even a recording the system kills mid-way is readable (the server repairs the header).
class RecorderService : Service() {
  companion object {
    const val SAMPLE_RATE = 16000
    const val BYTES_PER_SECOND = SAMPLE_RATE * 2
    const val CHANNEL_ID = "mynd_recording"
    const val NOTIFICATION_ID = 7301
    const val EXTRA_PATH = "path"
    const val EXTRA_MODE = "mode"
  }

  private val lock = Any()
  private var record: AudioRecord? = null
  private var thread: Thread? = null
  @Volatile private var running = false
  @Volatile private var finished = false
  @Volatile var paused = false
    private set
  @Volatile var bytesWritten = 0L
    private set
  var file: File? = null
    private set
  var mode: String = "thought"
    private set
  private var out: FileOutputStream? = null
  private var wakeLock: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val path = intent?.getStringExtra(EXTRA_PATH)
    if (path == null) {
      // Restarted by the system with no recording to resume: nothing to do.
      stopSelf()
      return START_NOT_STICKY
    }
    if (file == null) {
      mode = intent.getStringExtra(EXTRA_MODE) ?: "thought"
      startInForeground()
      begin(File(path))
    }
    return START_NOT_STICKY
  }

  private fun startInForeground() {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.getNotificationChannel(CHANNEL_ID) == null) {
      val channel = NotificationChannel(CHANNEL_ID, "Recording", NotificationManager.IMPORTANCE_LOW)
      channel.description = "Shown while Mynd is listening"
      channel.setShowBadge(false)
      manager.createNotificationChannel(channel)
    }
    val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0
    ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), type)
  }

  private fun buildNotification(): Notification {
    val launch = packageManager.getLaunchIntentForPackage(packageName)
    launch?.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
    val tap = if (launch != null) {
      PendingIntent.getActivity(this, 0, launch, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    } else null
    val what = if (mode == "meeting") "Meeting" else "Thought"
    val builder = NotificationCompat.Builder(this, CHANNEL_ID)
      .setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(if (paused) "Mynd is paused" else "Mynd is listening")
      .setContentText("$what · tap to return to Mynd")
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .setPriority(NotificationCompat.PRIORITY_LOW)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
    if (!paused) {
      builder.setWhen(System.currentTimeMillis() - bytesWritten * 1000L / BYTES_PER_SECOND)
        .setShowWhen(true)
        .setUsesChronometer(true)
    }
    if (tap != null) builder.setContentIntent(tap)
    return builder.build()
  }

  private fun refreshNotification() {
    val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    manager.notify(NOTIFICATION_ID, buildNotification())
  }

  private fun begin(target: File) {
    target.parentFile?.mkdirs()
    file = target
    val stream = FileOutputStream(target)
    stream.write(wavHeader(0L))
    stream.flush()
    out = stream
    val power = getSystemService(Context.POWER_SERVICE) as PowerManager
    val wake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "mynd:recording")
    wake.setReferenceCounted(false)
    wake.acquire(6L * 60L * 60L * 1000L)
    wakeLock = wake
    Recorder.service = this
    if (openMic()) emitStatus("started") else emitStatus("mic_unavailable")
  }

  @SuppressLint("MissingPermission")
  private fun openMic(): Boolean {
    val minBuffer = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val size = maxOf(minBuffer, BYTES_PER_SECOND)
    val created: AudioRecord? = try {
      AudioRecord(MediaRecorder.AudioSource.MIC, SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, size)
    } catch (e: Exception) {
      null
    }
    if (created == null || created.state != AudioRecord.STATE_INITIALIZED) {
      created?.release()
      return false
    }
    created.startRecording()
    record = created
    running = true
    val worker = Thread({ loop(created) }, "mynd-recorder")
    thread = worker
    worker.start()
    return true
  }

  private fun closeMic() {
    running = false
    thread?.join(1500)
    thread = null
    val current = record
    record = null
    if (current != null) {
      try { current.stop() } catch (e: Exception) { }
      current.release()
    }
  }

  private fun loop(source: AudioRecord) {
    val buffer = ByteArray(3200) // 100 ms
    val pending = ByteArrayOutputStream()
    var sinceSync = 0
    var errors = 0
    while (running) {
      val n = source.read(buffer, 0, buffer.size)
      if (n <= 0) {
        if (n < 0) {
          errors += 1
          if (errors == 50) emitStatus("mic_lost")
          try { Thread.sleep(20) } catch (e: InterruptedException) { }
        }
        continue
      }
      errors = 0
      synchronized(lock) {
        out?.write(buffer, 0, n)
        bytesWritten += n
      }
      pending.write(buffer, 0, n)
      sinceSync += n
      if (pending.size() >= 8000) {
        val data = Base64.encodeToString(pending.toByteArray(), Base64.NO_WRAP)
        pending.reset()
        Recorder.listener?.onAudio(data, bytesWritten.toDouble() / BYTES_PER_SECOND)
      }
      if (sinceSync >= BYTES_PER_SECOND) {
        synchronized(lock) {
          out?.flush()
          try { out?.fd?.sync() } catch (e: Exception) { }
        }
        sinceSync = 0
      }
    }
  }

  fun pause(): Boolean {
    if (paused || finished) return false
    closeMic()
    paused = true
    refreshNotification()
    emitStatus("paused")
    return true
  }

  fun resume(): Boolean {
    if (!paused || finished) return false
    paused = false
    val ok = openMic()
    refreshNotification()
    emitStatus(if (ok) "resumed" else "mic_unavailable")
    return ok
  }

  fun changeMode(next: String) {
    mode = next
    refreshNotification()
  }

  fun snapshot(): Map<String, Any?> {
    val f = file
    return mapOf(
      "recording" to !finished,
      "paused" to paused,
      "mode" to mode,
      "seconds" to bytesWritten.toDouble() / BYTES_PER_SECOND,
      "path" to f?.absolutePath,
      "uri" to f?.let { "file://" + it.absolutePath }
    )
  }

  // Closes the file with a correct header and leaves the foreground. Safe to call twice.
  fun finish(): Map<String, Any?> {
    if (!finished) {
      finished = true
      closeMic()
      synchronized(lock) {
        try { out?.flush(); out?.close() } catch (e: Exception) { }
        out = null
      }
      file?.let { patchHeader(it, bytesWritten) }
      wakeLock?.let { if (it.isHeld) it.release() }
      wakeLock = null
      if (Recorder.service === this) Recorder.service = null
      emitStatus("stopped")
      ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
      stopSelf()
    }
    return snapshot()
  }

  override fun onDestroy() {
    finish()
    super.onDestroy()
  }

  private fun emitStatus(event: String) {
    val status = HashMap<String, Any?>(snapshot())
    status["event"] = event
    Recorder.listener?.onStatus(status)
  }

  private fun wavHeader(dataBytes: Long): ByteArray {
    val b = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
    b.put("RIFF".toByteArray(Charsets.US_ASCII))
    b.putInt((36L + dataBytes).toInt())
    b.put("WAVE".toByteArray(Charsets.US_ASCII))
    b.put("fmt ".toByteArray(Charsets.US_ASCII))
    b.putInt(16)
    b.putShort(1.toShort()) // PCM
    b.putShort(1.toShort()) // mono
    b.putInt(SAMPLE_RATE)
    b.putInt(BYTES_PER_SECOND)
    b.putShort(2.toShort()) // block align
    b.putShort(16.toShort()) // bits per sample
    b.put("data".toByteArray(Charsets.US_ASCII))
    b.putInt(dataBytes.toInt())
    return b.array()
  }

  private fun patchHeader(target: File, dataBytes: Long) {
    try {
      RandomAccessFile(target, "rw").use { raf ->
        raf.seek(0)
        raf.write(wavHeader(dataBytes))
      }
    } catch (e: Exception) { }
  }
}
