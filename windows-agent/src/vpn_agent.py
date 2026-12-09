"""Windows loopback capture and local Whisper phrase detection prototype."""

from __future__ import annotations

import argparse
from base64 import b64encode
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
import json
from queue import Empty, Full, Queue
import re
import sys
import time
import os
from urllib.error import HTTPError
from datetime import datetime, timedelta, timezone
from math import log10
from threading import Barrier, Event
from typing import Iterable
from uuid import uuid4

from vpn_agent_history import SAMPLE_RATE, encode_fragment
from vpn_agent_state import encode_session_update, open_vpn_request, save_session
from vpn_agent_whisper import whisper_worker


def normalize(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.casefold(), flags=re.UNICODE))


def find_phrases(text: str, phrases: Iterable[str]) -> list[str]:
    normalized = normalize(text)
    if not normalized:
        return []
    padded = f" {normalized} "
    return [phrase for phrase in phrases if f" {normalize(phrase)} " in padded]


def phrase_occurrences(segment, phrases):
    tokens = [
        (token, word.start, word.end)
        for word in (getattr(segment, "words", None) or [])
        for token in normalize(word.word).split()
    ]
    if not tokens:
        return [(phrase, segment.start, segment.end) for phrase in find_phrases(segment.text, phrases)]

    words = [token[0] for token in tokens]
    occurrences = []
    for phrase in phrases:
        expected = normalize(phrase).split()
        if not expected:
            continue
        for start in range(len(words) - len(expected) + 1):
            cursor = start
            for word in expected:
                if words[cursor:cursor + 1] == [word]:
                    cursor += 1
                elif (
                    len(word) >= 3
                    and word.isascii()
                    and word.isalpha()
                    and words[cursor:cursor + len(word)] == list(word)
                ):
                    cursor += len(word)
                else:
                    break
            else:
                occurrences.append((phrase, tokens[start][1], tokens[cursor - 1][2]))
    return sorted(occurrences, key=lambda match: match[1])


def to_mono(audio):
    if hasattr(audio, "ndim"):
        if audio.ndim == 2 and audio.shape[1] > 1:
            return audio.mean(axis=1)
        return audio.reshape(-1)
    return [sum(frame) / len(frame) if isinstance(frame, (list, tuple)) else frame for frame in audio]


def mix_audio(output_audio, microphone_audio):
    output_mono = to_mono(output_audio)
    microphone_mono = to_mono(microphone_audio)
    frame_count = min(len(output_mono), len(microphone_mono))
    if frame_count == 0:
        return output_mono[:0]
    if hasattr(output_mono, "ndim"):
        return (output_mono[:frame_count] + microphone_mono[:frame_count]) * 0.5
    return [(float(output_mono[index]) + float(microphone_mono[index])) * 0.5 for index in range(frame_count)]


def enqueue_latest(blocks, block, overflow_message):
    try:
        blocks.put_nowait(block)
    except Full:
        try:
            blocks.get_nowait()
        except Empty:
            pass
        else:
            print(overflow_message, flush=True)
        blocks.put_nowait(block)


def emit_event(event_type, **fields):
    print(json.dumps({"type": event_type, **fields}, ensure_ascii=False), flush=True)


