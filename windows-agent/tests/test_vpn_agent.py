import unittest
import io
import json
import os
import sys
from contextlib import nullcontext, redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from types import SimpleNamespace
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from vpn_agent import find_phrases, mix_audio, normalize
from vpn_agent_ui import MONITOR_URL, PairingServer, wire_control_buttons
from vpn_agent_state import forget_session, load_session, open_vpn_request, save_session


class PhraseMatchingTests(unittest.TestCase):
    def test_whisper_pipe_preserves_words_and_timing_without_logging_transcript(self):
        from struct import pack
        import numpy as np
        from vpn_agent_whisper import serve_requests

        samples = np.array([0.25, -0.5], dtype="<f4")
        request = io.BytesIO(pack("<I", samples.nbytes) + samples.tobytes())
        response = io.BytesIO()

        def decode(audio):
            np.testing.assert_array_equal(audio, samples)
            return iter([
                SimpleNamespace(
                    text=" QAP central.", start=0.1, end=1.1,
                    words=[SimpleNamespace(word=" QAP", start=0.1, end=0.4)],
                )
            ])

        serve_requests(request, response, decode)
        lines = response.getvalue().splitlines()
        self.assertEqual(lines[0], b"READY")
        result = json.loads(lines[1])
        self.assertEqual(result[0]["words"], [{"word": " QAP", "start": 0.1, "end": 0.4}])

    def test_spelled_initialism_matches_with_word_timestamps(self):
        from vpn_agent import phrase_occurrences

        words = [
            SimpleNamespace(word=text, start=float(index), end=float(index + 1))
            for index, text in enumerate(("Q,", " A,", " P,", " Central.", " X,", " A,", " P,", " Central."))
        ]
        segment = SimpleNamespace(text="Q, A, P, Central. X, A, P, Central.", words=words)
        self.assertEqual(phrase_occurrences(segment, ["qap central"]), [("qap central", 0.0, 4.0)])

    def test_output_keeps_reading_when_microphone_is_waiting(self):
        import numpy as np
        from vpn_agent import capture_devices

        output_reread = Event()
        block_consumed = Event()

        class Device:
            def __init__(self, name, read):
                self.name, self.read = name, read

            def recorder(self, *, samplerate):
                return nullcontext(self)

            def record(self, *, numframes):
                return self.read(numframes)

        calls = 0
        mic_calls = 0

        def read_output(_frames):
            nonlocal calls
            calls += 1
            if calls > 1:
                output_reread.set()
                block_consumed.wait(1)
            return np.array([[0.25]], dtype=np.float32)

        def read_mic(_frames):
            nonlocal mic_calls
            mic_calls += 1
            if not output_reread.wait(1):
                raise AssertionError("A saída esperou o microfone antes de voltar a ler")
            if mic_calls > 1:
                block_consumed.wait(1)
            return np.array([[0.75]], dtype=np.float32)

        with capture_devices(Device("saída", read_output), Device("microfone", read_mic), 4, 1) as capture:
            try:
                audio, _timestamp = capture()
                self.assertEqual(audio.tolist(), [0.5])
            finally:
                block_consumed.set()

    def test_capture_continues_while_transcription_is_busy(self):
        from vpn_agent import process_audio

        processing = Event()
        next_read = Event()
        readings = iter([1, 2])

        def capture():
            block = next(readings)
            if block == 2:
                self.assertTrue(processing.wait(1))
                next_read.set()
            return block

        def transcribe(_block):
            processing.set()
            self.assertTrue(next_read.wait(1))

        with self.assertRaises(StopIteration):
            process_audio(nullcontext(capture), transcribe)

    def test_normalizes_case_and_punctuation(self):
        self.assertEqual(normalize("AÇÃO, AGORA!"), "ação agora")

    def test_matches_phrase_boundaries_case_insensitively(self):
        self.assertEqual(find_phrases("Ei, ação agora!", ["ação agora", "ação"]), ["ação agora", "ação"])

    def test_does_not_match_partial_words(self):
        self.assertEqual(find_phrases("reagindo", ["agir"]), [])

    def test_mixes_microphone_and_loopback_to_mono(self):
        output = [[0.2, 0.4], [0.4, 0.6]]
        microphone = [0.2, 0.4]
        self.assertEqual(mix_audio(output, microphone), [0.25, 0.45])


