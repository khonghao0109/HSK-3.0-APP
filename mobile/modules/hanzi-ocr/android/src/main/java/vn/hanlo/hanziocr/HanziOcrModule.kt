package vn.hanlo.hanziocr

import android.net.Uri
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File

/**
 * Chinese text in a photo, read on the phone (M7.5b, Q417-Q418) with ML Kit's bundled Chinese model.
 * Reads one `file://` image in the app's cache; sends nothing and writes nothing. Lines come in ML Kit's reading order,
 * each with its frame as fractions of the upright image, from the top left.
 * https://developers.google.com/ml-kit/vision/text-recognition/v2/android
 */
class HanziOcrModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("HanziOcr")

    AsyncFunction("recognize") { uri: String, promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject("OCR_FAILED", "No Android context", null)
        return@AsyncFunction
      }
      val file = try {
        Uri.parse(uri).takeIf { it.scheme == "file" }?.path?.let { File(it).canonicalFile }
      } catch (error: Exception) {
        null
      }
      val cache = context.cacheDir.canonicalFile
      if (file == null || !file.path.startsWith(cache.path + File.separator) || !file.canRead()) {
        promise.reject("OCR_BAD_IMAGE", "Not a readable file in the app cache", null)
        return@AsyncFunction
      }
      val image = try {
        InputImage.fromFilePath(context, Uri.fromFile(file))
      } catch (error: Exception) {
        promise.reject("OCR_BAD_IMAGE", "Not an image", error)
        return@AsyncFunction
      }
      // Upright size: the boxes are given in the image as rotated by its EXIF orientation.
      if (image.width <= 0 || image.height <= 0) {
        promise.reject("OCR_BAD_IMAGE", "Empty image", null)
        return@AsyncFunction
      }
      val turned = image.rotationDegrees % 180 != 0
      val width = (if (turned) image.height else image.width).toFloat()
      val height = (if (turned) image.width else image.height).toFloat()
      val recognizer = TextRecognition.getClient(ChineseTextRecognizerOptions.Builder().build())
      recognizer.process(image)
        .addOnSuccessListener { text ->
          val lines = text.textBlocks.flatMap { it.lines }.map { line ->
            val box = line.boundingBox
            mapOf(
              "text" to line.text,
              "frame" to mapOf(
                "x" to (box?.left ?: 0) / width,
                "y" to (box?.top ?: 0) / height,
                "width" to (box?.width() ?: 0) / width,
                "height" to (box?.height() ?: 0) / height,
              ),
            )
          }
          promise.resolve(mapOf("text" to text.text, "lines" to lines))
        }
        .addOnFailureListener { error -> promise.reject("OCR_FAILED", "Recognition failed", error) }
        .addOnCompleteListener { recognizer.close() }
      Unit
    }
  }
}
