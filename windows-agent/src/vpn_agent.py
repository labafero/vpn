"""Windows loopback capture and local Whisper phrase detection prototype."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor
import json
import re
import sys
import time
import os
import urllib.error
import urllib.request
from datetime import datetime, timezone
from typing import Iterable


def normalize(text: str) -> str:
    return " ".join(re.findall(r"\w+", text.casefold(), flags=re.UNICODE))


def find_phrases(text: str, phrases: Iterable[str]) -> list[str]:
    normalized = normalize(text)
    if not normalized:
        return []
    padded = f" {normalized} "
    return [phrase for phrase in phrases if f" {normalize(phrase)} " in padded]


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


def emit_segment(segment, args, phrases, phrase_records, access_token, started):
    text = segment.text.strip()
    matches = find_phrases(text, phrases)
    if not matches:
        return
    detection = {
        "type": "trigger",
        "phrases": matches,
        "capturedAt": datetime.now(timezone.utc).isoformat(),
        "localOffsetSeconds": round(time.monotonic() - started),
        "segmentStartSeconds": segment.start,
        "segmentEndSeconds": segment.end,
    }
    if args.channel_id:
        matched_records = [row for row in phrase_records if row["text"] in matches]
        request_body = json.dumps({
            "segmentDurationSeconds": args.segment_seconds,
            "detections": [
                {
                    "phraseId": row["id"],
                    "phraseVersion": row["version"],
                    "segmentStartSeconds": segment.start,
                    "segmentEndSeconds": segment.end,
                }
                for row in matched_records
            ],
        }).encode("utf-8")
        try:
            response = open_authenticated_request(
                f"{args.sentry_url.rstrip('/')}/api/v1/channels/{args.channel_id}/clips/trigger",
                data=request_body,
                method="POST",
                access_token=access_token,
            )
            with response:
                detection["clip"] = json.loads(response.read())
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
            detection["clipError"] = str(error)
    print(json.dumps(detection, ensure_ascii=False), flush=True)


def open_authenticated_request(url, *, data, method, access_token):
    headers = {"Content-Type": "application/json"}
    token = os.environ.get("VPN_ACCESS_TOKEN", access_token)
    request = urllib.request.Request(
        url, data=data, headers={**headers, "Authorization": f"Bearer {token}"}, method=method
    )
    try:
        return urllib.request.urlopen(request, timeout=25)
    except urllib.error.HTTPError as error:
        if error.code != 401:
            raise
    supabase_url = os.environ.get("VPN_SUPABASE_URL", "")
    supabase_key = os.environ.get("VPN_SUPABASE_KEY", "")
    refresh_token = os.environ.get("VPN_REFRESH_TOKEN", "")
    if not (supabase_url and supabase_key and refresh_token):
        raise urllib.error.HTTPError(url, 401, "VPN session expired", {}, None)
    refresh_request = urllib.request.Request(
        f"{supabase_url.rstrip('/')}/auth/v1/token?grant_type=refresh_token",
        data=json.dumps({"refresh_token": refresh_token}).encode("utf-8"),
        headers={"apikey": supabase_key, "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(refresh_request, timeout=15) as response:
        session = json.loads(response.read())
    os.environ["VPN_ACCESS_TOKEN"] = session["access_token"]
    os.environ["VPN_REFRESH_TOKEN"] = session["refresh_token"]
    retry = urllib.request.Request(
        url,
        data=data,
        headers={**headers, "Authorization": f"Bearer {session['access_token']}"},
        method=method,
    )
    return urllib.request.urlopen(retry, timeout=25)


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
    phrases = args.phrase
    phrase_records = []
    if args.channel_id:
        request = urllib.request.Request(
            f"{args.sentry_url.rstrip('/')}/api/v1/channels/{args.channel_id}/trigger-phrases",
            headers={"Authorization": f"Bearer {access_token}"},
        )
        try:
            with urllib.request.urlopen(request, timeout=15) as response:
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
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, ValueError) as error:
            print(f"Não foi possível carregar frases-gatilho do Sentry: {error}", file=sys.stderr)
            return 2
    if not phrases:
        parser.error("nenhuma frase-gatilho configurada; configure frases no Monitor ou use --phrase")
    if not 2 <= args.segment_seconds <= 30:
        parser.error("--segment-seconds deve estar entre 2 e 30")

    os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
    from faster_whisper import WhisperModel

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
        f"Carregando Whisper '{args.model}'. No primeiro uso, o modelo será baixado e ficará no cache local.",
        flush=True,
    )
    model = WhisperModel(args.model, device="cpu", compute_type="int8", cpu_threads=args.cpu_threads)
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
    sources = speaker.name + (f" + {microphone.name}" if microphone else "")
    print(f"Capturando {sources}; Ctrl+C encerra. Áudio fica local.", flush=True)
    sample_rate = 16000
    started = time.monotonic()
    try:
        with speaker.recorder(samplerate=sample_rate) as output_recorder:
            if microphone:
                with microphone.recorder(samplerate=sample_rate) as microphone_recorder:
                    with ThreadPoolExecutor(max_workers=2) as executor:
                        while True:
                            frames = sample_rate * args.segment_seconds
                            output_future = executor.submit(output_recorder.record, frames)
                            microphone_future = executor.submit(microphone_recorder.record, frames)
                            audio = mix_audio(output_future.result(), microphone_future.result())
                            segments, _ = model.transcribe(
                                audio, language=args.language, vad_filter=True, beam_size=1
                            )
                            for segment in segments:
                                emit_segment(segment, args, phrases, phrase_records, access_token, started)
            else:
                while True:
                    audio = to_mono(output_recorder.record(numframes=sample_rate * args.segment_seconds))
                    segments, _ = model.transcribe(
                        audio, language=args.language, vad_filter=True, beam_size=1
                    )
                    for segment in segments:
                        emit_segment(segment, args, phrases, phrase_records, access_token, started)
    except KeyboardInterrupt:
        print("Agente encerrado.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
