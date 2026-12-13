"""Windows DPAPI session storage and authenticated VPN requests for OBS agent."""

from __future__ import annotations

import ctypes
from ctypes import wintypes
from contextlib import contextmanager
import errno
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
import time
import urllib.error
import urllib.request


PAIRING_FIELDS = {
    "accessToken",
    "refreshToken",
    "channelId",
    "sentryApiUrl",
    "supabaseUrl",
    "supabaseKey",
}


class SessionExpiredError(RuntimeError):
    """The stored VPN refresh token can no longer renew the local session."""


@contextmanager
def _session_refresh_lock():
    """Serialize refresh-token rotation across OBS worker processes."""
    lock_path = agent_home() / "session-refresh.lock"
    lock_path.parent.mkdir(parents=True, exist_ok=True)
    with lock_path.open("a+b") as lock_file:
        lock_file.seek(0, os.SEEK_END)
        if lock_file.tell() == 0:
            lock_file.write(b"\0")
            lock_file.flush()
        if os.name == "nt":
            import msvcrt

            while True:
                lock_file.seek(0)
                try:
                    msvcrt.locking(lock_file.fileno(), msvcrt.LK_NBLCK, 1)
                    break
                except OSError as error:
                    if error.errno not in (errno.EACCES, errno.EDEADLK):
                        raise
                    time.sleep(0.05)
            try:
                yield
            finally:
                lock_file.seek(0)
                msvcrt.locking(lock_file.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl

            fcntl.flock(lock_file.fileno(), fcntl.LOCK_EX)
            try:
                yield
            finally:
                fcntl.flock(lock_file.fileno(), fcntl.LOCK_UN)


def agent_home():
    return Path(os.environ["LOCALAPPDATA"]) / "vpn-agent-obs"


def _write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent, delete=False) as temporary:
        temp_path = Path(temporary.name)
        try:
            temporary.write(data)
            temporary.close()
            temp_path.replace(path)
        finally:
            temporary.close()
            temp_path.unlink(missing_ok=True)


def _dpapi(data, *, protect):
    class Blob(ctypes.Structure):
        _fields_ = [("size", wintypes.DWORD), ("data", ctypes.c_void_p)]

    buffer = ctypes.create_string_buffer(data)
    source = Blob(len(data), ctypes.cast(buffer, ctypes.c_void_p))
    result = Blob()
    library = ctypes.WinDLL("crypt32", use_last_error=True)
    transform = library.CryptProtectData if protect else library.CryptUnprotectData
    if not transform(ctypes.byref(source), None, None, None, None, 1, ctypes.byref(result)):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        return ctypes.string_at(result.data, result.size)
    finally:
        ctypes.windll.kernel32.LocalFree(ctypes.c_void_p(result.data))


def load_session():
    session_path = agent_home() / "session.dpapi"
    try:
        encrypted = session_path.read_bytes()
    except FileNotFoundError:
        legacy_path = Path(os.environ["LOCALAPPDATA"]) / "vpn-agent" / "session.dpapi"
        try:
            encrypted = legacy_path.read_bytes()
        except FileNotFoundError:
            return None
        session_path.parent.mkdir(parents=True, exist_ok=True)
        legacy_path.replace(session_path)
    session = json.loads(_dpapi(encrypted, protect=False))
    if not isinstance(session, dict) or not all(
        isinstance(session.get(field), str) and session[field]
        for field in ("channelId", "sentryApiUrl", "supabaseUrl", "supabaseKey")
    ):
        raise ValueError("Sessão local inválida")
    if session.get("agentToken"):
        required = ("agentToken", "userId")
    else:
        required = ("accessToken", "refreshToken")
    if not all(isinstance(session.get(field), str) and session[field] for field in required):
        raise ValueError("Sessão local inválida")
    return session


def save_session(session):
    required = ("channelId", "sentryApiUrl", "supabaseUrl", "supabaseKey")
    if session.get("agentToken") and session.get("userId"):
        required += ("agentToken", "userId")
    else:
        required += ("accessToken", "refreshToken")
    payload = {field: session[field] for field in required}
    _write(agent_home() / "session.dpapi", _dpapi(json.dumps(payload).encode(), protect=True))


def forget_session():
    (agent_home() / "session.dpapi").unlink(missing_ok=True)


def open_vpn_request(url, session, *, on_refresh, data=None, method="GET", timeout=25):
    def request():
        token = session.get("agentToken") or session.get("accessToken")
        if not token:
            raise SessionExpiredError("Sessão VPN ausente. Conecte a conta novamente.")
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
        }
        return urllib.request.urlopen(
            urllib.request.Request(url, data, headers, method=method),
            timeout=timeout,
        )

    try:
        return request()
    except urllib.error.HTTPError as error:
        if error.code != 401:
            raise
        error.close()

    if session.get("agentToken"):
        raise SessionExpiredError("Credencial OBS revogada. Conecte a conta novamente.")

    if not all(session.get(key) for key in ("supabaseUrl", "supabaseKey", "refreshToken")):
        raise SessionExpiredError("Sessão VPN expirada. Desconecte e conecte a conta novamente.")

    with _session_refresh_lock():
        # The capture worker and phrase-management process can both receive a
        # 401. Read the session again after taking the lock so the second one
        # uses the refresh token saved by the first instead of rotating a stale
        # token a second time.
        latest = load_session()
        if latest:
            if latest["channelId"] != session["channelId"]:
                raise SessionExpiredError("A conta VPN foi alterada. Reconecte o plugin.")
            session.update(latest)

        try:
            return request()
        except urllib.error.HTTPError as error:
            if error.code != 401:
                raise
            error.close()

        refresh_token = session["refreshToken"]
        refresh = urllib.request.Request(
            f"{session['supabaseUrl'].rstrip('/')}/auth/v1/token?grant_type=refresh_token",
            data=json.dumps({"refresh_token": refresh_token}).encode(),
            headers={
                "apikey": session["supabaseKey"],
                "Content-Type": "application/json",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(refresh, timeout=15) as response:
                tokens = json.load(response)
        except urllib.error.HTTPError as error:
            payload = {}
            try:
                payload = json.load(error)
            except (OSError, ValueError):
                pass
            finally:
                error.close()
            if (payload.get("error_code") or payload.get("code")) == "refresh_token_already_used":
                # A worker from an older build may have rotated the token
                # without this lock. Recover only when it persisted the newer
                # token, otherwise ask the user to reconnect safely.
                latest = load_session()
                if latest and latest["channelId"] == session["channelId"] and latest["refreshToken"] != refresh_token:
                    session.update(latest)
                    try:
                        return request()
                    except urllib.error.HTTPError as retry_error:
                        if retry_error.code != 401:
                            raise
                        retry_error.close()
            if error.code in (400, 401):
                raise SessionExpiredError(
                    "Sessão VPN expirada. Desconecte e conecte a conta novamente."
                ) from error
            raise

        renewed = {
            "accessToken": tokens.get("access_token"),
            "refreshToken": tokens.get("refresh_token"),
        }
        if not all(isinstance(token, str) and token for token in renewed.values()):
            raise ValueError("Resposta inválida ao renovar a sessão VPN")
        session.update(renewed)
        on_refresh(session)
        try:
            return request()
        except urllib.error.HTTPError as error:
            if error.code == 401:
                error.close()
                raise SessionExpiredError(
                    "Sessão VPN expirada. Desconecte e conecte a conta novamente."
                ) from error
            raise
