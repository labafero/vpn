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
                    required = {
                        "state", "accessToken", "refreshToken", "channelId",
                        "sentryApiUrl", "supabaseUrl", "supabaseKey"
                    }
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
    import tkinter as tk
    from tkinter import messagebox, ttk

    import soundcard as sc

    root = tk.Tk()
    root.title("VPN · Transcrição local")
    root.geometry("640x700")
    root.minsize(540, 620)

    config = None
    session = None
    pairing_server = None
    process = None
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
    output_var = tk.StringVar(value=outputs[0] if outputs else "")
    no_separate_microphone = "(microfone já incluído na saída)"
    microphone_options = [no_separate_microphone, *microphones]
    mic_var = tk.StringVar(value=microphone_options[1] if len(microphone_options) > 1 else no_separate_microphone)
    ttk.Label(frame, text="Áudio do jogo (loopback da saída)").pack(anchor="w", pady=(8, 0))
    output_box = ttk.Combobox(frame, textvariable=output_var, values=outputs, state="readonly")
    output_box.pack(fill="x", pady=(4, 8))
    ttk.Label(frame, text="Microfone (entrada separada, opcional)").pack(anchor="w")
    mic_box = ttk.Combobox(frame, textvariable=mic_var, values=microphone_options, state="readonly")
    mic_box.pack(fill="x", pady=(4, 8))

    model_var = tk.StringVar(value="small")
    ttk.Label(frame, text="Modelo Whisper local").pack(anchor="w")
    model_box = ttk.Combobox(frame, textvariable=model_var, values=["base", "small", "medium"], state="readonly")
    model_box.pack(fill="x", pady=(4, 8))

    accepted = tk.BooleanVar(value=False)
    ttk.Checkbutton(
        frame,
        text="Autorizo capturar áudio localmente e criar clips quando houver gatilhos.",
        variable=accepted,
    ).pack(anchor="w", pady=(12, 8))
    ttk.Label(
        frame,
        text="A confirmação vale somente enquanto o agente estiver aberto. Áudio e transcrição não saem deste computador.",
        wraplength=580,
    ).pack(anchor="w")

    log = tk.Text(frame, height=7, state="disabled", wrap="word")
    log.pack(fill="both", expand=True, pady=(8, 4))
    ttk.Label(frame, textvariable=status, wraplength=580).pack(anchor="w", pady=(4, 8))

    controls = ttk.Frame(frame)
    controls.pack(fill="x")
    sign_in_button = ttk.Button(controls, text="Conectar com a conta VPN")
    sign_in_button.pack(side="left")
    start_button = ttk.Button(controls, text="Iniciar monitoramento", state="disabled")
    start_button.pack(side="left", padx=8)
    stop_button = ttk.Button(controls, text="Parar", state="disabled")
    stop_button.pack(side="left")

    def append_log(message: str):
        log.configure(state="normal")
        log.insert("end", message + "\n")
        log.see("end")
        log.configure(state="disabled")

    def bootstrap():
        nonlocal config
        try:
            config = request_json(f"{MONITOR_URL}/api/agent/config")
            if not config.get("sentryApiUrl"):
                raise ValueError("A configuração pública da VPN está incompleta.")
            status.set("Pronto. Conecte sua conta VPN para escolher o canal.")
        except Exception as error:
            status.set(f"Não foi possível conectar à VPN: {error}")

    def pair_with_vpn():
        nonlocal pairing_server
        if not config:
            messagebox.showerror("VPN indisponível", status.get())
            return
        sign_in_button.configure(state="disabled")
        if pairing_server:
            pairing_server.close()
        pairing_server = PairingServer()
        pairing_server.start()
        url = f"{MONITOR_URL}/agente/conectar?port={pairing_server.port}&state={pairing_server.state}"
        webbrowser.open(url)
        status.set("Confirme o canal na página VPN aberta no navegador…")
        wait_for_pairing(pairing_server)

    def wait_for_pairing(server):
        nonlocal session
        try:
            session = server.result.get_nowait()
        except queue.Empty:
            root.after(400, lambda: wait_for_pairing(server))
            return
        if not session:
            sign_in_button.configure(state="normal")
            return
        server.close()
        channel_label.set(session["channelId"])
        start_button.configure(state="normal")
        sign_in_button.configure(state="normal")
        status.set("Conta e canal conectados. Configure o áudio e confirme o consentimento local.")

    def start():
        nonlocal process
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
            consent = request_json(
                f"{session['sentryApiUrl'].rstrip('/')}/channels/{session['channelId']}/clip-consent",
                headers={"Authorization": f"Bearer {session['accessToken']}"},
            )
        except Exception as error:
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
        status.set("Captura ativa; Whisper está processando o áudio localmente.")

        def read_output():
            if process and process.stdout:
                for line in process.stdout:
                    root.after(0, lambda value=line.rstrip(): append_log(value))
            root.after(0, lambda: stop_button.configure(state="disabled"))
            root.after(0, lambda: start_button.configure(state="normal"))

        threading.Thread(target=read_output, daemon=True).start()

    def stop():
        if process and process.poll() is None:
            process.terminate()
        stop_button.configure(state="disabled")
        status.set("Monitoramento parado. A sessão VPN permanece ativa até fechar o agente.")

    wire_control_buttons(sign_in_button, start_button, stop_button, pair_with_vpn, start, stop)
    threading.Thread(target=bootstrap, daemon=True).start()
    root.mainloop()
    if process and process.poll() is None:
        process.terminate()
    return 0
