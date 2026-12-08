"""Small local desktop setup screen for the VPN Windows agent."""

from __future__ import annotations

import json
import os
import queue
import subprocess
import sys
import threading
import secrets
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import urllib.error
import urllib.request
from vpn_agent_state import (
    SESSION_FIELDS, SESSION_UPDATE_PREFIX, agent_home, decode_session_update,
    forget_session, load_preferences, load_session, open_vpn_request, save_preferences, save_session,
)

MONITOR_URL = "https://vpn-monitor.labafero.com"


def wire_control_buttons(connect_button, start_button, stop_button, connect, start, stop):
    connect_button.configure(command=connect)
    start_button.configure(command=start)
    stop_button.configure(command=stop)


class PairingServer:
    def __init__(self):
        self.state = secrets.token_urlsafe(32)
        self.result = queue.Queue(maxsize=1)
        expected_origin = MONITOR_URL
        result_queue = self.result
        pairing_state = self.state

        class Handler(BaseHTTPRequestHandler):
            def _cors(self):
                self.send_header("Access-Control-Allow-Origin", expected_origin)
                self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type")
                self.send_header("Vary", "Origin")

            def do_OPTIONS(self):
                if self.headers.get("Origin") != expected_origin:
                    self.send_error(403)
                    return
                self.send_response(204)
                self._cors()
                self.end_headers()

            def do_POST(self):
                if self.path != "/pair" or self.headers.get("Origin") != expected_origin:
                    self.send_error(403)
                    return
                try:
                    length = int(self.headers.get("Content-Length", "0"))
                    if not 1 <= length <= 12000:
                        raise ValueError("invalid body length")
                    body = json.loads(self.rfile.read(length))
                    required = SESSION_FIELDS | {"state"}
                    if set(body) != required or body["state"] != pairing_state:
                        raise ValueError("invalid pairing state")
                    if not all(isinstance(body[key], str) and body[key] for key in required - {"state"}):
                        raise ValueError("invalid pairing fields")
                    result_queue.put_nowait(body)
                except (ValueError, json.JSONDecodeError, queue.Full):
                    self.send_error(400)
                    return
                self.send_response(200)
                self._cors()
                self.send_header("Content-Length", "0")
                self.end_headers()

            def log_message(self, _format, *_args):
                return

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)

    @property
    def port(self):
        return self.server.server_address[1]

    def start(self):
        self.thread.start()

    def close(self):
        self.server.shutdown()
        self.server.server_close()


def request_json(url: str, *, method: str = "GET", body=None, headers=None):
    data = json.dumps(body).encode() if body is not None else None
    request = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/json", **(headers or {})},
        method=method,
    )
    with urllib.request.urlopen(request, timeout=20) as response:
        payload = response.read()
        return json.loads(payload) if payload else None


def launch_ui() -> int:
    import msvcrt

    home = agent_home()
    home.mkdir(parents=True, exist_ok=True)
    with (home / "agent.lock").open("a+b") as lock:
        try:
            msvcrt.locking(lock.fileno(), msvcrt.LK_NBLCK, 1)
        except OSError:
            print("O agente VPN já está aberto.", file=sys.stderr)
            return 1
        return _launch_ui()


