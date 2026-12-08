"""Local settings and Windows-user-protected VPN session."""

import base64
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
import urllib.error
import urllib.request


SESSION_FIELDS = {"accessToken", "refreshToken", "channelId", "sentryApiUrl", "supabaseUrl", "supabaseKey"}
SESSION_UPDATE_PREFIX = "VPN_SESSION_UPDATE "


def agent_home():
    return Path(os.environ["LOCALAPPDATA"]) / "vpn-agent"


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


def load_preferences():
    try:
        data = json.loads((agent_home() / "preferences.json").read_bytes())
        return data if isinstance(data, dict) else {}
    except (OSError, ValueError):
        return {}


def save_preferences(preferences):
    _write(agent_home() / "preferences.json", json.dumps(preferences).encode("utf-8"))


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
    try:
        encrypted = (agent_home() / "session.dpapi").read_bytes()
    except FileNotFoundError:
        return None
    session = json.loads(_dpapi(encrypted, protect=False))
    if not isinstance(session, dict) or not all(
        isinstance(session.get(field), str) and session[field] for field in SESSION_FIELDS
    ):
        raise ValueError("Sessão local inválida")
    return session


def save_session(session):
    payload = {field: session[field] for field in SESSION_FIELDS}
    _write(agent_home() / "session.dpapi", _dpapi(json.dumps(payload).encode(), protect=True))


def forget_session():
    (agent_home() / "session.dpapi").unlink(missing_ok=True)


def encode_session_update(session):
    tokens = {field: session[field] for field in ("accessToken", "refreshToken")}
    encrypted = _dpapi(json.dumps(tokens).encode(), protect=True)
    return SESSION_UPDATE_PREFIX + base64.b64encode(encrypted).decode("ascii")


def decode_session_update(line):
    encoded = line.removeprefix(SESSION_UPDATE_PREFIX)
    return json.loads(_dpapi(base64.b64decode(encoded, validate=True), protect=False))


def open_vpn_request(url, session, *, on_refresh, data=None, method="GET"):
    def request():
        headers = {"Content-Type": "application/json", "Authorization": f"Bearer {session['accessToken']}"}
        return urllib.request.urlopen(urllib.request.Request(url, data, headers, method=method), timeout=25)

    try:
        return request()
    except urllib.error.HTTPError as error:
        if error.code != 401 or not all(session.get(key) for key in ("supabaseUrl", "supabaseKey", "refreshToken")):
            raise
        error.close()

    refresh = urllib.request.Request(
        f"{session['supabaseUrl'].rstrip('/')}/auth/v1/token?grant_type=refresh_token",
        data=json.dumps({"refresh_token": session["refreshToken"]}).encode(),
        headers={"apikey": session["supabaseKey"], "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(refresh, timeout=15) as response:
        tokens = json.load(response)
    renewed = {"accessToken": tokens.get("access_token"), "refreshToken": tokens.get("refresh_token")}
    if not all(isinstance(token, str) and token for token in renewed.values()):
        raise ValueError("Resposta inválida ao renovar a sessão VPN")
    session.update(renewed)
    on_refresh(session)
    return request()
