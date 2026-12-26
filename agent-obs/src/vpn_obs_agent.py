"""Local auth, Whisper, and Sentry worker launched by the native OBS plugin."""

from __future__ import annotations

import argparse
import base64
from collections import deque
from datetime import datetime, timezone
from itertools import chain
import json
import os
import re
from threading import Condition, Event, Thread
import struct
import sys
import time
from urllib.error import HTTPError

from vpn_obs_detection import emit_event, emit_segment
from vpn_obs_pairing import MONITOR_URL, PairingServer
from vpn_obs_state import (
    SessionExpiredError,
    forget_session,
    load_session,
    open_vpn_request,
    save_session,
)
from vpn_obs_whisper import whisper_worker


OBS_FRAME = struct.Struct("<IIQ")
SAMPLE_RATE = 16000
MAX_FRAMES = 48000
MAX_PENDING_AUDIO_SECONDS = 300.0
MAX_PENDING_AUDIO_BLOCKS = 32768


def _user_id(access_token: str) -> str:
    parts = access_token.split(".")
    if len(parts) != 3:
        raise ValueError("Sessão VPN inválida")
    payload = parts[1] + "=" * (-len(parts[1]) % 4)
    claims = json.loads(base64.urlsafe_b64decode(payload))
    user_id = claims.get("sub")
    if not isinstance(user_id, str) or not user_id:
        raise ValueError("Identidade VPN inválida")
    return user_id


