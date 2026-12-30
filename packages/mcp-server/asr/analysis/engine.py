"""Local acoustic inference. Only within-recording speaker labels survive a job."""

import math
from itertools import pairwise

import numpy as np
import sherpa_onnx as so
from recognize import MAX_SAMPLES, RATE, WINDOW, engines, samples

from .semantics import Classifier

ENGINE_ID = "everme-local.paraformer.campp.pyannote.bge.v1"
VOICE_MODEL = "campp-zh-en-16k.53cab20b"
BLOCK = RATE * 120
MAX_SPEAKERS = 24


def normalized(x):
    return x / max(float(np.linalg.norm(x)), 1e-8)


def blocks(data):
    total = 0
    buf = np.empty(BLOCK, dtype=np.float32)
    count = 0
    for part in samples(data):
        total += len(part)
        if total > MAX_SAMPLES:
            raise ValueError("Duration limit")
        while len(part):
            n = min(len(part), len(buf) - count)
            buf[count : count + n] = part[:n]
            part = part[n:]
            count += n
            if count == BLOCK:
                yield buf
                count = 0
    if count:
        yield buf[:count]


def speech_ranges(detector, x):
    detector.reset()
    if len(x) < int(RATE * 0.18) or np.max(np.abs(x)) < 0.0001:
        return []
    for i in range(0, len(x), WINDOW):
        a = x[i : i + WINDOW]
        detector.accept_waveform(
            a if len(a) == WINDOW else np.pad(a, (0, WINDOW - len(a)))
        )
    detector.flush()
    spans = []
    while not detector.empty():
        part = detector.front
        lo = max(spans[-1][1] if spans else 0, int(part.start))
        hi = min(len(x), int(part.start) + len(part.samples))
        if hi - lo > RATE * 0.12:
            spans.append((lo, hi))
        detector.pop()
    return spans


def split_turns(spans, activity):
    """Split a continuous VAD region at speaker switches. Do not assign cross-talk."""
    for lo, hi in spans:
        relevant = [
            (max(start, lo), min(end, hi), who)
            for start, end, who in activity
            if min(end, hi) - max(start, lo) > RATE * 0.12
        ]
        boundaries = [lo]
        for prev, nxt in pairwise(relevant):
            if prev[2] == nxt[2]:
                continue
            cut = (prev[1] + nxt[0]) // 2
            if cut - boundaries[-1] >= RATE * 0.4 and hi - cut >= RATE * 0.4:
                boundaries.append(cut)
        boundaries.append(hi)
        for start, end in pairwise(boundaries):
            votes = {}
            for left, right, person in relevant:
                votes[person] = votes.get(person, 0) + max(
                    0, min(end, right) - max(start, left)
                )
            ranked = sorted(
                ((value, key) for key, value in votes.items()), reverse=True
            )
            conflicted = len(ranked) >= 2 and ranked[1][0] >= min(
                RATE * 0.28, (end - start) * 0.24
            )
            person = (
                ranked[0][1]
                if ranked and ranked[0][0] >= (end - start) * 0.42 and not conflicted
                else None
            )
            yield start, end, person, conflicted


