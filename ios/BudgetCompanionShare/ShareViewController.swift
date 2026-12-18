import SwiftUI
import UIKit
import UniformTypeIdentifiers

/// Native iOS Share Extension (`BudgetCompanionShare`).
/// Invoked from the iOS Share Sheet in Safari, Mail, Files, Photos, or banking apps.
/// Displays the exact same split-screen Kinetic Porcelain viewer (`DocumentPreviewPanel`)
/// as Android's `ShareViewerActivity` so users can read a PDF/receipt/webpage while logging.
final class ShareViewController: UIViewController {

    private var hostingController: UIHostingController<AnyView>?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(CompanionColors.canvasPorcelain)
        overrideUserInterfaceStyle = .light
        loadSharedAttachment()
    }

    private func loadSharedAttachment() {
        guard let items = extensionContext?.inputItems as? [NSExtensionItem] else {
            closeExtension()
            return
        }
        let providers = items.flatMap { $0.attachments ?? [] }
        guard let provider = providers.first else {
            closeExtension()
            return
        }

        if provider.hasItemConformingToTypeIdentifier(UTType.pdf.identifier) {
            provider.loadFileRepresentation(forTypeIdentifier: UTType.pdf.identifier) { [weak self] url, _ in
                guard let self, let url else {
                    DispatchQueue.main.async { self?.closeExtension() }
                    return
                }
                let name = url.lastPathComponent.nilIfEmpty ?? "document.pdf"
                if let staged = try? MediaProcessor.stageFile(from: url, extension: "pdf") {
                    DispatchQueue.main.async {
                        self.presentPreview(
                            payload: .pdf(url: staged.url, displayName: name),
                            kind: .file,
                            stagedFileName: staged.fileName,
                            stagedMime: "application/pdf",
                            displayName: name,
                            plainText: nil
                        )
                    }
                } else {
                    DispatchQueue.main.async { self.closeExtension() }
                }
            }
            return
        }

        if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier) {
            provider.loadItem(forTypeIdentifier: UTType.image.identifier, options: nil) { [weak self] item, _ in
                guard let self else { return }
                var loadedImage: UIImage?
                var displayName = "receipt.jpg"
                if let img = item as? UIImage {
                    loadedImage = img
                } else if let url = item as? URL {
                    displayName = url.lastPathComponent.nilIfEmpty ?? displayName
                    if let data = try? Data(contentsOf: url) {
                        loadedImage = UIImage(data: data)
                    }
                } else if let data = item as? Data {
                    loadedImage = UIImage(data: data)
                }

                guard let image = loadedImage,
                      let staged = try? MediaProcessor.stageCompressedImage(image) else {
                    DispatchQueue.main.async { self.closeExtension() }
                    return
                }
                DispatchQueue.main.async {
                    self.presentPreview(
                        payload: .image(image: image, stagedFileName: staged.fileName, displayName: displayName),
                        kind: .image,
                        stagedFileName: staged.fileName,
                        stagedMime: "image/jpeg",
                        displayName: displayName,
                        plainText: nil
                    )
                }
            }
            return
        }

        if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier) {
            provider.loadItem(forTypeIdentifier: UTType.url.identifier, options: nil) { [weak self] item, _ in
                guard let self else { return }
                let urlStr = (item as? URL)?.absoluteString ?? ""
                let subject = items.first?.attributedTitle?.string ?? items.first?.attributedContentText?.string
                let combined = [subject?.nilIfEmpty, urlStr.nilIfEmpty].compactMap { $0 }.joined(separator: "\n\n")
                DispatchQueue.main.async {
                    self.presentPreview(
                        payload: .text(content: combined.isEmpty ? "Shared link" : combined, displayName: "Shared Page"),
                        kind: .text,
                        stagedFileName: nil,
                        stagedMime: nil,
                        displayName: "Shared Page",
                        plainText: combined
                    )
                }
            }
            return
        }

        if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier) {
            provider.loadItem(forTypeIdentifier: UTType.plainText.identifier, options: nil) { [weak self] item, _ in
                guard let self else { return }
                let text = (item as? String) ?? ""
                DispatchQueue.main.async {
                    self.presentPreview(
                        payload: .text(content: text.isEmpty ? "(Empty note)" : text, displayName: "Shared Note"),
                        kind: .text,
                        stagedFileName: nil,
                        stagedMime: nil,
                        displayName: "Shared Note",
                        plainText: text
                    )
                }
            }
            return
        }

        closeExtension()
    }

    private func presentPreview(
        payload: PreviewPayload,
        kind: CaptureKind,
        stagedFileName: String?,
        stagedMime: String?,
        displayName: String,
        plainText: String?
    ) {
        let accounts = SharedStore.shared.loadCachedMeta()?.visibleAccounts ?? []
        let panel = DocumentPreviewPanel(
            payload: payload,
            accounts: accounts,
            onCancel: { [weak self] in
                if let fn = stagedFileName {
                    try? FileManager.default.removeItem(
                        at: SharedStore.shared.attachmentsDir.appendingPathComponent(fn)
                    )
                }
                self?.closeExtension()
            },
            onSend: { [weak self] note, accountHint in
                guard let self else { return }
                let effectiveNote = (kind == .text) ? (note ?? plainText) : note
                let summary = note
                    ?? (kind == .text ? String((plainText ?? displayName).prefix(80)) : displayName)

                let item = OutboxItem(
                    kind: kind,
                    accountHint: accountHint,
                    noteText: effectiveNote,
                    attachmentFileName: stagedFileName,
                    attachmentMime: stagedMime,
                    attachmentDisplayName: displayName,
                    previewSummary: summary
                )
                SharedStore.shared.enqueue(item)

                Task { @MainActor in
                    await SyncEngine.shared.syncNow()
                    self.closeExtension()
                }
            }
        )

        let host = UIHostingController(rootView: AnyView(panel))
        host.overrideUserInterfaceStyle = .light
        addChild(host)
        host.view.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(host.view)
        NSLayoutConstraint.activate([
            host.view.topAnchor.constraint(equalTo: view.topAnchor),
            host.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            host.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            host.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
        ])
        host.didMove(toParent: self)
        self.hostingController = host
    }

    private func closeExtension() {
        extensionContext?.completeRequest(returningItems: nil, completionHandler: nil)
    }
}
