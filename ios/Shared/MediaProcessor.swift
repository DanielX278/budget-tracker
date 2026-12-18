import Foundation
import UIKit

public enum MediaProcessor {
    public static let maxDimension: CGFloat = 1280
    public static let jpegQuality: CGFloat = 0.78
    public static let maxAttachmentBytes: Int = 10 * 1024 * 1024

    public enum MediaError: LocalizedError {
        case compressionFailed
        case fileTooLarge

        public var errorDescription: String? {
            switch self {
            case .compressionFailed: return "Could not compress receipt image."
            case .fileTooLarge: return "File exceeds 10 MB safety limit."
            }
        }
    }

    /// Downscales an image to `<= 1280px` on its longest edge and writes JPEG Q78 into SharedStore attachments.
    public static func stageCompressedImage(_ image: UIImage) throws -> (fileName: String, url: URL) {
        let resized = downscale(image, maxSide: maxDimension)
        guard let data = resized.jpegData(compressionQuality: jpegQuality) else {
            throw MediaError.compressionFailed
        }
        let fileName = "img_\(UUID().uuidString.prefix(10)).jpg"
        let dest = SharedStore.shared.attachmentsDir.appendingPathComponent(fileName)
        try data.write(to: dest, options: .atomic)
        return (fileName, dest)
    }

    /// Copies a PDF, audio clip, or other file into SharedStore attachments with a 10 MB cap.
    public static func stageFile(from sourceUrl: URL, extension ext: String) throws -> (fileName: String, url: URL) {
        let accessed = sourceUrl.startAccessingSecurityScopedResource()
        defer { if accessed { sourceUrl.stopAccessingSecurityScopedResource() } }

        let data = try Data(contentsOf: sourceUrl)
        guard data.count <= maxAttachmentBytes else {
            throw MediaError.fileTooLarge
        }
        let cleanExt = ext.trimmingCharacters(in: CharacterSet(charactersIn: ".")).nilIfEmpty ?? "bin"
        let fileName = "doc_\(UUID().uuidString.prefix(10)).\(cleanExt)"
        let dest = SharedStore.shared.attachmentsDir.appendingPathComponent(fileName)
        try data.write(to: dest, options: .atomic)
        return (fileName, dest)
    }

    public static func stageData(_ data: Data, extension ext: String) throws -> (fileName: String, url: URL) {
        guard data.count <= maxAttachmentBytes else {
            throw MediaError.fileTooLarge
        }
        let cleanExt = ext.trimmingCharacters(in: CharacterSet(charactersIn: ".")).nilIfEmpty ?? "bin"
        let fileName = "doc_\(UUID().uuidString.prefix(10)).\(cleanExt)"
        let dest = SharedStore.shared.attachmentsDir.appendingPathComponent(fileName)
        try data.write(to: dest, options: .atomic)
        return (fileName, dest)
    }

    private static func downscale(_ image: UIImage, maxSide: CGFloat) -> UIImage {
        let size = image.size
        let longest = max(size.width, size.height)
        guard longest > maxSide, longest > 0 else { return image }
        let scale = maxSide / longest
        let newSize = CGSize(width: floor(size.width * scale), height: floor(size.height * scale))
        let format = UIGraphicsImageRendererFormat()
        format.scale = 1.0
        let renderer = UIGraphicsImageRenderer(size: newSize, format: format)
        return renderer.image { _ in
            image.draw(in: CGRect(origin: .zero, size: newSize))
        }
    }
}
