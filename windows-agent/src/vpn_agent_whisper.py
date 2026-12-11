"""Run Whisper inference outside the process that drains the WASAPI buffers."""

from contextlib import contextmanager, redirect_stdout
import json
import os
from pathlib import Path
from struct import Struct
import subprocess
import sys
from types import SimpleNamespace

from vpn_agent_history import SAMPLE_RATE


FRAME_LENGTH = Struct("<I")
MAX_BLOCK_BYTES = 30 * SAMPLE_RATE * 4
READY = b"READY\n"


def serve_requests(source, destination, decode):
    import numpy as np

    destination.write(READY)
    destination.flush()
    while header := source.read(FRAME_LENGTH.size):
        if len(header) != FRAME_LENGTH.size:
            raise ValueError("Cabeçalho de áudio incompleto")
        (length,) = FRAME_LENGTH.unpack(header)
        if not 0 < length <= MAX_BLOCK_BYTES or length % 4:
            raise ValueError("Tamanho inválido de bloco Whisper")
        raw = source.read(length)
        if len(raw) != length:
            raise ValueError("Bloco de áudio incompleto")
        segments = [
            {
                "text": segment.text,
                "start": float(segment.start),
                "end": float(segment.end),
                "words": [
                    {"word": word.word, "start": float(word.start), "end": float(word.end)}
                    for word in segment.words or ()
                ],
            }
            for segment in decode(np.frombuffer(raw, dtype="<f4"))
        ]
        destination.write(json.dumps(segments).encode("utf-8") + b"\n")
        destination.flush()


@contextmanager
def whisper_worker(model_name, cpu_threads, language, hotwords):
    env = os.environ.copy()
    for name in ("VPN_ACCESS_TOKEN", "VPN_REFRESH_TOKEN", "VPN_SUPABASE_URL", "VPN_SUPABASE_KEY"):
        env.pop(name, None)
    if getattr(sys, "frozen", False):
        command = [str(Path(sys.executable).with_name("vpn-agent-whisper.exe"))]
    else:
        command = [sys.executable, "-m", "vpn_agent_whisper"]
    command.extend([model_name, str(cpu_threads), language, hotwords])
    process = subprocess.Popen(
        command,
        env=env,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        creationflags=subprocess.CREATE_NO_WINDOW if getattr(sys, "frozen", False) else 0,
    )
    try:
        if process.stdout.readline() != READY:
            raise RuntimeError("O processo do Whisper não conseguiu inicializar.")

        def transcribe(audio):
            raw = audio.astype("<f4", copy=False).tobytes()
            try:
                process.stdin.write(FRAME_LENGTH.pack(len(raw)))
                process.stdin.write(raw)
                process.stdin.flush()
            except OSError as error:
                raise RuntimeError("O processo do Whisper encerrou durante a captura.") from error
            result = process.stdout.readline()
            if not result:
                raise RuntimeError("O processo do Whisper encerrou sem devolver a transcrição.")
            return json.loads(result, object_hook=lambda value: SimpleNamespace(**value))

        yield transcribe
    finally:
        try:
            process.stdin.close()
        except BrokenPipeError:
            pass
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        finally:
            process.stdout.close()


def main():
    model_name, cpu_threads, language, hotwords = sys.argv[1:]
    destination = sys.stdout.buffer
    # This pipe carries only the protocol. Model diagnostics go to stderr.
    with redirect_stdout(sys.stderr):
        from faster_whisper import WhisperModel

        model = WhisperModel(model_name, device="cpu", compute_type="int8", cpu_threads=int(cpu_threads))

        def decode(audio):
            segments, _ = model.transcribe(
                audio, language=language, vad_filter=True, beam_size=1, word_timestamps=True, hotwords=hotwords
            )
            return segments

        try:
            serve_requests(sys.stdin.buffer, destination, decode)
        except BrokenPipeError:
            return


if __name__ == "__main__":
    main()
