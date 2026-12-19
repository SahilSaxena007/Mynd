package app.mynd.recorder

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Android's Share menu (B8): a link shared to Mynd arrives as ACTION_SEND text/plain, either at
// launch (the activity's intent) or while the app is open (a new intent). The text is held until JS
// takes it, once, so the same share is never saved twice.
class MyndShareModule : Module() {
  private var pending: Map<String, String>? = null

  private fun read(intent: Intent?): Map<String, String>? {
    if (intent?.action != Intent.ACTION_SEND || intent.type?.startsWith("text/") != true) return null
    val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
    val subject = intent.getStringExtra(Intent.EXTRA_SUBJECT)?.trim().orEmpty()
    // Mark it read on the intent too, so a recreated activity does not offer it again.
    intent.action = null
    if (text.isEmpty() && subject.isEmpty()) return null
    return mapOf("text" to text, "title" to subject)
  }

  override fun definition() = ModuleDefinition {
    Name("MyndShare")

    Events("onShare")

    OnNewIntent { intent ->
      read(intent)?.let {
        pending = it
        this@MyndShareModule.sendEvent("onShare", it)
      }
    }

    // Returns the share waiting (from launch or a new intent) and forgets it.
    Function("take") {
      val launched = read(appContext.currentActivity?.intent)
      val found = pending ?: launched
      pending = null
      return@Function found
    }
  }
}
