"""Offline single-file worker. Audio arrives only over stdin, output is JSON for the private client."""

import io
import json
import math
import os
import sys
from pathlib import Path

import av
import numpy as np
import sherpa_onnx

RATE = 16_000
WINDOW = 512
MAX_AUDIO = 50 * 1024 * 1024
MAX_SAMPLES = RATE * 60 * 60 * 6
ENGINE = "paraformer-zh-small-20240309.silero.v1"


def engines(root):
    model = sherpa_onnx.OfflineRecognizer.from_paraformer(
        paraformer=str(root / "model.int8.onnx"),
        tokens=str(root / "tokens.txt"),
        num_threads=2,
    )
    config = sherpa_onnx.VadModelConfig()
    config.silero_vad.model = str(root / "silero_vad.onnx")
    config.silero_vad.threshold = 0.45
    config.silero_vad.min_silence_duration = 0.42
    config.silero_vad.min_speech_duration = 0.18
    config.silero_vad.max_speech_duration = 16.0
    config.sample_rate = RATE
    if not config.validate():
        raise ValueError("VAD model unavailable")
    return model, sherpa_onnx.VoiceActivityDetector(config, buffer_size_in_seconds=45)


def samples(data):
    # No playlists, device sources, paths or network protocols. The owner API
    # has already checked the digest and container before recognition starts.
    av.logging.set_level(av.logging.PANIC)
    options = {
        "protocol_whitelist": "pipe",
        "format_whitelist": "wav,mov,mp3,ogg,flac,matroska,aac",
    }
    with av.open(io.BytesIO(data), mode="r", options=options) as media:
        if len(media.streams.audio) != 1:
            raise ValueError("Expected one recording stream")
        decoder = media.streams.audio[0]
        decoder.thread_count = 1
        resampler = av.AudioResampler(format="s16", layout="mono", rate=RATE)
        for frame in media.decode(decoder):
            for converted in resampler.resample(frame):
                yield converted.to_ndarray().reshape(-1).astype(np.float32) / 32768.0
        for tail in resampler.resample(None):
            yield tail.to_ndarray().reshape(-1).astype(np.float32) / 32768.0


def analyze(data, model, detector):
    total = clipped = 0
    speech_energy = 0.0
    speech_count = 0
    segments = []
    size = 0

    def drain():
        nonlocal speech_energy, speech_count, size
        while not detector.empty():
            part = detector.front
            start = max(0, int(part.start))
            wave = np.asarray(part.samples, dtype=np.float32).copy()
            detector.pop()
            end = min(start + len(wave), total)
            if end <= start:
                continue
            wave = wave[: end - start]
            wave -= wave.mean()
            peak = float(np.abs(wave).max())
            if peak < 0.0001:
                continue
            energy = float(np.dot(wave, wave))
            speech_energy += energy
            speech_count += len(wave)
            # A bounded boost on the recognition copy, never on the archive.
            wave *= min(8.0, 0.92 / peak)
            stream = model.create_stream()
            stream.accept_waveform(RATE, wave)
            model.decode_stream(stream)
            text = " ".join(stream.result.text.split())
            if not text:
                continue
            a = max(segments[-1]["end_ms"] if segments else 0, start * 1000 // RATE)
            b = end * 1000 // RATE
            if b > a:
                segments.append({"start_ms": a, "end_ms": b, "text": text})
                size += len(text.encode()) + 40
                if len(segments) > 10000 or size > 1024 * 1024:
                    raise ValueError("Recording too long")

    pending = np.empty(0, dtype=np.float32)
    for block in samples(data):
        total += len(block)
        if total > MAX_SAMPLES:
            raise ValueError("Recording too long")
        clipped += np.count_nonzero(np.abs(block) > 0.995)
        pending = np.concatenate((pending, block))
        n = len(pending) // WINDOW * WINDOW
        for i in range(0, n, WINDOW):
            detector.accept_waveform(pending[i : i + WINDOW])
            drain()
        pending = pending[n:].copy()
    if total == 0:
        raise ValueError("Empty audio stream")
    if len(pending):
        detector.accept_waveform(np.pad(pending, (0, WINDOW - len(pending))))
    detector.flush()
    drain()
    rms = math.sqrt(speech_energy / max(speech_count, 1))
    quality = (
        "no_speech"
        if not segments
        else "clipping"
        if clipped > total * 0.001
        else "quiet"
        if rms < 0.0126
        else "clear"
    )
    return {
        "engine": ENGINE,
        "duration_ms": max(1, total * 1000 // RATE),
        "quality": quality,
        "segments": segments,
    }


def main():
    home = Path(
        os.environ.get(
            "EVERME_ASR_HOME", Path.home() / ".local" / "share" / "everme" / "voice"
        )
    )
    model, detector = engines(home / "models")
    if sys.argv[1:] == ["--check"]:
        print(json.dumps({"engine": ENGINE, "ready": True}))
        return
    data = sys.stdin.buffer.read(MAX_AUDIO + 1)
    if not data or len(data) > MAX_AUDIO:
        raise ValueError("Bad audio length")
    result = analyze(data, model, detector)
    sys.stdout.buffer.write(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode()
    )


if __name__ == "__main__":
    try:
        main()
    except (av.error.FFmpegError, ArithmeticError, ValueError, RuntimeError, OSError):
        print(
            "Offline transcription failed. Verify the model and the audio format.",
            file=sys.stderr,
        )
        sys.exit(1)