class Engine:
    def __init__(self, root):
        self.asr, self.detector = engines(root)
        embedding = so.SpeakerEmbeddingExtractorConfig(
            model=str(root / "cam.onnx"), num_threads=2
        )
        self.embedder = so.SpeakerEmbeddingExtractor(embedding)
        config = so.OfflineSpeakerDiarizationConfig(
            segmentation=so.OfflineSpeakerSegmentationModelConfig(
                pyannote=so.OfflineSpeakerSegmentationPyannoteModelConfig(
                    model=str(root / "segments.onnx")
                ),
                num_threads=2,
            ),
            embedding=embedding,
            clustering=so.FastClusteringConfig(num_clusters=-1, threshold=0.50),
            min_duration_on=0.2,
            min_duration_off=0.35,
        )
        if not config.validate() or self.embedder.dim != 192:
            raise ValueError("Bad voice model")
        self.diarizer = so.OfflineSpeakerDiarization(config)
        self.classifier = Classifier(root)

    def embedding(self, parts):
        if not parts:
            return None
        voice = np.concatenate(parts)[: RATE * 25]
        if len(voice) < RATE * 1.5:
            return None
        stream = self.embedder.create_stream()
        stream.accept_waveform(RATE, voice)
        stream.input_finished()
        if not self.embedder.is_ready(stream):
            return None
        vector = normalized(np.asarray(self.embedder.compute(stream), dtype=np.float32))
        return (
            vector
            if np.isfinite(vector).all() and np.linalg.norm(vector) > 0.95
            else None
        )

    def turns(self, x):
        spans = speech_ranges(self.detector, x)
        if not spans:
            return []
        activity = []
        if sum(b - a for a, b in spans) > RATE * 1.5:
            result = self.diarizer.process(x)
            activity = [
                (int(p.start * RATE), int(p.end * RATE), int(p.speaker))
                for p in result.sort_by_start_time()
            ]
        if not activity:
            return [(a, b, None, False) for a, b in spans]
        return list(split_turns(spans, activity))

    def enroll(self, data):
        it = blocks(data)
        first = next(it, None)
        if first is None or len(first) > 90 * RATE or next(it, None) is not None:
            raise ValueError("Reference duration")
        turns = self.turns(first)
        if (
            not turns
            or any(who is None or overlap for _, _, who, overlap in turns)
            or len({v[2] for v in turns}) != 1
        ):
            raise ValueError("Expected one speaker")
        speech = [first[a:b] for a, b, _, _ in turns]
        seconds = sum(len(part) for part in speech) / RATE
        if seconds < 5:
            raise ValueError("Insufficient speech")
        vector = self.embedding(speech)
        if vector is None:
            raise ValueError("No reference")
        return {"model": VOICE_MODEL, "vector": vector.tolist()}

    def analyze(self, data, compare=False):
        total = 0
        clipped = 0
        power = 0.0
        speech_size = 0
        result = []
        voices = {}
        durations = {}
        next_id = 1
        size = 0
        for x in blocks(data):
            turns = self.turns(x)
            clipped += int(np.count_nonzero(np.abs(x) > 0.995))
            local = {}
            for left, right, person, overlap in turns:
                if person is not None and not overlap:
                    local.setdefault(person, []).append(x[left:right])
            used = set()
            mapping = {}
            for person, parts in local.items():
                # Anonymous speaker centroids stay in memory only while this file runs.
                vector = self.embedding(parts)
                candidates = []
                if vector is not None:
                    candidates = sorted(
                        (
                            (float(vector @ v), k)
                            for k, v in voices.items()
                            if k not in used
                        ),
                        reverse=True,
                    )
                if (
                    candidates
                    and candidates[0][0] > 0.64
                    and (
                        len(candidates) == 1
                        or candidates[0][0] - candidates[1][0] > 0.09
                    )
                ):
                    number = candidates[0][1]
                    voices[number] = normalized(voices[number] + vector)
                elif next_id <= MAX_SPEAKERS:
                    number = next_id
                    next_id += 1
                    if vector is not None:
                        voices[number] = vector
                else:
                    continue
                used.add(number)
                mapping[person] = number
            for start, stop, person, overlap in turns:
                w = x[start:stop].copy()
                if len(w) == 0:
                    continue
                w -= w.mean()
                peak = float(np.max(np.abs(w)))
                if peak < 0.0001:
                    continue
                power += float(np.dot(w, w))
                speech_size += len(w)
                w *= min(8.0, 0.92 / peak)
                stream = self.asr.create_stream()
                stream.accept_waveform(RATE, w)
                self.asr.decode_stream(stream)
                text = " ".join(stream.result.text.split())
                if not text:
                    continue
                lo = (total + start) * 1000 // RATE
                hi = (total + stop) * 1000 // RATE
                number = mapping.get(person, 0)
                durations[number] = durations.get(number, 0) + hi - lo
                result.append(
                    {
                        "start_ms": lo,
                        "end_ms": hi,
                        "speaker": number,
                        "overlap": overlap,
                        "text": text,
                    }
                )
                size += len(text.encode()) + 64
                if size > 1024 * 1024 or len(result) > 10000:
                    raise ValueError("Speech limit")
            total += len(x)
        if not total:
            raise ValueError("Empty recording")
        rms = math.sqrt(power / max(1, speech_size))
        quality = (
            "no_speech"
            if not result
            else "clipping"
            if clipped > total * 0.001
            else "quiet"
            if rms < 0.0126
            else "clear"
        )
        scene, topics, roles = self.classifier.classify(result)
        speakers = [
            {
                "number": n,
                "role": role,
                "vector": voices[n].tolist()
                if compare and n in voices and durations[n] >= 2000
                else None,
            }
            for n, role in roles.items()
        ]
        return {
            "engine": ENGINE_ID,
            "duration_ms": max(1, total * 1000 // RATE),
            "quality": quality,
            "scene": scene,
            "topics": topics,
            "speakers": speakers,
            "segments": result,
            "model": VOICE_MODEL,
        }
