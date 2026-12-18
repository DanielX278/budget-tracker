package com.budgettracker.companion

import android.content.Context
import android.content.Intent
import android.media.MediaRecorder
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import java.io.File
import java.util.Locale
import java.util.UUID

/**
 * Shared voice dictation helper: prefers Android on-device SpeechRecognizer
 * so spoken expenses turn directly into text (no AI API key needed on desktop),
 * with automatic M4A MediaRecorder fallback when speech recognition is unavailable.
 */
class VoiceCaptureHelper(
    private val context: Context,
    private val onStateChanged: (active: Boolean, statusLabel: String) -> Unit,
    private val onTranscript: (text: String, isFinal: Boolean) -> Unit,
    private val onAudioClipReady: (file: File) -> Unit,
    private val onError: (message: String) -> Unit,
) {
    private var speech: SpeechRecognizer? = null
    private var recorder: MediaRecorder? = null
    private var audioFile: File? = null
    var isActive: Boolean = false
        private set
    private var usingAudioFallback = false

    fun toggle() {
        if (isActive) {
            stop()
        } else {
            start()
        }
    }

    fun start() {
        if (isActive) return
        if (SpeechRecognizer.isRecognitionAvailable(context)) {
            startSpeech()
        } else {
            startAudioFallback()
        }
    }

    private fun startSpeech() {
        usingAudioFallback = false
        isActive = true
        onStateChanged(true, "Listening…")

        val recognizer = SpeechRecognizer.createSpeechRecognizer(context)
        speech = recognizer
        recognizer.setRecognitionListener(
            object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rmsdB: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}

                override fun onPartialResults(partialResults: Bundle?) {
                    val text = partialResults
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        ?.trim()
                    if (!text.isNullOrEmpty()) {
                        onTranscript(text, false)
                    }
                }

                override fun onResults(results: Bundle?) {
                    val text = results
                        ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                        ?.firstOrNull()
                        ?.trim()
                    cleanupSpeech()
                    if (!text.isNullOrEmpty()) {
                        onTranscript(text, true)
                    }
                }

                override fun onError(error: Int) {
                    cleanupSpeech()
                    if (error != SpeechRecognizer.ERROR_CLIENT && error != SpeechRecognizer.ERROR_NO_MATCH) {
                        onError("Speech recognition unavailable — recording audio instead")
                        startAudioFallback()
                    }
                }

                override fun onEvent(eventType: Int, params: Bundle?) {}
            },
        )

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, Locale.getDefault())
        }
        try {
            recognizer.startListening(intent)
        } catch (_: Exception) {
            cleanupSpeech()
            startAudioFallback()
        }
    }

    @Suppress("DEPRECATION")
    private fun startAudioFallback() {
        usingAudioFallback = true
        val outFile = File(MediaUtils.attachmentsDir(context), "voice_${UUID.randomUUID()}.m4a")
        audioFile = outFile
        try {
            val rec = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                MediaRecorder(context)
            } else {
                MediaRecorder()
            }
            rec.setAudioSource(MediaRecorder.AudioSource.MIC)
            rec.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            rec.setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            rec.setAudioSamplingRate(16_000)
            rec.setAudioEncodingBitRate(48_000)
            rec.setOutputFile(outFile.absolutePath)
            rec.prepare()
            rec.start()
            recorder = rec
            isActive = true
            onStateChanged(true, "Recording voice clip…")
        } catch (e: Exception) {
            outFile.delete()
            audioFile = null
            isActive = false
            onStateChanged(false, "")
            onError(e.message ?: "Could not start microphone")
        }
    }

    fun stop() {
        if (!isActive) return
        if (!usingAudioFallback) {
            try {
                speech?.stopListening()
            } catch (_: Exception) {
                cleanupSpeech()
            }
            return
        }
        val rec = recorder
        val file = audioFile
        recorder = null
        audioFile = null
        isActive = false
        onStateChanged(false, "")
        try {
            rec?.stop()
        } catch (_: Exception) {
            file?.delete()
            return
        } finally {
            try {
                rec?.release()
            } catch (_: Exception) {
                // ignore
            }
        }
        if (file != null && file.exists() && file.length() > 512) {
            onAudioClipReady(file)
        } else {
            file?.delete()
        }
    }

    private fun cleanupSpeech() {
        val s = speech
        speech = null
        isActive = false
        onStateChanged(false, "")
        try {
            s?.destroy()
        } catch (_: Exception) {
            // ignore
        }
    }

    fun release() {
        cleanupSpeech()
        try {
            recorder?.release()
        } catch (_: Exception) {
            // ignore
        }
        recorder = null
    }
}
