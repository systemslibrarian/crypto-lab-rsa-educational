import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from labkit.game import GameError, RsaGame, fixture_encrypt
from solutions.reencrypt import adversary


class KitTests(unittest.TestCase):
    def test_shared_browser_python_fixtures(self):
        cases = json.loads((ROOT / "fixtures" / "vectors.json").read_text(encoding="utf-8"))
        for case in cases:
            self.assertEqual(fixture_encrypt(case), case["ciphertexts"])
            key = (int(case["publicKey"]["n"], 16), int(case["publicKey"]["e"], 16))
            game = RsaGame("textbook", bit=0, textbook_public_key=key)
            self.assertEqual(game.public_key(None), case["publicKey"])

    def test_contract_and_sticky_failures(self):
        game = RsaGame("textbook", bit=0)
        with self.assertRaisesRegex(GameError, r"public_key\(None\)"):
            game.public_key(0)
        with self.assertRaisesRegex(GameError, r"public_key\(None\)"):
            game.encrypt(b"A")
        for answer in (True, False, -1, 2, "0", None):
            invalid = RsaGame("textbook", bit=0)
            with self.assertRaisesRegex(GameError, "Return exactly 0"):
                invalid.finish(answer)

    def test_textbook_solution_is_exact_in_both_worlds(self):
        for bit in (0, 1):
            for _ in range(25):
                game = RsaGame("textbook", bit=bit)
                self.assertTrue(game.finish(adversary(game)))

    def test_oaep_solution_is_a_named_equality_control_when_available(self):
        try:
            import cryptography  # noqa: F401
        except ImportError:
            self.skipTest("install requirements.txt to run the RSA-OAEP kit check")
        guesses = []
        for bit in (0, 1):
            game = RsaGame("oaep", bit=bit)
            guess = adversary(game)
            guesses.append(guess)
            self.assertEqual(game.finish(guess), bit == 1)
        self.assertEqual(guesses, [1, 1])


if __name__ == "__main__":
    unittest.main()
