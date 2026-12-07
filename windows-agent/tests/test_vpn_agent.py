import unittest
from urllib.request import Request, urlopen

from vpn_agent import find_phrases, mix_audio, normalize
from vpn_agent_ui import MONITOR_URL, PairingServer, wire_control_buttons


class PhraseMatchingTests(unittest.TestCase):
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


if __name__ == "__main__":
    unittest.main()
