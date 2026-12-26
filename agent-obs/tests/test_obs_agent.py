import io
import json
import sys
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import unittest

from vpn_obs_detection import emit_segment, find_phrases, normalize, phrase_occurrences
from vpn_obs_pairing import MONITOR_URL, PairingServer
from vpn_obs_state import forget_session, load_session, open_vpn_request, save_session


class OverlayTests(unittest.TestCase):
    @patch("vpn_obs_agent.open_vpn_request")
    def test_uses_only_the_account_key_created_in_the_panel(self, request):
        from vpn_obs_agent import _load_overlay_presets

        session = {"sentryApiUrl": "https://example.test", "channelId": "selected"}
        key = "x" * 43
        request.return_value = io.BytesIO(json.dumps({
            "channelId": "selected", "key": key, "editorial": True
        }).encode())
        presets = _load_overlay_presets(session)
        self.assertEqual(len(presets), 1)
        self.assertEqual(presets[0]["url"], f"{MONITOR_URL}/overlays/fonte#{key}")
        request.return_value = io.BytesIO(b'{"key":null}')
        with redirect_stdout(io.StringIO()):
            self.assertEqual(_load_overlay_presets(session), [])
        self.assertEqual(request.call_count, 2)
        for call in request.call_args_list:
            self.assertEqual(call.args[0], "https://example.test/overlays/access")
            self.assertNotIn("method", call.kwargs)


    @patch("vpn_obs_agent.open_vpn_request")
    def test_scene_bridge_only_dispatches_local_ids_and_clears_on_exit(self, request):
        from vpn_obs_agent import scene_bridge

        report = {"instanceId": "desktop", "scenes": [{"id": "local"}], "activeId": None}
        lines = io.StringIO((json.dumps(report) + "\n") * 2)
        output = io.StringIO()
        request.side_effect = [io.BytesIO(json.dumps({"targetId": value}).encode()) for value in ("local", "other", None)]
        self.assertEqual(scene_bridge({"agentToken": "agent", "sentryApiUrl": "https://example.test"}, lines, output), 0)
        self.assertEqual([json.loads(row)["targetId"] for row in output.getvalue().splitlines()], ["local", None])
        self.assertEqual(json.loads(request.call_args.kwargs["data"])["scenes"], [])
        self.assertEqual(scene_bridge({"accessToken": "login"}, lines, output), 2)