def _load_overlay_presets(session):
    endpoint = f"{session['sentryApiUrl']}/overlays/access"
    try:
        with open_vpn_request(endpoint, session, on_refresh=save_session) as response:
            access = json.loads(response.read())
    except Exception:
        emit_event("warning", message="Não foi possível consultar o token de overlays.")
        return []

    key = access.get("key") if isinstance(access, dict) else None
    if not isinstance(key, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", key) or access.get("channelId") != session["channelId"]:
        emit_event("warning", message="Crie o token em Overlays e selecione este canal na aba Monitor.")
        return []
    return [{"name": "Fonte VPN", "url": f"{MONITOR_URL}/overlays/fonte#{key}", "width": 1920, "height": 1080}]


def scene_bridge(session, source, output):
    """Only the paired agent can report the local list or receive a scene UUID."""
    if not session or not session.get("agentToken"):
        return 2
    endpoint = f"{session['sentryApiUrl']}/overlays/sync"
    instance = None

    def exchange(report):
        with open_vpn_request(
            endpoint, session, on_refresh=save_session, method="POST",
            data=json.dumps(report).encode("utf-8"), timeout=3,
        ) as response:
            return json.loads(response.read())

    try:
        for line in source:
            try:
                report = json.loads(line)
                instance = report["instanceId"]
                target = exchange(report).get("targetId")
                if target not in {item["id"] for item in report["scenes"]}:
                    target = None
                result = {"targetId": target, "instanceId": instance}
            except SessionExpiredError:
                return 2
            except (OSError, ValueError, KeyError, TypeError):
                result = {"error": True}
            print(json.dumps(result), file=output, flush=True)
    finally:
        if instance:
            try:
                exchange({"instanceId": instance, "activeId": None, "scenes": []})
            except Exception:
                pass
    return 0


def _session_from_disk():
    try:
        return load_session()
    except (OSError, ValueError):
        return None


def _ensure_agent_credential(session):
    if session.get("agentToken"):
        return session
    user_id = _user_id(session["accessToken"])
    endpoint = f"{session['sentryApiUrl'].rstrip('/')}/agent-sessions"
    body = json.dumps({"channelId": session["channelId"]}).encode("utf-8")
    with open_vpn_request(
        endpoint,
        session,
        on_refresh=lambda _session: None,
        data=body,
        method="POST",
    ) as response:
        credential = json.loads(response.read())
    token = credential.get("token") if isinstance(credential, dict) else None
    if (
        not isinstance(token, str)
        or not re.fullmatch(r"vpnobs_[A-Za-z0-9_-]{43}", token)
        or credential.get("userId") != user_id
        or credential.get("channelId") != session["channelId"]
    ):
        raise ValueError("Resposta inválida ao parear a credencial local do OBS.")
    session["agentToken"] = token
    session["userId"] = user_id
    session.pop("accessToken", None)
    session.pop("refreshToken", None)
    save_session(session)
    return session


def _trigger_phrase_request(session, operation, phrase_id=None, text=None, enabled=None, on_mutation=None):
    base = session["sentryApiUrl"].rstrip("/")
    if not base.endswith("/api/v1"):
        base += "/api/v1"
    endpoint = f"{base}/channels/{session['channelId']}/trigger-phrases"
    method = "GET"
    body = None

    if operation == "create":
        body = json.dumps({"text": text}).encode("utf-8")
        method = "POST"
    elif operation == "update":
        endpoint += f"/{phrase_id}"
        values = {}
        if text is not None:
            values["text"] = text
        if enabled is not None:
            values["enabled"] = enabled
        body = json.dumps(values).encode("utf-8")
        method = "PATCH"

    with open_vpn_request(
        endpoint,
        session,
        on_refresh=save_session,
        data=body,
        method=method,
    ) as response:
        if method != "GET":
            if on_mutation:
                on_mutation()
            response.read()

    if operation != "list":
        endpoint = f"{base}/channels/{session['channelId']}/trigger-phrases"
    with open_vpn_request(endpoint, session, on_refresh=save_session) as response:
        phrases = json.loads(response.read())
    if not isinstance(phrases, list):
        raise ValueError("Resposta inválida ao carregar frases-gatilho.")
    return phrases


def manage_trigger_phrases(args):
    session = _session_from_disk()
    if not session:
        emit_event("trigger_phrases_error", message="Conecte a conta VPN primeiro.")
        return 2

    operation = args.phrase_operation
    text = args.phrase_text.strip() if args.phrase_text is not None else None
    enabled = None if args.phrase_enabled is None else args.phrase_enabled == "true"
    if operation in ("create", "update") and text is not None and not 1 <= len(text) <= 200:
        emit_event("trigger_phrases_error", message="Use uma frase com até 200 caracteres.")
        return 2
    if operation == "update" and not args.phrase_id:
        emit_event("trigger_phrases_error", message="Selecione uma frase para editar.")
        return 2
    if operation == "update" and text is None and enabled is None:
        emit_event("trigger_phrases_error", message="Nenhuma alteração foi informada.")
        return 2

    mutation_applied = False

    def mark_mutation_applied():
        nonlocal mutation_applied
        mutation_applied = True

    try:
        if not session.get("agentToken"):
            _user_id(session["accessToken"])
        phrases = _trigger_phrase_request(
            session,
            operation,
            phrase_id=args.phrase_id,
            text=text,
            enabled=enabled,
            on_mutation=mark_mutation_applied,
        )
        emit_event(
            "trigger_phrases",
            phrases=phrases,
            changed=operation != "list",
            reloadAgent=True,
        )
        return 0
    except HTTPError as error:
        try:
            payload = json.load(error)
        except (OSError, ValueError):
            payload = {}
        finally:
            error.close()
        if not isinstance(payload, dict):
            payload = {}
        code = payload.get("error_code") or payload.get("code")
        if code == "refresh_token_already_used" or error.code == 401:
            message = "Sessão VPN expirada. Desconecte e conecte a conta novamente."
        elif error.code == 400:
            message = "Frase inválida ou já cadastrada. Use de 1 a 200 caracteres."
        elif error.code == 403:
            message = "A conta VPN não tem acesso ao canal selecionado."
        else:
            message = "Não foi possível carregar ou salvar as frases-gatilho no Sentry."
        emit_event("trigger_phrases_error", message=message, changed=mutation_applied)
        return 2
    except SessionExpiredError as error:
        emit_event("trigger_phrases_error", message=str(error), changed=mutation_applied)
        return 2
    except Exception:
        emit_event(
            "trigger_phrases_error",
            message="Não foi possível acessar as frases-gatilho.",
            changed=mutation_applied,
        )
        return 2


def run_agent(args) -> int:
    """Pair the account if needed, then transcribe audio received from OBS."""
    import numpy as np

    session = _session_from_disk()
    if session:
        try:
            session = _ensure_agent_credential(session)
        except SessionExpiredError:
            forget_session()
            session = None
        except Exception as error:
            emit_event("error", message=f"Não foi possível preparar a conexão VPN: {error}")
            return 2

    if not session:
        pairing = PairingServer()
        pairing.start()
        emit_event("pairing_ready", port=pairing.port, state=pairing.state, url=MONITOR_URL)
        try:
            paired = pairing.result.get()
        except KeyboardInterrupt:
            return 1
        finally:
            pairing.close()
        session = dict(paired)
        session["sentryApiUrl"] = session["sentryApiUrl"].rstrip("/")
        if not session["sentryApiUrl"].endswith("/api/v1"):
            session["sentryApiUrl"] += "/api/v1"
        try:
            session = _ensure_agent_credential(session)
        except Exception as error:
            emit_event("error", message=f"Não foi possível criar a credencial do OBS: {error}")
            return 2

    try:
        endpoint = f"{session['sentryApiUrl']}/channels/{session['channelId']}/trigger-phrases"
        with open_vpn_request(endpoint, session, on_refresh=save_session) as response:
            configured = json.loads(response.read())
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
        emit_event(
            "paired",
            channelId=session["channelId"],
            overlays=_load_overlay_presets(session),
            triggerPhrases=configured,
        )
        if not phrases:
            emit_event("error", message="Nenhuma frase-gatilho ativa no Monitor.")
            return 2
        emit_event("active_phrases", phrases=phrases)
    except Exception as error:
        emit_event("error", message=f"Não foi possível preparar a detecção: {error}")
        return 2

    args.channel_id = session["channelId"]
    args.sentry_url = session["sentryApiUrl"].removesuffix("/api/v1")
    frames_per_segment = SAMPLE_RATE * args.segment_seconds
    samples = np.empty(0, dtype=np.float32)
    segment_end_ns = None
    started = time.monotonic()

    def audio_blocks():
        pending = deque()
        pending_condition = Condition()
        reader_done = Event()
        reader_error = []
        pending_seconds = 0.0
        dropped_seconds = 0.0
        dropped_blocks = 0

        def read_input():
            nonlocal pending_seconds, dropped_seconds, dropped_blocks
            try:
                while True:
                    header = sys.stdin.buffer.read(OBS_FRAME.size)
                    if not header:
                        return
                    if len(header) != OBS_FRAME.size:
                        raise ValueError("Cabeçalho de áudio OBS incompleto")
                    sample_rate, frame_count, timestamp_ns = OBS_FRAME.unpack(header)
                    if not 8000 <= sample_rate <= 192000 or not 0 < frame_count <= MAX_FRAMES:
                        raise ValueError("Bloco de áudio OBS inválido")
                    raw = sys.stdin.buffer.read(frame_count * 4)
                    if len(raw) != frame_count * 4:
                        raise ValueError("Bloco de áudio OBS incompleto")
                    block = (sample_rate, frame_count, timestamp_ns, raw)
                    block_seconds = frame_count / sample_rate
                    with pending_condition:
                        while pending and (
                            pending_seconds + block_seconds > MAX_PENDING_AUDIO_SECONDS
                            or len(pending) >= MAX_PENDING_AUDIO_BLOCKS
                        ):
                            dropped = pending.popleft()
                            dropped_seconds += dropped[1] / dropped[0]
                            dropped_blocks += 1
                            pending_seconds -= dropped[1] / dropped[0]
                        pending.append(block)
                        pending_seconds += block_seconds
                        pending_condition.notify()
            except Exception as error:
                reader_error.append(error)
            finally:
                reader_done.set()
                with pending_condition:
                    pending_condition.notify_all()

        Thread(target=read_input, name="vpn-obs-audio-reader", daemon=True).start()
        while True:
            with pending_condition:
                while not pending and not reader_done.is_set():
                    pending_condition.wait(timeout=0.25)
                if not pending and reader_done.is_set():
                    if reader_error:
                        raise reader_error[0]
                    return
                sample_rate, frame_count, timestamp_ns, raw = pending.popleft()
                pending_seconds -= frame_count / sample_rate
                skipped_seconds = dropped_seconds
                skipped_blocks = dropped_blocks
                dropped_seconds = 0.0
                dropped_blocks = 0
            incoming = np.frombuffer(raw, dtype="<f4")
            if sample_rate != SAMPLE_RATE:
                target_frames = max(1, round(frame_count * SAMPLE_RATE / sample_rate))
                incoming = np.interp(
                    np.linspace(0, frame_count - 1, target_frames),
                    np.arange(frame_count),
                    incoming,
                ).astype(np.float32)
            yield incoming, timestamp_ns, skipped_seconds, skipped_blocks

    try:
        blocks = audio_blocks()
        first_block = next(blocks, None)
        if first_block is None:
            return 0
        first_transcription_complete = False
        emit_event("model_loading", message="Carregando Whisper local para iniciar a detecção.")
        with whisper_worker(args.model, args.cpu_threads, args.language, ", ".join(phrases)) as decode:
            emit_event("model_ready", message="Whisper carregado; aguardando o primeiro trecho de áudio.")
            for incoming, timestamp_ns, skipped_seconds, skipped_blocks in chain((first_block,), blocks):
                if skipped_seconds > 0:
                    samples = np.empty(0, dtype=np.float32)
                    segment_end_ns = None
                    event_type = "audio_overrun" if first_transcription_complete else "audio_startup_overrun"
                    emit_event(event_type, seconds=round(skipped_seconds, 1), droppedBlocks=skipped_blocks)
                samples = np.concatenate((samples, incoming))
                segment_end_ns = timestamp_ns
                while len(samples) >= frames_per_segment:
                    audio = samples[:frames_per_segment]
                    samples = samples[frames_per_segment:]
                    end = datetime.fromtimestamp(segment_end_ns / 1e9, timezone.utc)
                    captured = (end.isoformat(), time.monotonic())
                    processing_started = time.perf_counter()
                    inference_started = time.perf_counter()
                    segments = list(decode(audio))
                    inference_seconds = time.perf_counter() - inference_started
                    if os.environ.get("VPN_OBS_DEBUG_TRANSCRIPT") == "1":
                        emit_event(
                            "transcription_preview",
                            text=" ".join(segment.text.strip() for segment in segments).strip()[:400],
                        )
                    phrase_scan = {
                        "textPhraseMatches": 0,
                        "wordTimestampPhraseMatches": 0,
                        "wordTimestampFallbacks": 0,
                    }
                    for segment in segments:
                        segment_scan = emit_segment(
                            segment, args, phrases, phrase_records, session, started, captured
                        )
                        for metric in phrase_scan:
                            phrase_scan[metric] += segment_scan[metric]
                    emit_event(
                        "transcription_processed",
                        model=args.model,
                        audioSeconds=args.segment_seconds,
                        inferenceSeconds=round(inference_seconds, 3),
                        processingSeconds=round(time.perf_counter() - processing_started, 3),
                        audioAgeSeconds=round(max(0.0, time.time() - segment_end_ns / 1e9), 1),
                        transcribedSegments=len(segments),
                        transcriptCharacters=sum(len(segment.text) for segment in segments),
                        **phrase_scan,
                    )
                    first_transcription_complete = True
                    segment_end_ns -= round(args.segment_seconds * 1e9)
    except Exception as error:
        emit_event("error", message=f"A captura OBS foi interrompida: {error}")
        return 2
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--model", default="base")
    parser.add_argument("--language", default="pt")
    parser.add_argument("--segment-seconds", type=int, default=8)
    parser.add_argument("--cpu-threads", type=int, default=4)
    parser.add_argument("--phrase-operation", choices=("list", "create", "update"))
    parser.add_argument("--phrase-id")
    parser.add_argument("--phrase-text")
    parser.add_argument("--phrase-enabled", choices=("true", "false"))
    parser.add_argument("--revoke-session", action="store_true")
    parser.add_argument("--scene-bridge", action="store_true")
    args = parser.parse_args()
    if args.scene_bridge:
        return scene_bridge(_session_from_disk(), sys.stdin, sys.stdout)
    if args.revoke_session:
        session = _session_from_disk()
        if not session or not session.get("agentToken"):
            forget_session()
            return 0
        endpoint = f"{session['sentryApiUrl'].rstrip('/')}/agent-sessions/current"
        try:
            with open_vpn_request(
                endpoint,
                session,
                on_refresh=save_session,
                method="DELETE",
                timeout=5,
            ) as response:
                response.read()
            emit_event("agent_credential_revoked")
            return 0
        except Exception:
            emit_event("agent_credential_revoke_failed")
            return 2
        finally:
            forget_session()
    if args.phrase_operation:
        return manage_trigger_phrases(args)
    if not 2 <= args.segment_seconds <= 30:
        parser.error("--segment-seconds deve estar entre 2 e 30")
    return run_agent(args)


if __name__ == "__main__":
    raise SystemExit(main())
