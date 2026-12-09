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


def configure_style(root, ttk):
    background = "#05090c"
    panel = "#10171d"
    border = "#34404a"
    text = "#f4f7fa"
    muted = "#aab8c4"
    cyan = "#67e8f9"

    root.configure(background=background)
    root.option_add("*TCombobox*Listbox.background", panel)
    root.option_add("*TCombobox*Listbox.foreground", text)
    root.option_add("*TCombobox*Listbox.selectBackground", "#225568")
    root.option_add("*TCombobox*Listbox.selectForeground", "#ffffff")
    style = ttk.Style(root)
    style.theme_use("clam")
    style.configure(".", font=("Segoe UI", 10))
    style.configure("TFrame", background=background)
    style.configure("Panel.TFrame", background=panel, bordercolor=border, borderwidth=1, relief="solid")
    style.configure("TLabel", foreground=text, background=panel)
    style.configure("Title.TLabel", foreground=text, background=background, font=("Segoe UI", 23, "bold"))
    style.configure("Status.TLabel", foreground=muted, background=background)
    style.configure("Section.TLabel", foreground=cyan, font=("Segoe UI", 11, "bold"))
    style.configure("Muted.TLabel", foreground=muted)
    style.configure("Value.TLabel", foreground=text, font=("Segoe UI", 11, "bold"))
    style.configure("Reading.TLabel", foreground=cyan, font=("Consolas", 10))
    style.configure("Success.TLabel", foreground="#86efac")
    style.configure("Error.TLabel", foreground="#fca5a5")
    style.configure("Warning.Status.TLabel", foreground="#fcd34d")
    style.configure("TButton", background="#17232d", foreground=text, bordercolor=border, padding=(11, 6))
    style.map("TButton", background=[("active", "#263b49")],
              foreground=[("disabled", "#84929e")], bordercolor=[("focus", cyan)])
    style.configure("Primary.TButton", background=cyan, foreground=background, font=("Segoe UI", 10, "bold"))
    style.map("Primary.TButton", background=[("disabled", "#17232d"), ("active", "#a5f3fc")],
              foreground=[("disabled", "#84929e")])
    style.configure("TCheckbutton", background=panel, foreground=text, indicatorcolor=background,
                    bordercolor=border, focuscolor=cyan)
    style.map("TCheckbutton", background=[("active", panel)], foreground=[("disabled", "#84929e")],
              indicatorcolor=[("selected", "#27788a")])
    style.configure("TCombobox", fieldbackground=background, background=panel, foreground=text,
                    bordercolor=border, arrowcolor=text, padding=4)
    style.map("TCombobox", fieldbackground=[("readonly", background)], foreground=[("readonly", text)],
              bordercolor=[("focus", cyan)], selectbackground=[("readonly", background)],
              selectforeground=[("readonly", text)])
    style.configure("Signal.Horizontal.TProgressbar", background=cyan, troughcolor=background,
                    bordercolor=border, lightcolor=cyan, darkcolor=cyan, thickness=7)


