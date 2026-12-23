import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import run_game  # noqa: E402
from labkit import game as game_module  # noqa: E402
from labkit.game import ENCRYPT_LIMIT, GameError, RsaGame, fixture_encrypt  # noqa: E402
from oracle import create_game  # noqa: E402

REFUSALS = json.loads((ROOT / "fixtures" / "refusals.json").read_text(encoding="utf-8"))["cases"]


def program(source):
    """Compile a program from text, as run_game.py compiles a file."""
    namespace = {}
    exec(compile(source, "<test program>", "exec"), namespace)
    return namespace["adversary"]


def from_file(relative):
    path = ROOT / relative
    return run_game.load_program(path)()


def has_cryptography():
    """True when the cryptography package is installed and its compiled part loads."""
    try:
        from cryptography.hazmat.primitives import hashes

        hashes.Hash(hashes.SHA256()).finalize()
    except (KeyboardInterrupt, SystemExit):
        raise
    except BaseException:  # a broken install can raise a non-Exception panic
        return False
    return True


SOLUTION = from_file("solutions/reencrypt.py")
STARTER = from_file("starters/adversary.py")


class Fixtures(unittest.TestCase):
    def test_shared_browser_python_fixtures(self):
        cases = json.loads((ROOT / "fixtures" / "vectors.json").read_text(encoding="utf-8"))
        for case in cases:
            self.assertEqual(fixture_encrypt(case), case["ciphertexts"])
            key = (int(case["publicKey"]["n"], 16), int(case["publicKey"]["e"], 16))
            game = RsaGame("textbook", bit=0, textbook_public_key=key)
            self.assertEqual(game.public_key(None), case["publicKey"])
            oracle, _, _ = run_game.open_oracle(game)
            self.assertEqual([oracle.encrypt(m.encode("ascii")) for m in case["messages"]], case["ciphertexts"])


class Programs(unittest.TestCase):
    def test_solution_wins_every_textbook_game_in_both_worlds(self):
        for bit in (0, 1):
            for _ in range(25):
                self.assertTrue(run_game.play(SOLUTION, game=RsaGame("textbook", bit=bit)))

    def test_starter_runs_and_always_answers_m0(self):
        with mock.patch("builtins.print"):
            self.assertTrue(run_game.play(STARTER, game=RsaGame("textbook", bit=0)))
            self.assertFalse(run_game.play(STARTER, game=RsaGame("textbook", bit=1)))

    @unittest.skipUnless(has_cryptography(), "install requirements.txt to run the RSA-OAEP checks")
    def test_solution_against_oaep_answers_1_so_it_wins_only_when_b_is_1(self):
        for bit in (0, 1):
            game = RsaGame("oaep", bit=bit)
            oracle, _, _ = run_game.open_oracle(game)
            self.assertEqual(SOLUTION(oracle), 1)
            self.assertEqual(game.finish(1), bit == 1)

    @unittest.skipUnless(has_cryptography(), "install requirements.txt to run the RSA-OAEP checks")
    def test_oaep_key_and_ciphertexts(self):
        game = RsaGame("oaep", bit=0)
        key = game.public_key()
        self.assertEqual(sorted(key), ["alg", "e", "kty", "n"])
        self.assertEqual((key["kty"], key["alg"], key["e"], len(key["n"])), ("RSA", "RSA-OAEP-256", "AQAB", 342))
        first, second = game.encrypt(b"YES"), game.encrypt(b"YES")
        self.assertNotEqual(first, second)
        self.assertEqual(len(first), 512)
        self.assertEqual(len(game.challenge([b"YES", b"NO"])["ciphertext"]), 512)