def _launch_ui() -> int:
    import tkinter as tk
    from tkinter import messagebox, ttk

    import soundcard as sc

    root = tk.Tk()
    root.title("VPN · Transcrição local")
    root.geometry("660x790")
    root.minsize(540, 730)

    config = None
    session = None
    pairing_server = None
    process = None
    preferences = load_preferences()
    status = tk.StringVar(value="Carregando configuração pública da VPN…")

    frame = ttk.Frame(root, padding=24)
    frame.pack(fill="both", expand=True)
    ttk.Label(frame, text="Transcrição local", font=("Segoe UI", 20, "bold")).pack(anchor="w")
    ttk.Label(
        frame,
        text="O áudio e a transcrição ficam neste computador. A VPN recebe somente os gatilhos e clips Twitch.",
        wraplength=580,
    ).pack(anchor="w", pady=(4, 18))

    channel_label = tk.StringVar(value="Nenhum canal conectado")
    ttk.Label(frame, text="Canal Twitch").pack(anchor="w", pady=(12, 0))
    ttk.Label(frame, textvariable=channel_label).pack(anchor="w", pady=(4, 8))

    outputs = [device.name for device in sc.all_microphones(include_loopback=True) if device.isloopback]
    microphones = [device.name for device in sc.all_microphones(include_loopback=False)]
    saved_output = preferences.get("output")
    output_var = tk.StringVar(value=saved_output if saved_output in outputs else "")
    no_separate_microphone = "(microfone já incluído na saída)"
    microphone_options = [no_separate_microphone, *microphones]
    saved_microphone = preferences.get("microphone")
    mic_var = tk.StringVar(value=saved_microphone if saved_microphone in microphone_options else no_separate_microphone)
    ttk.Label(frame, text="Áudio do jogo (loopback da saída)").pack(anchor="w", pady=(8, 0))
    output_box = ttk.Combobox(frame, textvariable=output_var, values=outputs, state="readonly")
    output_box.pack(fill="x", pady=(4, 8))
    ttk.Label(frame, text="Microfone (entrada separada, opcional)").pack(anchor="w")
    mic_box = ttk.Combobox(frame, textvariable=mic_var, values=microphone_options, state="readonly")
    mic_box.pack(fill="x", pady=(4, 8))

    models = ("base", "small", "medium")
    saved_model = preferences.get("model")
    model_var = tk.StringVar(value=saved_model if saved_model in models else "small")
    ttk.Label(frame, text="Modelo Whisper local").pack(anchor="w")
    model_box = ttk.Combobox(frame, textvariable=model_var, values=models, state="readonly")
    model_box.pack(fill="x", pady=(4, 8))

    remember_consent = tk.BooleanVar(value=preferences.get("rememberConsent") is True)
    accepted = tk.BooleanVar(value=remember_consent.get())
    remember_vpn = tk.BooleanVar(value=False)

    def persist_preferences(*_):
        try:
            save_preferences({
                "output": output_var.get(),
                "microphone": mic_var.get(),
                "model": model_var.get(),
                "rememberConsent": accepted.get() and remember_consent.get(),
            })
        except OSError as error:
            status.set(f"Não foi possível salvar as preferências: {error}")

    def consent_changed():
        if not accepted.get():
            remember_consent.set(False)
            if process and process.poll() is None:
                stop()
        persist_preferences()

    for variable in (output_var, mic_var, model_var):
        variable.trace_add("write", persist_preferences)

    ttk.Checkbutton(
        frame,
        text="Autorizo capturar áudio localmente e criar clips quando houver gatilhos.",
        variable=accepted,
        command=consent_changed,
    ).pack(anchor="w", pady=(12, 8))
    ttk.Checkbutton(
        frame, text="Lembrar esta autorização neste Windows",
        variable=remember_consent, command=consent_changed,
    ).pack(anchor="w")
    ttk.Label(
        frame,
        text="A captura começa ao clicar em Iniciar monitoramento. Desmarque a autorização para revogá-la.",
        wraplength=580,
    ).pack(anchor="w")

    log = tk.Text(frame, height=7, state="disabled", wrap="word")
    log.pack(fill="both", expand=True, pady=(8, 4))
    ttk.Label(frame, textvariable=status, wraplength=580).pack(anchor="w", pady=(4, 8))

    controls = ttk.Frame(frame)
    controls.pack(fill="x")
    sign_in_button = ttk.Button(controls, text="Conectar com a conta VPN", state="disabled")
    sign_in_button.pack(side="left")
    start_button = ttk.Button(controls, text="Iniciar monitoramento", state="disabled")
    start_button.pack(side="left", padx=8)
    stop_button = ttk.Button(controls, text="Parar", state="disabled")
    stop_button.pack(side="left")
    connection = ttk.Frame(frame)
    connection.pack(fill="x", pady=(8, 0))
    remember_button = ttk.Checkbutton(connection, text="Lembrar conexão VPN neste Windows", variable=remember_vpn)
    remember_button.pack(side="left")
    disconnect_button = ttk.Button(connection, text="Desconectar VPN", state="disabled")
    disconnect_button.pack(side="right")

    def append_log(message: str):
        log.configure(state="normal")
        log.insert("end", message + "\n")
        log.see("end")
        log.configure(state="disabled")

    def remember_connection():
        try:
            if remember_vpn.get() and session:
                save_session(session)
            elif not remember_vpn.get():
                forget_session()
        except OSError as error:
            messagebox.showerror("Não foi possível atualizar a sessão salva", str(error))
            remember_vpn.set(not remember_vpn.get())

    def clip_consent(current, on_refresh):
        with open_vpn_request(
            f"{current['sentryApiUrl'].rstrip('/')}/channels/{current['channelId']}/clip-consent",
            current,
            on_refresh=on_refresh,
        ) as response:
            return json.load(response)

    def connected(current):
        nonlocal session
        session = current
        channel_label.set(current["channelId"])
        start_button.configure(state="normal")
        disconnect_button.configure(state="normal")
        status.set("Conta e canal conectados. A captura está parada.")

    def matches_config(current, public_config):
        return all(current[key] == public_config[key] for key in ("sentryApiUrl", "supabaseUrl", "supabaseKey"))

    def finish_bootstrap(public_config, restored, message):
        nonlocal config
        config = public_config
        sign_in_button.configure(state="normal")
        remember_button.configure(state="normal")
        if restored:
            remember_vpn.set(True)
            connected(restored)
        else:
            status.set(message)

    def bootstrap():
        public_config = None
        restored = None
        message = "Pronto. Conecte sua conta VPN para escolher o canal."
        try:
            public_config = request_json(f"{MONITOR_URL}/api/agent/config")
            if not all(public_config.get(key) for key in ("sentryApiUrl", "supabaseUrl", "supabaseKey")):
                public_config = None
                raise ValueError("A configuração pública da VPN está incompleta.")
            saved = load_session()
            if saved and matches_config(saved, public_config):
                clip_consent(saved, save_session)
                restored = saved
            elif saved:
                message = "A configuração VPN mudou. Conecte a conta novamente."
        except urllib.error.HTTPError as error:
            if public_config and error.code in (400, 401, 403, 404):
                message = "Não foi possível restaurar a sessão. Conecte a conta novamente."
            else:
                message = f"Não foi possível conectar à VPN: {error}"
        except (OSError, ValueError) as error:
            message = f"Não foi possível restaurar a conexão VPN: {error}"
        root.after(0, lambda: finish_bootstrap(public_config, restored, message))

    def pair_with_vpn():
        nonlocal pairing_server
        if not config:
            sign_in_button.configure(state="disabled")
            remember_button.configure(state="disabled")
            threading.Thread(target=bootstrap, daemon=True).start()
            return
        sign_in_button.configure(state="disabled")
        start_button.configure(state="disabled")
        if pairing_server:
            pairing_server.close()
        pairing_server = PairingServer()
        pairing_server.start()
        url = f"{MONITOR_URL}/agente/conectar?port={pairing_server.port}&state={pairing_server.state}"
        webbrowser.open(url)
        status.set("Confirme o canal na página VPN aberta no navegador…")
        wait_for_pairing(pairing_server)

    def wait_for_pairing(server):
        nonlocal pairing_server
        if pairing_server is not server:
            return
        try:
            paired = server.result.get_nowait()
        except queue.Empty:
            root.after(400, lambda: wait_for_pairing(server))
            return
        server.close()
        pairing_server = None
        sign_in_button.configure(state="normal")
        if not matches_config(paired, config):
            status.set("A configuração do pareamento mudou. Reabra o agente e tente novamente.")
            if session:
                start_button.configure(state="normal")
            return
        connected(paired)
        remember_connection()

    def disconnect():
        nonlocal session, pairing_server
        if process and process.poll() is None:
            stop()
        try:
            forget_session()
        except OSError as error:
            messagebox.showerror("Não foi possível remover a sessão salva", str(error))
            return
        session = None
        if pairing_server:
            pairing_server.close()
            pairing_server = None
        sign_in_button.configure(state="normal")
        remember_vpn.set(False)
        channel_label.set("Nenhum canal conectado")
        start_button.configure(state="disabled")
        disconnect_button.configure(state="disabled")
        status.set("Conta VPN desconectada neste agente.")

    def start():
        nonlocal process, session
        if not session:
            messagebox.showerror("Canal necessário", "Conecte sua conta VPN e escolha o canal no navegador.")
            return
        if not output_var.get():
            messagebox.showerror("Áudio necessário", "Selecione a saída de áudio do jogo.")
            return
        if not accepted.get():
            messagebox.showerror("Consentimento necessário", "Marque o consentimento local antes de iniciar.")
            return
        try:
            if remember_vpn.get():
                session = load_session() or session
            consent = clip_consent(session, save_session if remember_vpn.get() else lambda _session: None)
        except (OSError, ValueError) as error:
            messagebox.showerror("Não foi possível validar o consentimento", str(error))
            return
        if not consent.get("manualEnabled") or not consent.get("canDownload"):
            messagebox.showerror(
                "Consentimento ou Twitch pendente",
                "Ative o consentimento para clips e confirme a conexão/permissão de clips da Twitch no Monitor.",
            )
            return
        env = os.environ.copy()
        env.update({
            "VPN_ACCESS_TOKEN": session["accessToken"],
            "VPN_REFRESH_TOKEN": session["refreshToken"],
            "VPN_SUPABASE_URL": session["supabaseUrl"],
            "VPN_SUPABASE_KEY": session["supabaseKey"],
            "VPN_REMEMBER_SESSION": "1" if remember_vpn.get() else "0",
        })
        sentry_base = session["sentryApiUrl"].removesuffix("/api/v1")
        command = [
            sys.executable, "-m", "vpn_agent",
            "--device", output_var.get(),
            "--model", model_var.get(),
            "--channel-id", session["channelId"],
            "--sentry-url", sentry_base,
            "--consent-accepted",
        ]
        if mic_var.get() != no_separate_microphone:
            command.extend(["--microphone-device", mic_var.get()])
        process = subprocess.Popen(command, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
        start_button.configure(state="disabled")
        stop_button.configure(state="normal")
        sign_in_button.configure(state="disabled")
        remember_button.configure(state="disabled")
        status.set("Captura ativa; Whisper está processando o áudio localmente.")

        def read_output(child):
            session_update = None
            if child.stdout:
                for line in child.stdout:
                    if line.startswith(SESSION_UPDATE_PREFIX):
                        try:
                            session_update = decode_session_update(line.rstrip())
                        except (OSError, ValueError):
                            root.after(0, lambda: append_log("Não foi possível atualizar a sessão VPN em memória."))
                        continue
                    root.after(0, lambda value=line.rstrip(): append_log(value))
            child.wait()
            root.after(0, lambda: capture_finished(child, session_update))

        threading.Thread(target=read_output, args=(process,), daemon=True).start()

    def capture_finished(child, session_update):
        nonlocal session
        if process is not child:
            return
        if session and remember_vpn.get():
            try:
                session = load_session() or session
            except (OSError, ValueError) as error:
                append_log(f"Não foi possível reler a sessão salva: {error}")
        elif session and session_update:
            session.update(session_update)
        stop_button.configure(state="disabled")
        sign_in_button.configure(state="normal")
        remember_button.configure(state="normal")
        if session:
            start_button.configure(state="normal")
            status.set("Captura parada.")

    def stop():
        if process and process.poll() is None:
            process.terminate()
            process.wait()
        stop_button.configure(state="disabled")
        status.set("Monitoramento parado.")

    wire_control_buttons(sign_in_button, start_button, stop_button, pair_with_vpn, start, stop)
    remember_button.configure(command=remember_connection, state="disabled")
    disconnect_button.configure(command=disconnect)
    threading.Thread(target=bootstrap, daemon=True).start()
    root.mainloop()
    if pairing_server:
        pairing_server.close()
    if process and process.poll() is None:
        process.terminate()
        process.wait()
    return 0