def _launch_ui() -> int:
    import tkinter as tk
    from tkinter import messagebox, ttk

    import soundcard as sc

    root = tk.Tk()
    root.title("VPN · Transcrição local")
    root.geometry("700x805")
    root.minsize(580, 760)
    configure_style(root, ttk)

    config = None
    session = None
    pairing_server = None
    process = None
    stop_requested = None
    preferences = load_preferences()
    status = tk.StringVar(value="Carregando configuração pública da VPN…")

    frame = ttk.Frame(root, padding=(20, 16))
    frame.pack(fill="both", expand=True)
    ttk.Label(frame, text="Transcrição local", style="Title.TLabel").pack(anchor="w")
    ttk.Label(frame, textvariable=status, style="Status.TLabel", wraplength=510).pack(anchor="w", pady=(2, 12))

    signal = ttk.Frame(frame, style="Panel.TFrame", padding=(12, 10))
    signal.pack(fill="x", pady=(0, 8))
    ttk.Label(signal, text="Sinal de áudio", style="Section.TLabel").pack(anchor="w")
    bars = ttk.Frame(signal, style="Panel.TFrame")
    bars.pack(fill="x", pady=(6, 0))
    meters = {}
    for index, (source, label) in enumerate((("output", "Saída do jogo"), ("microphone", "Microfone"))):
        pane = ttk.Frame(bars, style="Panel.TFrame", padding=(6, 4))
        pane.grid(row=0, column=index, sticky="ew")
        bars.columnconfigure(index, weight=1, uniform="meters")
        ttk.Label(pane, text=label).pack(side="top", anchor="w")
        reading = tk.StringVar(value="Aguardando captura")
        ttk.Label(pane, textvariable=reading, style="Reading.TLabel").pack(anchor="w", pady=(1, 2))
        bar = ttk.Progressbar(pane, maximum=60, style="Signal.Horizontal.TProgressbar")
        bar.pack(fill="x")
        meters[source] = (bar, reading)

    detection = ttk.Frame(frame, style="Panel.TFrame", padding=(12, 10))
    detection.pack(fill="x", pady=(0, 8))
    active_phrases = tk.StringVar(value="Conecte a VPN para carregar as frases.")
    ttk.Label(detection, text="Frases-gatilho", style="Section.TLabel").pack(anchor="w")
    ttk.Label(detection, textvariable=active_phrases, wraplength=500).pack(anchor="w", pady=(2, 7))
    last_match = tk.StringVar(value="Nenhum gatilho reconhecido nesta sessão")
    ttk.Label(detection, textvariable=last_match, style="Value.TLabel", wraplength=500).pack(anchor="w")
    clip_status = tk.StringVar(value="Clip · Aguardando gatilho")
    clip_label = ttk.Label(detection, textvariable=clip_status, style="Muted.TLabel", wraplength=500)
    clip_label.pack(anchor="w", pady=(2, 0))

    settings = ttk.Frame(frame, style="Panel.TFrame", padding=(12, 10))
    settings.pack(fill="x", pady=(0, 8))
    ttk.Label(settings, text="Configuração de captura", style="Section.TLabel").pack(anchor="w", pady=(0, 5))

    outputs = [device.name for device in sc.all_microphones(include_loopback=True) if device.isloopback]
    microphones = [device.name for device in sc.all_microphones(include_loopback=False)]
    saved_output = preferences.get("output")
    output_var = tk.StringVar(value=saved_output if saved_output in outputs else "")
    no_separate_microphone = "(microfone já incluído na saída)"
    microphone_options = [no_separate_microphone, *microphones]
    saved_microphone = preferences.get("microphone")
    mic_var = tk.StringVar(value=saved_microphone if saved_microphone in microphone_options else no_separate_microphone)
    ttk.Label(settings, text="Saída do jogo").pack(anchor="w")
    output_box = ttk.Combobox(settings, textvariable=output_var, values=outputs, state="readonly")
    output_box.pack(fill="x", pady=(2, 5))
    ttk.Label(settings, text="Microfone separado").pack(anchor="w")
    mic_box = ttk.Combobox(settings, textvariable=mic_var, values=microphone_options, state="readonly")
    mic_box.pack(fill="x", pady=(2, 5))

    models = ("base", "small", "medium")
    saved_model = preferences.get("model")
    model_var = tk.StringVar(value=saved_model if saved_model in models else "small")
    ttk.Label(settings, text="Modelo Whisper").pack(anchor="w")
    model_box = ttk.Combobox(settings, textvariable=model_var, values=models, state="readonly", width=12)
    model_box.pack(anchor="w", pady=(2, 4))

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
        settings,
        text="Autorizo capturar áudio localmente e criar clips quando houver gatilhos.",
        variable=accepted,
        command=consent_changed,
    ).pack(anchor="w", pady=(4, 0))
    ttk.Checkbutton(
        settings, text="Lembrar autorização neste Windows",
        variable=remember_consent, command=consent_changed,
    ).pack(anchor="w")
    connection = ttk.Frame(frame, style="Panel.TFrame", padding=(12, 8))
    connection.pack(fill="x", pady=(0, 8))
    channel_label = tk.StringVar(value="VPN desconectada")
    ttk.Label(connection, textvariable=channel_label, style="Reading.TLabel").pack(anchor="w", pady=(0, 3))
    connection_actions = ttk.Frame(connection, style="Panel.TFrame")
    connection_actions.pack(fill="x")
    sign_in_button = ttk.Button(connection_actions, text="Conectar VPN", state="disabled")
    sign_in_button.pack(side="left")
    disconnect_button = ttk.Button(connection_actions, text="Desconectar", state="disabled")
    disconnect_button.pack(side="left", padx=6)
    remember_button = ttk.Checkbutton(connection_actions, text="Lembrar conexão VPN", variable=remember_vpn)
    remember_button.pack(side="right")

    controls = ttk.Frame(frame, padding=(0, 1))
    controls.pack(fill="x")
    start_button = ttk.Button(controls, text="Iniciar monitoramento", style="Primary.TButton", state="disabled")
    start_button.pack(side="left")
    stop_button = ttk.Button(controls, text="Parar", state="disabled")
    stop_button.pack(side="left", padx=6)
    warnings_label = tk.StringVar(value="Avisos de áudio · 0")
    warning_count = 0

    details = tk.Toplevel(root, background="#05090c")
    details.title("VPN · Detalhes técnicos")
    details.geometry("660x360")
    details.protocol("WM_DELETE_WINDOW", details.withdraw)
    details.withdraw()
    log = tk.Text(details, state="disabled", wrap="word", bg="#10171d", fg="#e3ebf3",
                  padx=10, pady=10, font=("Consolas", 10), relief="flat")
    scrollbar = ttk.Scrollbar(details, command=log.yview)
    log.configure(yscrollcommand=scrollbar.set)
    scrollbar.pack(side="right", fill="y")
    log.pack(side="left", fill="both", expand=True)
    ttk.Button(controls, text="Detalhes técnicos", command=details.deiconify).pack(side="right")
    warning_status = ttk.Label(controls, textvariable=warnings_label, style="Status.TLabel")
    warning_status.pack(side="right", padx=8)

    def append_log(message: str):
        log.configure(state="normal")
        log.insert("end", message + "\n")
        log.see("end")
        log.configure(state="disabled")

    def show_clip(message, style="Muted.TLabel"):
        clip_status.set(message)
        clip_label.configure(style=style)

    def show_level(source, level, empty="Aguardando captura"):
        bar, reading = meters[source]
        bar.configure(value=max(0, min(60, level + 60)) if level is not None else 0)
        reading.set(empty if level is None else ("Sem sinal" if level <= -60 else f"{level} dBFS"))

    def on_worker_line(child, line):
        nonlocal warning_count
        if process is not child:
            return
        event = None
        if line.startswith("{"):
            try:
                event = json.loads(line)
            except ValueError:
                pass
        if isinstance(event, dict):
            kind = event.get("type")
            if kind == "audio_levels":
                show_level("output", event["output"])
                show_level("microphone", event["microphone"], "Sem microfone separado")
                return
            if kind == "active_phrases":
                active_phrases.set(" · ".join(event["phrases"]))
                return
            if kind == "trigger_matched":
                last_match.set("Gatilho reconhecido · " + ", ".join(event["phrases"]))
                show_clip("Clip · Solicitação em andamento")
                return
            if kind == "trigger":
                if "clipError" in event:
                    show_clip("Clip · Falha na criação", "Error.TLabel")
                elif event.get("clip"):
                    show_clip("Clip · Criado", "Success.TLabel")
                else:
                    show_clip("Clip · Sem confirmação")
        if "data discontinuity in recording" in line or "Um bloco antigo" in line:
            warning_count += 1
            warnings_label.set(f"Avisos de áudio · {warning_count}")
            warning_status.configure(style="Warning.Status.TLabel")
        if line.startswith("Capturando "):
            status.set("Captura ativa · Whisper local")
        append_log(line)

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
        active_phrases.set("Carregando frases…")
        last_match.set("Nenhum gatilho reconhecido nesta sessão")
        show_clip("Clip · Aguardando gatilho")
        channel_label.set(f"Canal Twitch · {current['channelId']}")
        start_button.configure(state="normal")
        disconnect_button.configure(state="normal")
        status.set("VPN conectada · Captura parada")

        def load_channel_phrases():
            try:
                rows = request_json(
                    f"{current['sentryApiUrl'].rstrip('/')}/channels/{current['channelId']}/trigger-phrases",
                    headers={"Authorization": f"Bearer {current['accessToken']}"},
                )
                phrases = " · ".join(row["text"] for row in rows if row["enabled"] is True)
                label = phrases or "Nenhuma frase ativa no Monitor"
            except (OSError, TypeError, ValueError, KeyError):
                label = "As frases serão consultadas ao iniciar a captura"

            def show_phrases():
                if session is current and (not process or process.poll() is not None):
                    active_phrases.set(label)

            root.after(0, show_phrases)

        threading.Thread(target=load_channel_phrases, daemon=True).start()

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
        active_phrases.set("Conecte a VPN para carregar as frases.")
        last_match.set("Nenhum gatilho reconhecido nesta sessão")
        show_clip("Clip · Aguardando gatilho")
        if pairing_server:
            pairing_server.close()
            pairing_server = None
        sign_in_button.configure(state="normal")
        remember_vpn.set(False)
        channel_label.set("VPN desconectada")
        start_button.configure(state="disabled")
        disconnect_button.configure(state="disabled")
        status.set("Conta VPN desconectada neste agente.")

    def start():
        nonlocal process, session, warning_count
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
            "VPN_AGENT_UI": "1",
            "PYTHONIOENCODING": "utf-8",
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
        try:
            process = subprocess.Popen(
                command, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, encoding="utf-8", errors="replace"
            )
        except OSError as error:
            messagebox.showerror("Não foi possível iniciar a captura", str(error))
            return
        warning_count = 0
        warnings_label.set("Avisos de áudio · 0")
        warning_status.configure(style="Status.TLabel")
        last_match.set("Nenhum gatilho reconhecido nesta sessão")
        show_clip("Clip · Aguardando gatilho")
        show_level("output", None)
        show_level("microphone", None, "Sem microfone separado" if mic_var.get() == no_separate_microphone else "Aguardando captura")
        for box in (output_box, mic_box, model_box):
            box.configure(state="disabled")
        start_button.configure(state="disabled")
        stop_button.configure(state="normal")
        sign_in_button.configure(state="disabled")
        remember_button.configure(state="disabled")
        status.set("Preparando a captura e o Whisper…")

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
                    root.after(0, lambda value=line.rstrip(): on_worker_line(child, value))
            code = child.wait()
            root.after(0, lambda: capture_finished(child, session_update, code))

        threading.Thread(target=read_output, args=(process,), daemon=True).start()

    def capture_finished(child, session_update, code):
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
        show_level("output", None, "Captura parada")
        show_level("microphone", None, "Captura parada")
        for box in (output_box, mic_box, model_box):
            box.configure(state="readonly")
        if session:
            start_button.configure(state="normal")
            status.set(
                "Captura encerrada com erro · Veja os detalhes técnicos"
                if code and child is not stop_requested else "Captura parada"
            )

    def stop():
        nonlocal stop_requested
        if process and process.poll() is None:
            stop_requested = process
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