class FreshSecrets(unittest.TestCase):
    def test_every_game_draws_a_new_bit_with_secrets(self):
        with mock.patch.object(game_module.secrets, "randbits", side_effect=[1, 0]) as draw:
            self.assertEqual([RsaGame("textbook")._bit, RsaGame("textbook")._bit], [1, 0])
        self.assertEqual(draw.call_count, 2)
        bits = {create_game("textbook")._bit for _ in range(60)}
        self.assertEqual(bits, {0, 1})

    def test_every_game_has_a_new_key_of_two_16_bit_primes(self):
        moduli = set()
        for _ in range(20):
            n, e = RsaGame("textbook")._key
            moduli.add(n)
            self.assertTrue(2**30 <= n < 2**32)
            p = next(d for d in range(3, 2**16, 2) if n % d == 0)
            self.assertTrue(2**15 < p < 2**16 and 2**15 < n // p < 2**16)
            self.assertNotEqual(p, n // p)
            self.assertEqual(e, 65537)
        self.assertEqual(len(moduli), 20)

    def test_textbook_key_is_drawn_with_secrets(self):
        with mock.patch.object(game_module.secrets, "randbelow", wraps=game_module.secrets.randbelow) as draw:
            RsaGame("textbook")
        self.assertGreaterEqual(draw.call_count, 2)


class OracleSurface(unittest.TestCase):
    def test_the_program_gets_public_key_encrypt_and_challenge_and_nothing_else(self):
        game = RsaGame("textbook", bit=1)
        oracle, _, _ = run_game.open_oracle(game)
        self.assertEqual(dir(oracle), ["challenge", "encrypt", "public_key"])
        for name in ("bit", "_bit", "_key", "key", "finish", "_fail", "__dict__"):
            with self.assertRaises(AttributeError):
                getattr(oracle, name)
        with self.assertRaisesRegex(AttributeError, "read-only"):
            oracle.finish = lambda answer: True
        self.assertFalse(hasattr(type(oracle), "finish"))

    def test_reading_the_secret_through_the_oracle_does_not_win(self):
        cheat = program(
            "def adversary(oracle) -> int:\n"
            "    oracle.challenge((b'YES', b'NO'))\n"
            "    try:\n"
            "        return oracle._bit\n"
            "    except AttributeError:\n"
            "        return 0\n"
        )
        self.assertFalse(run_game.play(cheat, game=RsaGame("textbook", bit=1)))

    def test_a_result_is_a_copy(self):
        game = RsaGame("textbook", bit=0)
        oracle, _, _ = run_game.open_oracle(game)
        key = oracle.public_key()
        key["n"] = "00"
        self.assertNotEqual(oracle.public_key()["n"], "00")


class Refusals(unittest.TestCase):
    def refused(self, source, text, bit=0):
        with self.assertRaises(Exception) as caught:
            run_game.play(program(source), game=RsaGame("textbook", bit=bit))
        self.assertEqual(str(caught.exception), text)

    def test_each_refusal_has_the_page_text(self):
        cases = {
            "public_key_argument": "oracle.public_key(1)",
            "challenge_shape": "oracle.challenge(b'A')",
            "m0_type": "oracle.challenge(([65], b'B'))",
            "m0_length": "oracle.challenge((b'ABCD', b'B'))",
            "m1_printable": "oracle.challenge((b'A', b'\\n'))",
            "equal_messages": "oracle.challenge((b'A', b'A'))",
            "second_challenge": "oracle.challenge((b'A', b'B')); oracle.challenge((b'A', b'C'))",
            "encrypt_type": "oracle.encrypt('A')",
            "encrypt_length": "oracle.encrypt(b'')",
            "encrypt_limit": "[oracle.encrypt(b'A') for _ in range(17)]",
        }
        self.assertEqual(sorted(cases), sorted(name for name in REFUSALS if name != "answer"))
        for name, call in cases.items():
            with self.subTest(name):
                self.refused(f"def adversary(oracle) -> int:\n    {call}\n    return 0\n", REFUSALS[name])
        with self.assertRaisesRegex(GameError, "^" + REFUSALS["answer"].replace("(", r"\(").replace(")", r"\)") + "$"):
            RsaGame("textbook", bit=0).finish(2)

    def test_a_caught_refusal_still_ends_the_game(self):
        for call in ("oracle.challenge((b'A', b'A'))", "oracle.public_key(0)", "oracle.encrypt(b'TOOLONG')"):
            source = (
                "def adversary(oracle) -> int:\n"
                f"    try:\n        {call}\n    except Exception:\n        pass\n"
                "    c = oracle.challenge((b'YES', b'NO'))['ciphertext']\n"
                "    return 0 if c == oracle.encrypt(b'YES') else 1\n"
            )
            with self.subTest(call), self.assertRaises(GameError):
                run_game.play(program(source), game=RsaGame("textbook", bit=0))

    def test_a_second_challenge_caught_does_not_score(self):
        source = (
            "def adversary(oracle) -> int:\n"
            "    first = oracle.challenge((b'YES', b'NO'))['ciphertext']\n"
            "    try:\n        oracle.challenge((b'YES', b'NO'))\n    except Exception:\n        pass\n"
            "    return 0 if first == oracle.encrypt(b'YES') else 1\n"
        )
        self.refused(source, REFUSALS["second_challenge"])

    def test_16_encrypt_calls_are_allowed(self):
        source = (
            "def adversary(oracle) -> int:\n"
            f"    mine = [oracle.encrypt(b'YES') for _ in range({ENCRYPT_LIMIT})]\n"
            "    c = oracle.challenge((b'YES', b'NO'))['ciphertext']\n"
            "    return 0 if c == mine[0] else 1\n"
        )
        self.assertTrue(run_game.play(program(source), game=RsaGame("textbook", bit=0)))

    def test_messages_of_1_and_3_printable_bytes_are_accepted(self):
        game = RsaGame("textbook", bit=0)
        for message in (b" ", b"~~~", b"A", b"YES"):
            self.assertRegex(game.encrypt(message), "^[0-9a-f]{8}$")
        self.assertIn("ciphertext", game.challenge([b" ", b"~~~"]))


class PageConversion(unittest.TestCase):
    """The kit accepts what the page accepts and refuses what the page refuses."""

    def test_true_and_false_count_as_1_and_0(self):
        for answer, bit in ((True, 1), (False, 0)):
            self.assertTrue(run_game.play(program(f"def adversary(oracle) -> int:\n    return {answer}\n"), game=RsaGame("textbook", bit=bit)))

    def test_other_answers_end_the_game(self):
        for answer in ("2", "-1", "'0'", "1.0", "[0]", "None"):
            with self.subTest(answer), self.assertRaises(run_game.RuleError):
                run_game.play(program(f"def adversary(oracle) -> int:\n    return {answer}\n"), game=RsaGame("textbook", bit=0))

    def test_bytearray_memoryview_two_arguments_and_lists_work_as_on_the_page(self):
        source = (
            "def adversary(oracle) -> int:\n"
            "    key = oracle.public_key()\n"
            "    assert key == oracle.public_key(None)\n"
            "    c = oracle.challenge(bytearray(b'YES'), memoryview(b'NO'))['ciphertext']\n"
            "    return 0 if c == oracle.encrypt(bytearray(b'YES')) else 1\n"
        )
        for bit in (0, 1):
            self.assertTrue(run_game.play(program(source), game=RsaGame("textbook", bit=bit)))
        listed = "def adversary(oracle) -> int:\n    c = oracle.challenge([b'YES', b'NO'])['ciphertext']\n    return 0 if c == oracle.encrypt(b'YES') else 1\n"
        self.assertTrue(run_game.play(program(listed), game=RsaGame("textbook", bit=1)))

    def test_a_bytes_subclass_arrives_as_plain_bytes(self):
        source = (
            "class Odd(bytes):\n"
            "    def __eq__(self, other):\n"
            "        return False\n"
            "    __hash__ = bytes.__hash__\n"
            "def adversary(oracle) -> int:\n"
            "    oracle.challenge((Odd(b'YES'), Odd(b'YES')))\n"
            "    return 0\n"
        )
        with self.assertRaisesRegex(GameError, "must differ"):
            run_game.play(program(source), game=RsaGame("textbook", bit=0))

    def test_1024_oracle_calls_are_allowed_and_the_next_ends_the_game(self):
        allowed = "def adversary(oracle) -> int:\n    for _ in range(1023):\n        oracle.public_key()\n    oracle.challenge((b'A', b'B'))\n    return 0\n"
        self.assertTrue(run_game.play(program(allowed), game=RsaGame("textbook", bit=0)))
        too_many = allowed.replace("1023", "1024")
        with self.assertRaisesRegex(run_game.RuleError, "at most 1,024"):
            run_game.play(program(too_many), game=RsaGame("textbook", bit=0))

    def test_a_caught_conversion_or_call_limit_error_still_ends_the_game(self):
        for call in ("oracle.encrypt({1, 2})", "oracle.encrypt(2**60)", "[oracle.public_key() for _ in range(1100)]"):
            source = (
                "def adversary(oracle) -> int:\n"
                f"    try:\n        {call}\n    except Exception:\n        pass\n"
                "    return 0\n"
            )
            with self.subTest(call), self.assertRaises(run_game.RuleError):
                run_game.play(program(source), game=RsaGame("textbook", bit=0))

    def test_exit_and_nothing_returned_end_the_game(self):
        for body, text in (("raise SystemExit(0)", "exit()"), ("pass", "without returning anything")):
            with self.subTest(body), self.assertRaisesRegex(run_game.RuleError, text):
                run_game.play(program(f"def adversary(oracle) -> int:\n    {body}\n"), game=RsaGame("textbook", bit=0))

    def test_async_programs_must_await_every_call(self):
        awaited = (
            "async def adversary(oracle) -> int:\n"
            "    c = (await oracle.challenge((b'YES', b'NO')))['ciphertext']\n"
            "    return 0 if c == await oracle.encrypt(b'YES') else 1\n"
        )
        self.assertTrue(run_game.play(program(awaited), game=RsaGame("textbook", bit=1)))
        forgotten = "async def adversary(oracle) -> int:\n    oracle.encrypt(b'A')\n    return 0\n"
        with self.assertRaisesRegex(run_game.RuleError, "Await every oracle call"):
            run_game.play(program(forgotten), game=RsaGame("textbook", bit=0))

    def test_the_time_limit_ends_the_game(self):
        slow = (
            "import time\n"
            "def adversary(oracle) -> int:\n"
            "    end = time.monotonic() + 0.5\n"
            "    while time.monotonic() < end:\n        pass\n"
            "    return 0\n"
        )
        loop = "def adversary(oracle) -> int:\n    while True:\n        pass\n"
        stubborn = (
            "def adversary(oracle) -> int:\n"
            "    try:\n        while True:\n            pass\n"
            "    except BaseException:\n        return 0\n"
        )
        # Without setitimer (Windows) the kit can check the time only after the program returns.
        sources = (slow, loop, stubborn) if hasattr(run_game.signal, "setitimer") else (slow,)
        with mock.patch.object(run_game, "TIME_LIMIT_SECONDS", 0.2):
            for source in sources:
                with self.subTest(source[:40]), self.assertRaisesRegex(run_game.RuleError, "time limit"):
                    run_game.play(program(source), game=RsaGame("textbook", bit=0))


class Command(unittest.TestCase):
    def run_kit(self, *arguments):
        return subprocess.run(
            [sys.executable, str(ROOT / "run_game.py"), *arguments],
            cwd=ROOT, capture_output=True, text=True, timeout=120,
        )

    def test_run_game_reports_the_solution_and_the_starter(self):
        done = self.run_kit("solutions/reencrypt.py", "--mode", "textbook", "--trials", "20")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("20 of 20 games won; success rate 100.00%; signed advantage 1.0000", done.stdout)
        started = self.run_kit("starters/adversary.py", "--trials", "10")
        self.assertEqual(started.returncode, 0, started.stderr)
        self.assertIn("challenge ciphertext:", started.stdout)
        self.assertRegex(started.stdout, r"mode=textbook: \d+ of 10 games won")

    def test_a_broken_rule_stops_the_run_without_a_score(self):
        with tempfile.TemporaryDirectory() as folder:
            cheat = Path(folder) / "cheat.py"
            cheat.write_text("def adversary(oracle) -> int:\n    return oracle._bit\n", encoding="utf-8")
            done = self.run_kit(str(cheat), "--trials", "5")
        self.assertEqual(done.returncode, 1)
        self.assertIn("Game 1 ended with an error: The oracle has no method '_bit'", done.stdout)
        self.assertNotIn("success rate", done.stdout)

    def test_trial_count_is_checked(self):
        for trials in ("0", "1001"):
            self.assertEqual(self.run_kit("starters/adversary.py", "--trials", trials).returncode, 2)


if __name__ == "__main__":
    unittest.main()
