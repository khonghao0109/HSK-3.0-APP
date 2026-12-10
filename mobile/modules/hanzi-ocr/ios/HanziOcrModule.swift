import ExpoModulesCore
import ImageIO
import Vision

/**
 Chinese text in a photo, read on the phone (M7.5b, Q417-Q418) with Apple Vision (`zh-Hans`, accurate level).
 Reads one `file://` image in the app's caches; sends nothing and writes nothing. Lines come top to bottom, each with its
 frame as fractions of the upright image, from the top left.
 https://developer.apple.com/documentation/vision/vnrecognizetextrequest
 */
public class HanziOcrModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HanziOcr")

    AsyncFunction("recognize") { (uri: String, promise: Promise) in
      guard let url = URL(string: uri), url.isFileURL, HanziOcrModule.isInCaches(url),
            let source = CGImageSourceCreateWithURL(url as CFURL, nil), CGImageSourceGetCount(source) > 0 else {
        promise.reject("OCR_BAD_IMAGE", "Not an image file in the app caches")
        return
      }
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      // Vision has no language correction for Chinese.
      request.usesLanguageCorrection = false
      guard let languages = try? request.supportedRecognitionLanguages(), languages.contains("zh-Hans") else {
        promise.reject("OCR_UNSUPPORTED", "Vision cannot read zh-Hans on this device")
        return
      }
      request.recognitionLanguages = ["zh-Hans"]
      let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
      let exif = (properties?[kCGImagePropertyOrientation] as? UInt32).flatMap { CGImagePropertyOrientation(rawValue: $0) } ?? .up

      DispatchQueue.global(qos: .userInitiated).async {
        do {
          try VNImageRequestHandler(url: url, orientation: exif, options: [:]).perform([request])
        } catch {
          promise.reject("OCR_FAILED", "Recognition failed")
          return
        }
        // Vision's boxes are normalized with the origin at the bottom left: top to bottom is maxY falling.
        let observations = (request.results ?? []).sorted { a, b in
          a.boundingBox.maxY == b.boundingBox.maxY ? a.boundingBox.minX < b.boundingBox.minX : a.boundingBox.maxY > b.boundingBox.maxY
        }
        let lines: [[String: Any]] = observations.compactMap { (observation) -> [String: Any]? in
          guard let best = observation.topCandidates(1).first else { return nil }
          let box = observation.boundingBox
          return ["text": best.string, "frame": ["x": Double(box.minX), "y": Double(1 - box.maxY), "width": Double(box.width), "height": Double(box.height)]]
        }
        let text = lines.compactMap { $0["text"] as? String }.joined(separator: "\n")
        promise.resolve(["text": text, "lines": lines])
      }
    }
  }

  /// Only the app's own caches, where the camera and the picker put their photos.
  private static func isInCaches(_ url: URL) -> Bool {
    guard let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first else { return false }
    let base = caches.resolvingSymlinksInPath().standardizedFileURL.path
    return url.resolvingSymlinksInPath().standardizedFileURL.path.hasPrefix(base + "/")
  }
}
