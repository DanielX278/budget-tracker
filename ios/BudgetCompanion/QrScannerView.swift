import AVFoundation
import SwiftUI

/// Zero-dependency AVFoundation QR code scanner for scanning Desktop's pairing QR code.
struct QrScannerView: View {
    let onScanned: (String) -> Void
    let onCancel: () -> Void

    @State private var cameraError: String?

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()

            if let err = cameraError {
                VStack(spacing: 16) {
                    Text("Camera unavailable")
                        .font(CompanionFonts.title(20))
                        .foregroundColor(.white)
                    Text(err)
                        .font(CompanionFonts.body(14.5))
                        .foregroundColor(.white.opacity(0.8))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 28)
                    Button("Close", action: onCancel)
                        .font(CompanionFonts.semibold(15))
                        .foregroundColor(CompanionColors.inkPrimary)
                        .padding(.horizontal, 22)
                        .padding(.vertical, 11)
                        .background(Capsule().fill(Color.white))
                }
            } else {
                CameraQrRepresentable(
                    onScanned: onScanned,
                    onError: { msg in cameraError = msg }
                )
                .ignoresSafeArea()

                VStack {
                    HStack {
                        Button(action: onCancel) {
                            Text("Cancel")
                                .font(CompanionFonts.semibold(14))
                                .foregroundColor(.white)
                                .padding(.horizontal, 16)
                                .padding(.vertical, 9)
                                .background(Capsule().fill(Color.black.opacity(0.55)))
                        }
                        Spacer()
                    }
                    .padding(.horizontal, 18)
                    .padding(.top, 16)

                    Spacer()

                    RoundedRectangle(cornerRadius: 28, style: .continuous)
                        .strokeBorder(Color.white.opacity(0.9), lineWidth: 2.5)
                        .frame(width: 248, height: 248)
                        .shadow(color: .black.opacity(0.4), radius: 12)

                    Spacer()

                    Text("Point your camera at the QR code on your computer")
                        .font(CompanionFonts.semibold(14.5))
                        .foregroundColor(.white)
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 20)
                        .padding(.vertical, 12)
                        .background(Capsule().fill(Color.black.opacity(0.6)))
                        .padding(.bottom, 34)
                }
            }
        }
        .preferredColorScheme(.light)
    }
}

private struct CameraQrRepresentable: UIViewControllerRepresentable {
    let onScanned: (String) -> Void
    let onError: (String) -> Void

    func makeUIViewController(context: Context) -> QrScannerController {
        let vc = QrScannerController()
        vc.onScanned = onScanned
        vc.onError = onError
        return vc
    }

    func updateUIViewController(_ uiViewController: QrScannerController, context: Context) {}
}

private final class QrScannerController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onScanned: ((String) -> Void)?
    var onError: ((String) -> Void)?

    private let session = AVCaptureSession()
    private var previewLayer: AVCaptureVideoPreviewLayer?
    private var didEmit = false

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        checkAndConfigure()
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        previewLayer?.frame = view.bounds
    }

    override func viewWillDisappear(_ animated: Bool) {
        super.viewWillDisappear(animated)
        if session.isRunning {
            DispatchQueue.global(qos: .userInitiated).async { [weak self] in
                self?.session.stopRunning()
            }
        }
    }

    private func checkAndConfigure() {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized:
            configureSession()
        case .notDetermined:
            AVCaptureDevice.requestAccess(for: .video) { [weak self] granted in
                DispatchQueue.main.async {
                    if granted {
                        self?.configureSession()
                    } else {
                        self?.onError?("Allow camera access in Settings so you can scan the pairing QR code.")
                    }
                }
            }
        default:
            onError?("Allow camera access in Settings so you can scan the pairing QR code.")
        }
    }

    private func configureSession() {
        guard let device = AVCaptureDevice.default(for: .video),
              let input = try? AVCaptureDeviceInput(device: device),
              session.canAddInput(input) else {
            onError?("This device doesn't have an available camera. You can still connect manually without a QR code.")
            return
        }

        let output = AVCaptureMetadataOutput()
        guard session.canAddOutput(output) else {
            onError?("Could not start the QR scanner. You can still connect manually.")
            return
        }

        session.addInput(input)
        session.addOutput(output)
        output.setMetadataObjectsDelegate(self, queue: .main)
        output.metadataObjectTypes = [.qr]

        let preview = AVCaptureVideoPreviewLayer(session: session)
        preview.videoGravity = .resizeAspectFill
        preview.frame = view.bounds
        view.layer.addSublayer(preview)
        self.previewLayer = preview

        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            self?.session.startRunning()
        }
    }

    func metadataOutput(
        _ output: AVCaptureMetadataOutput,
        didOutput metadataObjects: [AVMetadataObject],
        from connection: AVCaptureConnection
    ) {
        guard !didEmit,
              let obj = metadataObjects.first as? AVMetadataMachineReadableCodeObject,
              obj.type == .qr,
              let value = obj.stringValue,
              !value.isEmpty else {
            return
        }
        didEmit = true
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            self?.session.stopRunning()
        }
        onScanned?(value)
    }
}