@contextmanager
def capture_devices(output, microphone, sample_rate, frames, *, show_levels=False):
    import numpy as np

    devices = [output, microphone] if microphone else [output]
    streams = [Queue(maxsize=2) for _ in devices]
    stopping = Event()
    ready = Barrier(len(devices))
    read_size = max(1, sample_rate // 4)
    levels = [None] * len(devices)

    def record(index, device, blocks):
        try:
            with device.recorder(samplerate=sample_rate) as recorder:
                ready.wait()
                sequence = 0
                while not stopping.is_set():
                    chunks = []
                    remaining = frames
                    while remaining and not stopping.is_set():
                        audio = recorder.record(numframes=min(read_size, remaining))
                        if show_levels and audio.size:
                            peak = float(np.max(np.abs(audio)))
                            levels[index] = round(min(0.0, 20 * log10(max(peak, 0.001))))
                        chunks.append(to_mono(audio))
                        remaining -= len(audio)
                    if stopping.is_set():
                        return
                    timestamp = datetime.now(timezone.utc).isoformat(), time.monotonic()
                    enqueue_latest(
                        blocks, (sequence, np.concatenate(chunks), timestamp),
                        f"A mistura está atrasada. Um bloco antigo foi descartado de {device.name}.",
                    )
                    sequence += 1
        except Exception:
            ready.abort()
            raise

    def publish_levels():
        while not stopping.wait(0.25):
            emit_event("audio_levels", output=levels[0], microphone=levels[1] if microphone else None)

    with ThreadPoolExecutor(max_workers=len(devices) + int(show_levels)) as executor:
        workers = [
            executor.submit(record, index, device, blocks)
            for index, (device, blocks) in enumerate(zip(devices, streams))
        ]
        if show_levels:
            workers.append(executor.submit(publish_levels))

        def read(blocks):
            while True:
                for worker in workers:
                    if worker.done():
                        worker.result()
                try:
                    return blocks.get(timeout=0.1)
                except Empty:
                    continue

        def capture():
            output_sequence, output_audio, timestamp = read(streams[0])
            if not microphone:
                return output_audio, timestamp

            mic_sequence, mic_audio, _ = read(streams[1])
            while output_sequence != mic_sequence:
                if output_sequence < mic_sequence:
                    output_sequence, output_audio, timestamp = read(streams[0])
                else:
                    mic_sequence, mic_audio, _ = read(streams[1])
            return mix_audio(output_audio, mic_audio), timestamp

        try:
            yield capture
        finally:
            stopping.set()
            # Wake readers waiting for a second device that could not open.
            ready.abort()


def process_audio(source, transcribe):
    blocks = Queue(maxsize=2)
    stopping = Event()

    def process():
        while not stopping.is_set():
            try:
                block = blocks.get(timeout=0.1)
            except Empty:
                continue
            transcribe(block)

    with ThreadPoolExecutor(max_workers=1) as executor:
        worker = executor.submit(process)
        try:
            with source as capture:
                while True:
                    block = capture()
                    if worker.done():
                        worker.result()
                    enqueue_latest(blocks, block, "A transcrição está atrasada. Um bloco antigo de áudio foi descartado.")
        finally:
            stopping.set()


def emit_segment(segment, args, phrases, phrase_records, session, started, captured, *, audio=None):
    occurrences = phrase_occurrences(segment, phrases)
    if not occurrences:
        return
    matches = list(dict.fromkeys(phrase for phrase, _, _ in occurrences))
    create_clip = bool(args.channel_id and not args.local_only)
    detection_ids = []
    if audio is not None and os.environ.get("VPN_AGENT_UI") == "1":
        block_start = datetime.fromisoformat(captured[0]) - timedelta(seconds=len(audio) / SAMPLE_RATE)
        for phrase, start, end in occurrences:
            detection_id = uuid4().hex
            detection_ids.append(detection_id)
            event_time = block_start + timedelta(seconds=start)
            fragment = encode_fragment(audio, start, end)
            emit_event(
                "trigger_matched", phrases=[phrase], detectionId=detection_id,
                capturedAt=event_time.isoformat(), audio=b64encode(fragment).decode("ascii"),
                localOnly=not create_clip,
            )
    elif os.environ.get("VPN_AGENT_UI") == "1":
        emit_event("trigger_matched", phrases=matches)
    detection = {
        "type": "trigger",
        "phrases": matches,
        "capturedAt": captured[0],
        "localOffsetSeconds": round(captured[1] - started),
        "segmentStartSeconds": segment.start,
        "segmentEndSeconds": segment.end,
    }
    if detection_ids:
        detection["detectionIds"] = detection_ids
        detection["localOnly"] = not create_clip
    if create_clip:
        records_by_text = {row["text"]: row for row in phrase_records}
        matched = [(records_by_text[phrase], start, end) for phrase, start, end in occurrences if phrase in records_by_text]
        # The contract accepts up to 10 entries. Preserve both bounds of the requested clip.
        if len(matched) > 10:
            matched = matched[:9] + matched[-1:]
        request_body = json.dumps({
            "segmentCapturedAt": captured[0],
            "segmentDurationSeconds": args.segment_seconds,
            "detections": [
                {
                    "phraseId": row["id"],
                    "phraseVersion": row["version"],
                    "segmentStartSeconds": start,
                    "segmentEndSeconds": end,
                }
                for row, start, end in matched
            ],
        }).encode("utf-8")
        try:
            response = open_vpn_request(
                f"{args.sentry_url.rstrip('/')}/api/v1/channels/{args.channel_id}/clips/trigger",
                data=request_body,
                method="POST",
                session=session,
                on_refresh=remember_worker_session,
            )
            with response:
                detection["clip"] = json.loads(response.read())
        except HTTPError as error:
            detection["clipError"] = str(error)
            with error:
                try:
                    code = json.load(error).get("code")
                except (AttributeError, OSError, ValueError):
                    code = None
                if code in (
                    "CLIP_VOD_UNAVAILABLE", "CLIP_VOD_RANGE_UNAVAILABLE", "CLIP_VOD_METADATA_MISMATCH"
                ):
                    detection["clipErrorCode"] = code
        except (OSError, ValueError) as error:
            detection["clipError"] = str(error)
    print(json.dumps(detection, ensure_ascii=False), flush=True)


def remember_worker_session(session):
    remember = os.environ.get("VPN_REMEMBER_SESSION")
    if remember == "1":
        save_session(session)
    elif remember == "0":
        print(encode_session_update(session), flush=True)


def main() -> int:
    if len(sys.argv) == 1:
        from vpn_agent_ui import launch_ui

        return launch_ui()
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list-devices", action="store_true")
    parser.add_argument("--device", help="Nome do dispositivo de saída Windows")
    parser.add_argument("--microphone-device", help="Nome do microfone de entrada Windows")
    parser.add_argument("--phrase", action="append", default=[], help="Frase local para teste (repetível)")
    parser.add_argument("--model", default="small")
    parser.add_argument("--language", default="pt")
    parser.add_argument("--segment-seconds", type=int, default=8)
    parser.add_argument("--cpu-threads", type=int, default=4)
    parser.add_argument("--channel-id", help="UUID do canal VPN conectado à Twitch")
    parser.add_argument("--sentry-url", help="URL base do Sentry, por exemplo https://sentry.example")
    parser.add_argument("--consent-accepted", action="store_true")
    parser.add_argument("--local-only", action="store_true", help="Detectar frases sem solicitar clips")
    args = parser.parse_args()

    try:
        import soundcard as sc
    except ImportError:
        print("Instale os requisitos com: pip install -r requirements.txt", file=sys.stderr)
        return 2

    if args.list_devices:
        print("Saídas/loopback:")
        for device in sc.all_microphones(include_loopback=True):
            if device.isloopback:
                print(f"  {device.name}")
        print("Microfones/entrada:")
        for device in sc.all_microphones(include_loopback=False):
            print(f"  {device.name}")
        return 0

    if not args.device:
        parser.error("--device é obrigatório")
    access_token = os.environ.get("VPN_ACCESS_TOKEN", "")
    if bool(args.channel_id) != bool(args.sentry_url) or (args.channel_id and not access_token):
        parser.error("para criar clips configure --channel-id, --sentry-url e VPN_ACCESS_TOKEN")
    session = {
        "accessToken": access_token,
        "refreshToken": os.environ.get("VPN_REFRESH_TOKEN", ""),
        "supabaseUrl": os.environ.get("VPN_SUPABASE_URL", ""),
        "supabaseKey": os.environ.get("VPN_SUPABASE_KEY", ""),
        "sentryApiUrl": f"{args.sentry_url.rstrip('/')}/api/v1" if args.sentry_url else "",
        "channelId": args.channel_id,
    }
    phrases = args.phrase
    phrase_records = []
    if args.channel_id:
        try:
            with open_vpn_request(
                f"{session['sentryApiUrl']}/channels/{args.channel_id}/trigger-phrases",
                session,
                on_refresh=remember_worker_session,
            ) as response:
                configured = json.loads(response.read())
            if not isinstance(configured, list):
                raise ValueError("Resposta inválida de frases-gatilho")
            phrase_records = [
                row
                for row in configured
                if isinstance(row, dict)
                and isinstance(row.get("id"), str)
                and isinstance(row.get("version"), int)
                and isinstance(row.get("text"), str)
                and row.get("enabled") is True
            ]
            phrases = [row["text"] for row in phrase_records]
        except (OSError, ValueError) as error:
            print(f"Não foi possível carregar frases-gatilho do Sentry: {error}", file=sys.stderr)
            return 2
    if not phrases:
        parser.error("nenhuma frase-gatilho configurada; configure frases no Monitor ou use --phrase")
    if not 2 <= args.segment_seconds <= 30:
        parser.error("--segment-seconds deve estar entre 2 e 30")

    emit_event("active_phrases", phrases=phrases)
    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
    loopbacks = sc.all_microphones(include_loopback=True)
    speaker = next(
        (item for item in loopbacks if item.name == args.device and item.isloopback), None
    )
    if speaker is None:
        print("Saída não encontrada; use --list-devices.", file=sys.stderr)
        return 2
    microphone = (
        next(
            (item for item in sc.all_microphones(include_loopback=False) if item.name == args.microphone_device),
            None,
        )
        if args.microphone_device
        else None
    )
    if args.microphone_device and microphone is None:
        print("Microfone não encontrado; use --list-devices.", file=sys.stderr)
        return 2

    print(
        "O agente vai capturar o áudio do dispositivo selecionado. "
        "O áudio e a transcrição ficam locais; frases detectadas podem solicitar clips à Twitch.",
        flush=True,
    )
    if not args.consent_accepted and input(
        "Autoriza iniciar a captura local? [s/N] "
    ).strip().casefold() not in {"s", "sim"}:
        print("Captura cancelada.", flush=True)
        return 0
    print(
        f"Carregando Whisper '{args.model}'. No primeiro uso, o modelo será baixado e ficará no cache local.",
        flush=True,
    )
    try:
        with whisper_worker(args.model, args.cpu_threads, args.language, ", ".join(phrases)) as decode:
            sources = speaker.name + (f" + {microphone.name}" if microphone else "")
            print(f"Capturando {sources}; Ctrl+C encerra. Áudio fica local.", flush=True)
            started = time.monotonic()

            def transcribe(block):
                audio, timestamp = block
                for segment in decode(audio):
                    emit_segment(segment, args, phrases, phrase_records, session, started, timestamp, audio=audio)

            frames = SAMPLE_RATE * args.segment_seconds
            show_levels = os.environ.get("VPN_AGENT_UI") == "1"
            source = capture_devices(speaker, microphone, SAMPLE_RATE, frames, show_levels=show_levels)
            process_audio(source, transcribe)
    except KeyboardInterrupt:
        print("Agente encerrado.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
