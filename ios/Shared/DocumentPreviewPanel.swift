import PDFKit
import SwiftUI
import UIKit

/// Shared split-screen document/image/text viewer used by both the Main App
/// (after Snap Receipt / Open File) and the iOS Share Extension.
public enum PreviewPayload {
    case pdf(url: URL, displayName: String)
    case image(image: UIImage, stagedFileName: String, displayName: String)
    case text(content: String, displayName: String)
}

public struct DocumentPreviewPanel: View {
    public let payload: PreviewPayload
    public let accounts: [SyncedAccount]
    @State public var selectedAccount: String?
    @State private var noteText: String = ""
    @State private var isSending: Bool = false

    public let onCancel: () -> Void
    public let onSend: (_ note: String?, _ accountHint: String?) -> Void

    public init(
        payload: PreviewPayload,
        accounts: [SyncedAccount],
        initialAccount: String? = nil,
        onCancel: @escaping () -> Void,
        onSend: @escaping (_ note: String?, _ accountHint: String?) -> Void
    ) {
        self.payload = payload
        self.accounts = accounts
        self._selectedAccount = State(initialValue: initialAccount)
        self.onCancel = onCancel
        self.onSend = onSend
    }

    private var titleText: String {
        switch payload {
        case .pdf(_, let name): return name
        case .image(_, _, let name): return name
        case .text(_, let name): return name
        }
    }

    public var body: some View {
        VStack(spacing: 12) {
            // Top bar
            HStack(spacing: 12) {
                Button(action: onCancel) {
                    Text("Close")
                        .font(CompanionFonts.semibold(13.5))
                        .foregroundColor(CompanionColors.inkPrimary)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(Capsule().fill(CompanionColors.surfaceStone))
                }
                Text(titleText)
                    .font(CompanionFonts.title(16))
                    .foregroundColor(CompanionColors.inkPrimary)
                    .lineLimit(1)
                Spacer()
            }
            .padding(.horizontal, 16)
            .padding(.top, 12)

            // Top ~60%: Interactive Document / Image / Text Preview
            ZStack {
                RoundedRectangle(cornerRadius: 24, style: .continuous)
                    .fill(CompanionColors.surfaceStone)

                switch payload {
                case .pdf(let url, _):
                    PDFKitRepresentedView(url: url)
                        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                case .image(let uiImage, _, _):
                    ZoomableImageView(image: uiImage)
                        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                case .text(let content, _):
                    ScrollView {
                        Text(content)
                            .font(CompanionFonts.body(14))
                            .foregroundColor(CompanionColors.inkPrimary)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(16)
                            .textSelection(.enabled)
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .padding(.horizontal, 14)

            // Bottom ~40%: Warm-Stone Capture Sheet
            VStack(alignment: .leading, spacing: 10) {
                Text("Optional note while reading (e.g. 48.90 electric bill) — or send as-is")
                    .font(CompanionFonts.body(12))
                    .foregroundColor(CompanionColors.inkSecondary)

                if !accounts.isEmpty {
                    ScrollView(.horizontal, showsIndicators: false) {
                        HStack(spacing: 8) {
                            accountChip(label: "Auto", active: selectedAccount == nil) {
                                selectedAccount = nil
                            }
                            ForEach(accounts) { acc in
                                accountChip(label: acc.name, active: selectedAccount == acc.name) {
                                    selectedAccount = (selectedAccount == acc.name) ? nil : acc.name
                                }
                            }
                        }
                    }
                }

                TextField("Amount, merchant, or note…", text: $noteText)
                    .font(CompanionFonts.body(15))
                    .foregroundColor(CompanionColors.inkPrimary)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 12)
                    .background(
                        RoundedRectangle(cornerRadius: 16, style: .continuous)
                            .fill(CompanionColors.surfaceElevated)
                    )
                    .submitLabel(.send)
                    .onSubmit { triggerSend() }

                Button(action: triggerSend) {
                    Text(isSending ? "Queueing…" : "Send to Inbox")
                        .font(CompanionFonts.semibold(15))
                        .foregroundColor(CompanionColors.surfaceElevated)
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 13)
                        .background(Capsule().fill(CompanionColors.inkPrimary))
                }
                .disabled(isSending)
            }
            .padding(16)
            .background(
                RoundedRectangle(cornerRadius: 28, style: .continuous)
                    .fill(CompanionColors.surfaceStone)
            )
            .padding(.horizontal, 14)
            .padding(.bottom, 12)
        }
        .background(CompanionColors.canvasPorcelain.ignoresSafeArea())
        .preferredColorScheme(.light)
    }

    private func triggerSend() {
        guard !isSending else { return }
        isSending = true
        let trimmed = noteText.trimmingCharacters(in: .whitespacesAndNewlines).nilIfEmpty
        onSend(trimmed, selectedAccount)
    }

    private func accountChip(label: String, active: Bool, onTap: @escaping () -> Void) -> some View {
        Button(action: onTap) {
            Text(label)
                .font(CompanionFonts.semibold(12.5))
                .foregroundColor(active ? CompanionColors.surfaceElevated : CompanionColors.inkPrimary)
                .padding(.horizontal, 14)
                .padding(.vertical, 7)
                .background(
                    Capsule().fill(active ? CompanionColors.inkPrimary : CompanionColors.surfaceElevated)
                )
        }
    }
}

// MARK: - Native PDFKit Viewer

public struct PDFKitRepresentedView: UIViewRepresentable {
    public let url: URL

    public func makeUIView(context: Context) -> PDFView {
        let view = PDFView()
        view.autoScales = true
        view.displayMode = .singlePageContinuous
        view.displayDirection = .vertical
        view.backgroundColor = UIColor(CompanionColors.surfaceStone)
        view.document = PDFDocument(url: url)
        return view
    }

    public func updateUIView(_ uiView: PDFView, context: Context) {
        if uiView.document?.documentURL != url {
            uiView.document = PDFDocument(url: url)
        }
    }
}

// MARK: - Pinch-Zoomable Image Viewer

public struct ZoomableImageView: View {
    public let image: UIImage
    @State private var scale: CGFloat = 1.0
    @State private var lastScale: CGFloat = 1.0

    public var body: some View {
        GeometryReader { geo in
            ScrollView([.horizontal, .vertical], showsIndicators: false) {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFit()
                    .frame(width: geo.size.width * scale, height: geo.size.height * scale)
                    .gesture(
                        MagnificationGesture()
                            .onChanged { val in
                                scale = max(1.0, min(lastScale * val, 4.5))
                            }
                            .onEnded { _ in
                                lastScale = scale
                            }
                    )
                    .onTapGesture(count: 2) {
                        withAnimation(.easeOut(duration: 0.2)) {
                            if scale > 1.05 {
                                scale = 1.0
                                lastScale = 1.0
                            } else {
                                scale = 2.2
                                lastScale = 2.2
                            }
                        }
                    }
            }
        }
    }
}
