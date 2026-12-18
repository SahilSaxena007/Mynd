package app.mynd.recorder

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

// JS face of the recorder. Recordings live in the app's private files/recordings/; a sidecar
// <name>.wav.json holds the mode and typed notes. A recording is never deleted: once filed it moves
// to recordings/filed/.
class MyndRecorderModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private fun recordingsDir(): File = File(context.filesDir, "recordings").also { it.mkdirs() }

  override fun definition() = ModuleDefinition {
    Name("MyndRecorder")

    Events("onAudio", "onStatus")

    OnCreate {
      Recorder.listener = object : RecorderListener {
        override fun onAudio(base64: String, seconds: Double) {
          this@MyndRecorderModule.sendEvent("onAudio", mapOf("data" to base64, "seconds" to seconds))
        }
        override fun onStatus(status: Map<String, Any?>) {
          this@MyndRecorderModule.sendEvent("onStatus", status)
        }
      }
    }

    OnDestroy {
      Recorder.listener = null
    }

    AsyncFunction("start") { mode: String ->
      val running = Recorder.service
      if (running != null) {
        return@AsyncFunction running.snapshot()
      }
      val name = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date()) + ".wav"
      val target = File(recordingsDir(), name)
      val intent = Intent(context, RecorderService::class.java)
        .putExtra(RecorderService.EXTRA_PATH, target.absolutePath)
        .putExtra(RecorderService.EXTRA_MODE, mode)
      ContextCompat.startForegroundService(context, intent)
      return@AsyncFunction mapOf(
        "recording" to true, "paused" to false, "mode" to mode, "seconds" to 0.0,
        "path" to target.absolutePath, "uri" to "file://" + target.absolutePath
      )
    }

    Function("pause") {
      return@Function Recorder.service?.pause() ?: false
    }

    Function("resume") {
      return@Function Recorder.service?.resume() ?: false
    }

    Function("setMode") { mode: String ->
      Recorder.service?.changeMode(mode)
      return@Function true
    }

    Function("status") {
      return@Function Recorder.service?.snapshot() ?: mapOf("recording" to false)
    }

    AsyncFunction("stop") {
      return@AsyncFunction Recorder.service?.finish() ?: mapOf("recording" to false)
    }

    Function("writeMeta") { path: String, json: String ->
      val wav = File(path)
      if (wav.parentFile?.canonicalPath != recordingsDir().canonicalPath) return@Function false
      File(path + ".json").writeText(json)
      return@Function true
    }

    // Recordings not yet filed, oldest first, excluding one still being recorded.
    Function("listPending") {
      val active = Recorder.service?.file?.absolutePath
      val files = recordingsDir().listFiles()?.filter { it.isFile && it.name.endsWith(".wav") && it.absolutePath != active }
        ?.sortedBy { it.name } ?: emptyList()
      return@Function files.map { wav ->
        val meta = File(wav.absolutePath + ".json")
        mapOf(
          "path" to wav.absolutePath,
          "uri" to "file://" + wav.absolutePath,
          "name" to wav.name,
          "bytes" to wav.length().toDouble(),
          "seconds" to maxOf(0L, wav.length() - 44L).toDouble() / RecorderService.BYTES_PER_SECOND,
          "meta" to (if (meta.exists()) meta.readText() else null)
        )
      }
    }

    Function("markFiled") { path: String ->
      val wav = File(path)
      if (wav.parentFile?.canonicalPath != recordingsDir().canonicalPath) return@Function false
      val filed = File(recordingsDir(), "filed").also { it.mkdirs() }
      val meta = File(path + ".json")
      val moved = wav.renameTo(File(filed, wav.name))
      if (moved && meta.exists()) meta.renameTo(File(filed, meta.name))
      return@Function moved
    }
  }
}
