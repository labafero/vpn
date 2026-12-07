import unittest

from vpn_agent import find_phrases, normalize


class PhraseMatchingTests(unittest.TestCase):
    def test_normalizes_case_and_punctuation(self):
        self.assertEqual(normalize("AÇÃO, AGORA!"), "ação agora")

    def test_matches_phrase_boundaries_case_insensitively(self):
        self.assertEqual(find_phrases("Ei, ação agora!", ["ação agora", "ação"]), ["ação agora", "ação"])

    def test_does_not_match_partial_words(self):
        self.assertEqual(find_phrases("reagindo", ["agir"]), [])


if __name__ == "__main__":
    unittest.main()
