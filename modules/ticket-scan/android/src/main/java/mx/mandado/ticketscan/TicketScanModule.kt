package mx.mandado.ticketscan

import android.app.Activity
import android.graphics.Rect
import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.google.mlkit.vision.text.Text
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

private const val SCAN_REQUEST_CODE = 41721

/**
 * Lectura de tickets en el dispositivo (ver docs/adr/0004-dependencias-nativas.md):
 * - recognizeText: OCR con ML Kit (modelo latino incluido), con las cajas de cada línea.
 * - scanDocument: escáner de documentos de Google (recorte y perspectiva) y devuelve las imágenes.
 * Ninguna imagen sale del teléfono.
 */
class TicketScanModule : Module() {
  private var pendingScan: Promise? = null

  override fun definition() = ModuleDefinition {
    Name("TicketScan")

    AsyncFunction("recognizeText") { uri: String, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject(CodedException("ERR_NO_CONTEXT", "El contexto de la app no está disponible", null))
      } else {
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        try {
          val image = InputImage.fromFilePath(context, Uri.parse(uri))
          val width = image.width
          val height = image.height
          recognizer.process(image)
            .addOnSuccessListener { text ->
              recognizer.close()
              promise.resolve(textToMap(text, width, height))
            }
            .addOnFailureListener { error ->
              recognizer.close()
              promise.reject(CodedException("ERR_OCR_FAILED", error.message, error))
            }
        } catch (error: Exception) {
          recognizer.close()
          promise.reject(CodedException("ERR_OCR_INPUT", error.message, error))
        }
      }
    }

    AsyncFunction("scanDocument") { maxPages: Int, promise: Promise ->
      val activity = appContext.currentActivity
      if (activity == null) {
        promise.reject(CodedException("ERR_NO_ACTIVITY", "No hay una pantalla activa para abrir el escáner", null))
      } else if (pendingScan != null) {
        promise.reject(CodedException("ERR_SCAN_IN_PROGRESS", "Ya hay un escaneo en curso", null))
      } else {
        val options = GmsDocumentScannerOptions.Builder()
          .setGalleryImportAllowed(true)
          .setPageLimit(maxPages)
          .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
          .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
          .build()
        GmsDocumentScanning.getClient(options)
          .getStartScanIntent(activity)
          .addOnSuccessListener { intentSender ->
            pendingScan = promise
            try {
              activity.startIntentSenderForResult(intentSender, SCAN_REQUEST_CODE, null, 0, 0, 0)
            } catch (error: Exception) {
              pendingScan = null
              promise.reject(CodedException("ERR_SCAN_LAUNCH", error.message, error))
            }
          }
          .addOnFailureListener { error ->
            promise.reject(CodedException("ERR_SCAN_UNAVAILABLE", error.message, error))
          }
      }
    }

    OnActivityResult { _, (requestCode, resultCode, data) ->
      if (requestCode == SCAN_REQUEST_CODE) {
        val promise = pendingScan
        pendingScan = null
        if (promise != null) {
          val result = if (resultCode == Activity.RESULT_OK) {
            GmsDocumentScanningResult.fromActivityResultIntent(data)
          } else {
            null
          }
          val pages = result?.pages?.map { page -> page.imageUri.toString() } ?: emptyList()
          promise.resolve(mapOf("cancelled" to pages.isEmpty(), "pages" to pages))
        }
      }
    }
  }
}

private fun rectToMap(rect: Rect?): Map<String, Int>? {
  if (rect == null) return null
  return mapOf("left" to rect.left, "top" to rect.top, "right" to rect.right, "bottom" to rect.bottom)
}

private fun textToMap(text: Text, width: Int, height: Int): Map<String, Any?> {
  return mapOf(
    "text" to text.text,
    "width" to width,
    "height" to height,
    "blocks" to text.textBlocks.map { block ->
      mapOf(
        "text" to block.text,
        "frame" to rectToMap(block.boundingBox),
        "lines" to block.lines.map { line ->
          mapOf(
            "text" to line.text,
            "frame" to rectToMap(line.boundingBox),
            "confidence" to line.confidence.toDouble(),
            "angle" to line.angle.toDouble(),
            "elements" to line.elements.map { element ->
              mapOf(
                "text" to element.text,
                "frame" to rectToMap(element.boundingBox),
                "confidence" to element.confidence.toDouble()
              )
            }
          )
        }
      )
    }
  )
}
