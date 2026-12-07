"""Windows loopback capture and local Whisper phrase detection prototype."""

from __future__ import annotations

import argparse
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


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--list-devices", action="store_true")
    parser.add_argument("--device", help="Nome do dispositivo de saída Windows")
    parser.add_argument("--phrase", action="append", default=[], help="Frase local para teste (repetível)")
    parser.add_argument("--model", default="small")
    parser.add_argument("--language", default="pt")
    parser.add_argument("--segment-seconds", type=int, default=8)
    parser.add_argument("--cpu-threads", type=int, default=4)
    parser.add_argument("--channel-id", help="UUID do canal VPN conectado à Twitch")
    parser.add_argument("--sentry-url", help="URL base do Sentry, por exemplo https://sentry.example")
    args = parser.parse_args()

    try:
        import soundcard as sc
    except ImportError:
        print("Instale os requisitos com: pip install -r requirements.txt", file=sys.stderr)
        return 2

    if args.list_devices:
        for device in sc.all_microphones(include_loopback=True):
            if not device.isloopback:
                continue
            print(device.name)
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

    from faster_whisper import WhisperModel

    loopbacks = sc.all_microphones(include_loopback=True)
    speaker = next((item for item in loopbacks if item.name == args.device and item.isloopback), None)
    if speaker is None:
        print("Dispositivo não encontrado; use --list-devices.", file=sys.stderr)
        return 2

    model = WhisperModel(args.model, device="cpu", compute_type="int8", cpu_threads=args.cpu_threads)
    print(
        "O agente vai capturar o áudio do dispositivo selecionado. "
        "O áudio e a transcrição ficam locais; frases detectadas podem solicitar clips à Twitch.",
        flush=True,
    )
    if input("Autoriza iniciar a captura local? [s/N] ").strip().casefold() not in {"s", "sim"}:
        print("Captura cancelada.", flush=True)
        return 0
    print(f"Capturando loopback de {speaker.name}; Ctrl+C encerra. Áudio fica local.", flush=True)
    sample_rate = 16000
    started = time.monotonic()
    try:
        with speaker.recorder(samplerate=sample_rate) as recorder:
            while True:
                audio = recorder.record(numframes=sample_rate * args.segment_seconds)
                if audio.ndim == 2 and audio.shape[1] > 1:
                    audio = audio.mean(axis=1)
                segments, _ = model.transcribe(
                    audio, language=args.language, vad_filter=True, beam_size=1
                )
                for segment in segments:
                    text = segment.text.strip()
                    matches = find_phrases(text, phrases)
                    if matches:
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
                            request = urllib.request.Request(
                                f"{args.sentry_url.rstrip('/')}/api/v1/channels/{args.channel_id}/clips/trigger",
                                data=request_body,
                                headers={
                                    "Authorization": f"Bearer {access_token}",
                                    "Content-Type": "application/json",
                                },
                                method="POST",
                            )
                            try:
                                with urllib.request.urlopen(request, timeout=25) as response:
                                    detection["clip"] = json.loads(response.read())
                            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as error:
                                detection["clipError"] = str(error)
                        print(json.dumps(detection, ensure_ascii=False), flush=True)
    except KeyboardInterrupt:
        print("Agente encerrado.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
