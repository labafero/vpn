"""Session-only audio fragments and their clip status."""

from dataclasses import dataclass
from io import BytesIO
import wave


SAMPLE_RATE = 16000
MAX_FRAGMENT_SECONDS = 12
MAX_FRAGMENT_BYTES = MAX_FRAGMENT_SECONDS * SAMPLE_RATE * 2 + 44


def encode_fragment(audio, start, end):
    import numpy as np

    first = min(len(audio), max(0, int((start - 1) * SAMPLE_RATE)))
    last = min(len(audio), first + MAX_FRAGMENT_SECONDS * SAMPLE_RATE, int((end + 1) * SAMPLE_RATE))
    if last <= first:
        return b""
    pcm = (np.clip(audio[first:last], -1, 1) * 32767).astype("<i2")
    buffer = BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(SAMPLE_RATE)
        wav.writeframes(pcm.tobytes())
    return buffer.getvalue()


def play_fragment(speaker, audio):
    import numpy as np

    with wave.open(BytesIO(audio), "rb") as wav:
        samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype="<i2").astype(np.float32) / 32768
        sample_rate = wav.getframerate()
    speaker.play(np.repeat(samples[:, None], speaker.channels, axis=1), samplerate=sample_rate)


@dataclass
class Detection:
    captured_at: str
    phrases: tuple[str, ...]
    audio: bytes
    clip_status: str


class DetectionHistory:
    def __init__(self, max_entries=20, max_bytes=2 * 1024 * 1024):
        self.entries: dict[str, Detection] = {}
        self.total_bytes = 0
        self.max_entries = max_entries
        self.max_bytes = max_bytes

    def add(self, key, captured_at, phrases, audio, clip_status):
        if key in self.entries:
            return
        if len(audio) > self.max_bytes:
            audio = b""
        self.entries[key] = Detection(captured_at, tuple(phrases), audio, clip_status)
        self.total_bytes += len(audio)
        while len(self.entries) > self.max_entries or self.total_bytes > self.max_bytes:
            oldest = self.entries.pop(next(iter(self.entries)))
            self.total_bytes -= len(oldest.audio)

    def set_clip_status(self, key, status):
        if key in self.entries:
            self.entries[key].clip_status = status

    def finish_pending(self):
        for entry in self.entries.values():
            if entry.clip_status == "Em andamento":
                entry.clip_status = "Interrompido"


def format_audio_bytes(size):
    return f"{size / 1024:.1f}".replace(".", ",") + " KiB" if size else "0 KiB"