class AgentUiTests(unittest.TestCase):
    def test_repeats_in_one_whisper_segment_create_separate_local_detections(self):
        import numpy as np
        from vpn_agent import emit_segment

        output = io.StringIO()
        args = SimpleNamespace(channel_id="channel", local_only=True)
        segment = SimpleNamespace(
            text="misericórdia, misericórdia", start=0.2, end=3.0,
            words=[
                SimpleNamespace(word="misericórdia,", start=0.2, end=0.8),
                SimpleNamespace(word=" misericórdia", start=2.0, end=2.8),
            ],
        )
        with patch.dict(os.environ, {"VPN_AGENT_UI": "1"}), redirect_stdout(output):
            emit_segment(
                segment, args, ["misericórdia"], [], {},
                0, ("2026-01-01T00:00:08+00:00", 8), audio=np.zeros(128000, dtype=np.float32),
            )
        first, second, _ = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(first["capturedAt"], "2026-01-01T00:00:00.200000+00:00")
        self.assertEqual(second["capturedAt"], "2026-01-01T00:00:02+00:00")
        self.assertNotEqual(first["detectionId"], second["detectionId"])

    def test_history_evicts_oldest_audio_and_counts_wav_bytes(self):
        from vpn_agent_history import DetectionHistory

        history = DetectionHistory(max_entries=2, max_bytes=6)
        history.add("1", "2026-01-01T00:00:00+00:00", ["primeira"], b"abc", "Pendente")
        history.add("2", "2026-01-01T00:00:01+00:00", ["segunda"], b"defg", "Local")
        self.assertEqual(list(history.entries), ["2"])
        self.assertEqual(history.total_bytes, 4)
        history.set_clip_status("2", "Falhou")
        self.assertEqual(history.entries["2"].clip_status, "Falhou")

    def test_fragment_plays_on_the_selected_speaker(self):
        import numpy as np
        from vpn_agent_history import encode_fragment, play_fragment

        speaker = SimpleNamespace(channels=2, play=lambda samples, samplerate: played.append((samples, samplerate)))
        played = []
        play_fragment(speaker, encode_fragment(np.full(100, 0.25, dtype=np.float32), 0, 1))
        samples, rate = played[0]
        self.assertEqual(rate, 16000)
        self.assertEqual(samples.shape, (100, 2))
        np.testing.assert_array_equal(samples[:, 0], samples[:, 1])

    def test_local_only_keeps_replayable_audio_without_requesting_clip(self):
        import base64
        import wave
        import numpy as np
        from vpn_agent import emit_segment

        output = io.StringIO()
        args = SimpleNamespace(channel_id="channel", local_only=True)
        segment = SimpleNamespace(text="qap central", start=1.0, end=2.0)
        with (
            patch.dict(os.environ, {"VPN_AGENT_UI": "1"}),
            patch("vpn_agent.open_vpn_request") as request,
            redirect_stdout(output),
        ):
            emit_segment(
                segment, args, ["qap central"], [], {},
                0, ("2026-01-01T00:00:08+00:00", 8), audio=np.zeros(128000, dtype=np.float32),
            )
        request.assert_not_called()
        event = json.loads(output.getvalue().splitlines()[0])
        self.assertTrue(event["localOnly"])
        with wave.open(io.BytesIO(base64.b64decode(event["audio"])), "rb") as reader:
            self.assertEqual(reader.getnchannels(), 1)
            self.assertEqual(reader.getframerate(), 16000)
            self.assertEqual(reader.getnframes(), 48000)

    def test_local_match_is_reported_before_a_failed_clip_request(self):
        from vpn_agent import emit_segment

        output = io.StringIO()
        args = SimpleNamespace(channel_id="channel", local_only=False, segment_seconds=8, sentry_url="https://sentry.example")
        segment = SimpleNamespace(text="qap central", start=1.0, end=2.0)

        def fail_clip(*_args, **kwargs):
            event = json.loads(output.getvalue())
            self.assertEqual(event, {"type": "trigger_matched", "phrases": ["qap central"]})
            request = json.loads(kwargs["data"])
            self.assertEqual(request["segmentCapturedAt"], "2026-01-01T00:00:00+00:00")
            self.assertEqual(request["detections"][0]["segmentStartSeconds"], 1.0)
            raise OSError("clip indisponível")

        with (
            patch.dict(os.environ, {"VPN_AGENT_UI": "1"}),
            patch("vpn_agent.open_vpn_request", side_effect=fail_clip),
            redirect_stdout(output),
        ):
            emit_segment(
                segment, args, ["qap central"], [{"text": "qap central", "id": "phrase", "version": 1}],
                {}, 0, ("2026-01-01T00:00:00+00:00", 8),
            )
        self.assertEqual(json.loads(output.getvalue().splitlines()[-1])["clipError"], "clip indisponível")

    def test_unavailable_vod_keeps_its_status_in_the_detection_event(self):
        from vpn_agent import emit_segment

        args = SimpleNamespace(channel_id="channel", local_only=False, segment_seconds=8, sentry_url="https://sentry.example")
        segment = SimpleNamespace(text="qap central", start=1.0, end=2.0)
        unavailable = HTTPError(
            "https://sentry.example", 503, "Unavailable", {},
            io.BytesIO(b'{"code":"CLIP_VOD_RANGE_UNAVAILABLE"}'),
        )
        output = io.StringIO()
        with patch("vpn_agent.open_vpn_request", side_effect=unavailable), redirect_stdout(output):
            emit_segment(segment, args, ["qap central"], [], {}, 0, ("2026-01-01T00:00:00+00:00", 8))
        self.assertEqual(json.loads(output.getvalue().splitlines()[-1])["clipErrorCode"], "CLIP_VOD_RANGE_UNAVAILABLE")

    def test_connect_button_starts_browser_pairing(self):
        class Button:
            def __init__(self):
                self.options = {}

            def configure(self, **options):
                self.options.update(options)

        connect_button = Button()
        start_button = Button()
        stop_button = Button()
        connect = object()
        start = object()
        stop = object()

        wire_control_buttons(connect_button, start_button, stop_button, connect, start, stop)

        self.assertIs(connect_button.options["command"], connect)
        self.assertIs(start_button.options["command"], start)
        self.assertIs(stop_button.options["command"], stop)

    def test_pairing_preflight_uses_standard_cors_without_deprecated_pna_header(self):
        pairing = PairingServer()
        pairing.start()
        try:
            request = Request(
                f"http://127.0.0.1:{pairing.port}/pair",
                headers={"Origin": MONITOR_URL},
                method="OPTIONS",
            )
            with urlopen(request) as response:
                headers = response.headers
        finally:
            pairing.close()

        self.assertEqual(headers["Access-Control-Allow-Origin"], MONITOR_URL)
        self.assertNotIn("Access-Control-Allow-Private-Network", headers)


