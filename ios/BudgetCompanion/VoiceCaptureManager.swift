import AVFoundation
import Foundation
import Speech

/// On-device Speech-to-Text dictation with automatic `.m4a` audio clip fallback.
@MainActor
final class VoiceCaptureManager: NSObject, ObservableObject {
    @Published private(set) var isRecording: Bool = false
    @Published private(set) var statusLabel: String = ""
    @Published private(set) var transcript: String = ""

    private var audioEngine: AVAudioEngine?
    private var recognitionRequest: SFSpeechAudioBufferRecognitionRequest?
    private var recognitionTask: SFSpeechRecognitionTask?
    private var audioRecorder: AVAudioRecorder?
    private var fallbackFileUrl: URL?

    var onTranscriptUpdate: ((String) -> Void)?
    var onAudioClipReady: ((URL) -> Void)?
    var onError: ((String) -> Void)?

    func toggle() {
        if isRecording {
            stop()
        } else {
            Task { await start() }
        }
    }

    func start() async {
        guard !isRecording else { return }

        let micGranted = await requestMicrophonePermission()
        guard micGranted else {
            onError?("Microphone permission is required for voice capture.")
            return
        }

        let speechStatus = await requestSpeechPermission()
        if speechStatus == .authorized,
           let recognizer = SFSpeechRecognizer(),
           recognizer.isAvailable {
            startSpeechDictation(recognizer: recognizer)
        } else {
            startAudioFallback()
        }
    }

    func stop() {
        guard isRecording else { return }
        isRecording = false
        statusLabel = ""

        if let engine = audioEngine {
            engine.stop()
            engine.inputNode.removeTap(onBus: 0)
            audioEngine = nil
        }
        recognitionRequest?.endAudio()
        recognitionRequest = nil
        recognitionTask?.cancel()
        recognitionTask = nil

        if let recorder = audioRecorder {
            recorder.stop()
            audioRecorder = nil
            if let url = fallbackFileUrl, FileManager.default.fileExists(atPath: url.path) {
                onAudioClipReady?(url)
            }
            fallbackFileUrl = nil
        }

        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    private func startSpeechDictation(recognizer: SFSpeechRecognizer) {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.record, mode: .measurement, options: .duckOthers)
            try session.setActive(true, options: .notifyOthersOnDeactivation)

            let request = SFSpeechAudioBufferRecognitionRequest()
            request.shouldReportPartialResults = true
            if recognizer.supportsOnDeviceRecognition {
                request.requiresOnDeviceRecognition = true
            }

            let engine = AVAudioEngine()
            let inputNode = engine.inputNode
            let format = inputNode.outputFormat(forBus: 0)
            inputNode.installTap(onBus: 0, bufferSize: 1024, format: format) { buffer, _ in
                request.append(buffer)
            }

            engine.prepare()
            try engine.start()

            self.audioEngine = engine
            self.recognitionRequest = request
            self.isRecording = true
            self.statusLabel = "Listening…"

            self.recognitionTask = recognizer.recognitionTask(with: request) { [weak self] result, error in
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    if let result {
                        let text = result.bestTranscription.formattedString
                        self.transcript = text
                        self.onTranscriptUpdate?(text)
                        if result.isFinal {
                            self.stop()
                        }
                    } else if error != nil, self.isRecording {
                        self.stop()
                    }
                }
            }
        } catch {
            startAudioFallback()
        }
    }

    private func startAudioFallback() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .default)
            try session.setActive(true)

            let fileName = "voice_\(UUID().uuidString.prefix(8)).m4a"
            let url = SharedStore.shared.attachmentsDir.appendingPathComponent(fileName)
            let settings: [String: Any] = [
                AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
                AVSampleRateKey: 22050,
                AVNumberOfChannelsKey: 1,
                AVEncoderAudioQualityKey: AVAudioQuality.medium.rawValue,
            ]
            let recorder = try AVAudioRecorder(url: url, settings: settings)
            recorder.record()

            self.audioRecorder = recorder
            self.fallbackFileUrl = url
            self.isRecording = true
            self.statusLabel = "Recording voice clip…"
        } catch {
            onError?("Could not start audio recording: \(error.localizedDescription)")
        }
    }

    private func requestMicrophonePermission() async -> Bool {
        await withCheckedContinuation { continuation in
            AVAudioSession.sharedInstance().requestRecordPermission { granted in
                continuation.resume(returning: granted)
            }
        }
    }

    private func requestSpeechPermission() async -> SFSpeechRecognizerAuthorizationStatus {
        await withCheckedContinuation { continuation in
            SFSpeechRecognizer.requestAuthorization { status in
                continuation.resume(returning: status)
            }
        }
    }
}