class DetectionTests(unittest.TestCase):
    def test_normalizes_case_and_punctuation(self):
        self.assertEqual(normalize("AÇÃO, AGORA!"), "ação agora")

    def test_matches_phrase_boundaries_case_insensitively(self):
        self.assertEqual(find_phrases("Ei, ação agora!", ["ação agora", "ação"]), ["ação agora", "ação"])

    def test_does_not_match_partial_words(self):
        self.assertEqual(find_phrases("reagindo", ["agir"]), [])

    def test_spelled_initialism_matches_with_word_timestamps(self):
        words = [
            SimpleNamespace(word=text, start=float(index), end=float(index + 1))
            for index, text in enumerate(("Q,", " A,", " P,", " Central.", " X,", " A,", " P,", " Central."))
        ]
        segment = SimpleNamespace(text="Q, A, P, Central. X, A, P, Central.", words=words)
        self.assertEqual(phrase_occurrences(segment, ["qap central"]), ([("qap central", 0.0, 4.0)], 0, 1, 0))

    def test_trigger_is_emitted_before_sentry_request(self):
        output = io.StringIO()
        args = SimpleNamespace(channel_id="channel", sentry_url="https://sentry.example", segment_seconds=8)
        segment = SimpleNamespace(text="qap central", start=1.0, end=2.0)
        phrase = {"text": "qap central", "id": "phrase", "version": 2}

        def fail_clip(_url, *, data, **_kwargs):
            self.assertEqual(
                json.loads(output.getvalue().splitlines()[0])["type"],
                "trigger_matched",
            )
            body = json.loads(data)
            self.assertEqual(body["segmentCapturedAt"], "2026-01-01T00:00:00+00:00")
            self.assertEqual(body["detections"][0]["phraseId"], "phrase")
            self.assertEqual(body["detections"][0]["phraseVersion"], 2)
            self.assertEqual(body["detections"][0]["segmentStartSeconds"], 1.0)
            raise OSError("clip indisponível")

        with patch("vpn_obs_detection.open_vpn_request", side_effect=fail_clip), redirect_stdout(output):
            emit_segment(
                segment,
                args,
                ["qap central"],
                [phrase],
                {},
                0,
                ("2026-01-01T00:00:00+00:00", 8),
            )

        events = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual([event["type"] for event in events], ["trigger_matched", "clip_request_failed"])

    def test_unavailable_vod_code_is_returned_to_the_plugin(self):
        args = SimpleNamespace(channel_id="channel", sentry_url="https://sentry.example", segment_seconds=8)
        segment = SimpleNamespace(text="qap central", start=1.0, end=2.0)
        unavailable = HTTPError(
            "https://sentry.example",
            503,
            "Unavailable",
            {},
            io.BytesIO(b'{"code":"CLIP_VOD_RANGE_UNAVAILABLE"}'),
        )
        output = io.StringIO()
        with patch("vpn_obs_detection.open_vpn_request", side_effect=unavailable), redirect_stdout(output):
            emit_segment(
                segment,
                args,
                ["qap central"],
                [],
                {},
                0,
                ("2026-01-01T00:00:00+00:00", 8),
            )
        events = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(events[-1]["code"], "CLIP_VOD_RANGE_UNAVAILABLE")

    def test_whisper_pipe_preserves_words_and_timing(self):
        from struct import pack

        import numpy as np

        from vpn_obs_whisper import serve_requests

        samples = np.array([0.25, -0.5], dtype="<f4")
        request = io.BytesIO(pack("<I", samples.nbytes) + samples.tobytes())
        response = io.BytesIO()

        def decode(audio):
            np.testing.assert_array_equal(audio, samples)
            return iter(
                [
                    SimpleNamespace(
                        text=" QAP central.",
                        start=0.1,
                        end=1.1,
                        words=[SimpleNamespace(word=" QAP", start=0.1, end=0.4)],
                    )
                ]
            )

        serve_requests(request, response, decode)
        lines = response.getvalue().splitlines()
        self.assertEqual(lines[0], b"READY")
        result = json.loads(lines[1])
        self.assertEqual(result[0]["words"], [{"word": " QAP", "start": 0.1, "end": 0.4}])


class PairingTests(unittest.TestCase):
    def test_pairing_preflight_uses_standard_cors_without_private_network_header(self):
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
        session = {
            "accessToken": "old",
            "refreshToken": "old-refresh",
            "supabaseUrl": "https://auth.example",
            "supabaseKey": "public",
        }
        renewed = []
        unauthorized = HTTPError("https://api.example", 401, "Expired", {}, None)
        tokens = io.BytesIO(b'{"access_token":"new","refresh_token":"new-refresh"}')
        success = io.BytesIO(b"{}")
        retry = HTTPError("https://api.example", 401, "Expired", {}, None)
        with (
            TemporaryDirectory() as folder,
            patch("vpn_obs_state.agent_home", return_value=Path(folder)),
            patch("vpn_obs_state.urllib.request.urlopen", side_effect=[unauthorized, retry, tokens, success]) as send,
        ):
            response = open_vpn_request(
                "https://api.example",
                session,
                on_refresh=lambda value: renewed.append(value.copy()),
            )
        self.assertIs(response, success)
        self.assertEqual(renewed[0]["refreshToken"], "new-refresh")
        self.assertEqual(send.call_args.args[0].get_header("Authorization"), "Bearer new")

    @unittest.skipUnless(sys.platform == "win32", "DPAPI disponível no Windows")
    def test_windows_session_roundtrip_and_removal(self):
        with TemporaryDirectory() as folder, patch("vpn_obs_state.agent_home", return_value=Path(folder)):
            session = {
                "accessToken": "synthetic-access-token",
                "refreshToken": "synthetic-refresh-token",
                "channelId": "test",
                "sentryApiUrl": "https://api.example",
                "supabaseUrl": "https://auth.example",
                "supabaseKey": "public",
            }
            save_session(session)
            self.assertNotIn(b"synthetic-refresh-token", (Path(folder) / "session.dpapi").read_bytes())
            self.assertEqual(load_session(), session)
            forget_session()
            self.assertIsNone(load_session())


if __name__ == "__main__":
    unittest.main()