class SessionTests(unittest.TestCase):
    def test_renewal_saves_both_rotated_tokens_before_retry(self):
        session = {"accessToken": "old", "refreshToken": "old-refresh", "supabaseUrl": "https://auth.example",
                   "supabaseKey": "public"}
        renewed = []
        unauthorized = HTTPError("https://api.example", 401, "Expired", {}, None)
        tokens = io.BytesIO(b'{"access_token":"new","refresh_token":"new-refresh"}')
        success = io.BytesIO(b'{}')
        with patch("vpn_agent_state.urllib.request.urlopen", side_effect=[unauthorized, tokens, success]) as send:
            response = open_vpn_request("https://api.example", session, on_refresh=lambda value: renewed.append(value.copy()))
        self.assertIs(response, success)
        self.assertEqual(renewed[0]["refreshToken"], "new-refresh")
        self.assertEqual(send.call_args.args[0].get_header("Authorization"), "Bearer new")

    @unittest.skipUnless(sys.platform == "win32", "DPAPI disponível no Windows")
    def test_windows_session_roundtrip_and_removal(self):
        with TemporaryDirectory() as folder, patch("vpn_agent_state.agent_home", return_value=Path(folder)):
            session = {"accessToken": "synthetic-access-token", "refreshToken": "synthetic-refresh-token",
                       "channelId": "test", "sentryApiUrl": "https://api.example",
                       "supabaseUrl": "https://auth.example", "supabaseKey": "public"}
            save_session(session)
            self.assertNotIn(b"synthetic-refresh-token", (Path(folder) / "session.dpapi").read_bytes())
            self.assertEqual(load_session(), session)
            forget_session()
            self.assertIsNone(load_session())


if __name__ == "__main__":
    unittest.main()
