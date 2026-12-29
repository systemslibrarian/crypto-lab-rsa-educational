#!/usr/bin/env python3
"""Run your adversary(oracle) program against fresh Educational RSA games and count the wins.

    python3 run_game.py starters/adversary.py --mode textbook
    python3 run_game.py solutions/reencrypt.py --mode oaep --trials 20

The two modes are the two exercises on the page:
textbook (Textbook RSA) and oaep (RSA-OAEP (comparison), needs the cryptography package).

The runner holds the game's secret state and exposes its classroom oracle to the
selected Python file. That file runs in a separate process with your local account's
file and network permissions. Run only your own or trusted Python files.
A game may take at most 4 seconds. The first broken rule ends the run, even when
your program catches the error.
"""

import argparse
import inspect
import json
import math
import os
import queue
import subprocess
import sys
import threading
import time
import traceback
from pathlib import Path

HERE = Path(__file__).resolve().parent
MODES = ("textbook", "oaep")
PUBLIC_METHODS = ("public_key", "encrypt", "challenge")
# The page runs the first of these functions that your file defines. The kit does the same.
ENTRY_POINTS = ("adversary", "forge", "recover", "predict", "build_input", "attack")
MAX_TRIALS = 1_000
SAFE_INTEGER = 2**53 - 1
BYTES_TAG = "__bytes__"
CALL_LIMIT = 1_024
CALL_LIMIT_MESSAGE = (
    "Too many oracle calls: a game allows at most 1,024. "
    "(The page stops with 'The Python runner sent an invalid oracle request.')"
)
TIME_LIMIT_SECONDS = 4.0
START_LIMIT_SECONDS = 60.0
PENDING_MESSAGE = "Await every oracle call before returning your result."
NOTHING_MESSAGE = "adversary(oracle) finished without returning anything. End it with return 0 or return 1."
BIT_MESSAGE = "adversary(oracle) must return the number 0 or 1."
EXIT_MESSAGE = "Your program called exit(): return 0 or 1 instead."
ENDED_MESSAGE = "Your program ended its Python process: return 0 or 1 instead."
INVALID_MESSAGE = "The Python runner sent an invalid oracle request."


class RuleError(Exception):
    """A broken rule outside the game itself: a wrong value, the call limit or the time limit.

    The game ends with an error, the run stops, and the game is not scored.
    """


def time_limit_message(seconds):
    return f"Student code exceeded its {round(seconds * 1000)} ms time limit."


def as_sent(value, depth=0):
    """Copy a value in the way the page sends it: plain JSON types, bytes as {"__bytes__": hex}."""
    if depth > 8:
        raise RuleError("Your result is nested too deeply (more than 8 levels).")
    if value is None or isinstance(value, bool):
        return None if value is None else bool(value)
    if isinstance(value, str):
        return str.__str__(value)
    if isinstance(value, int):
        number = int.__int__(value)
        if abs(number) > SAFE_INTEGER:
            raise RuleError(f"The number {number} is too large to send; send bytes instead, e.g. value.to_bytes(16, 'big').")
        return number
    if isinstance(value, float):
        number = float.__float__(value)
        if not math.isfinite(number):
            raise RuleError("Numbers sent to the lab must be finite.")
        return number
    if isinstance(value, (bytes, bytearray, memoryview)):
        return {BYTES_TAG: bytes(value).hex()}
    if isinstance(value, (list, tuple)):
        items = list.__iter__(value) if isinstance(value, list) else tuple.__iter__(value)
        return [as_sent(item, depth + 1) for item in items]
    if isinstance(value, dict):
        copied = {}
        for key, item in dict.items(value):
            if not isinstance(key, str) or key == BYTES_TAG:
                raise RuleError(f"Dictionary keys must be plain strings, such as 'message' and 'tag'; got {key!r}.")
            copied[str.__str__(key)] = as_sent(item, depth + 1)
        return copied
    if inspect.iscoroutine(value):
        value.close()
        raise RuleError("You passed or returned a coroutine. Oracle calls must be awaited: y = await oracle.f(m).")
    raise RuleError(f"The lab cannot send a value of type {type(value).__name__}. Use bytes, int, str, list or dict.")


def from_wire(value):
    """Turn a JSON value back into Python values; {"__bytes__": hex} becomes bytes."""
    if isinstance(value, list):
        return [from_wire(item) for item in value]
    if isinstance(value, dict):
        if set(value) == {BYTES_TAG} and isinstance(value[BYTES_TAG], str):
            return bytes.fromhex(value[BYTES_TAG])
        return {key: from_wire(item) for key, item in value.items()}
    return value


# --- the separate process that runs your program ---------------------------------
# It never holds a game. Each oracle call is one JSON line to run_game.py's own
# process, which keeps the key and the secret bit, and one JSON line back.


def child_main():
    import asyncio
    import io

    from labkit import helpers

    # The two processes talk over copies of the original stdin and stdout.
    # Your print() goes to the terminal (stderr), and input() reads nothing.
    link_in = os.fdopen(os.dup(0), "r", encoding="utf-8")
    link_out = os.fdopen(os.dup(1), "w", encoding="utf-8")
    os.dup2(2, 1)
    os.dup2(os.open(os.devnull, os.O_RDONLY), 0)
    sys.stdin = io.TextIOWrapper(io.BytesIO(), encoding="utf-8")
    sys.stdout = sys.stderr

    def send(message):
        link_out.write(json.dumps(message) + "\n")
        link_out.flush()

    def receive():
        line = link_in.readline()
        if not line:
            raise SystemExit(0)
        return json.loads(line)

    compiled = {}

    def play_one(source, filename):
        failures = []
        pending = set()

        def call(name, arguments):
            # The first broken rule ends the game, even when your program catches the error.
            if failures:
                raise failures[0]
            try:
                argument = arguments[0] if len(arguments) == 1 else list(arguments)
                send({"type": "query", "method": name, "argument": as_sent(argument)})
                reply = receive()
                if not reply.get("ok"):
                    raise RuleError(str(reply.get("message", "The oracle refused the call.")))
                return from_wire(reply["value"])
            except BaseException as error:
                failures.append(error)
                raise

        def call_later(name, arguments):
            # As on the page, the call counts as started when it is made, and as
            # finished only when the program awaits it.
            async def complete():
                try:
                    return call(name, arguments)
                finally:
                    pending.discard(awaitable)

            awaitable = complete()
            pending.add(awaitable)
            return awaitable

        class Oracle:
            """Your view of the game: public_key, encrypt and challenge, and nothing else."""

            __slots__ = ()

            def public_key(self, *arguments):
                """oracle.public_key() -> this game's public key as a dict of text."""
                return call("public_key", arguments)

            def encrypt(self, *arguments):
                """oracle.encrypt(m) -> the ciphertext of m as hex text. At most 16 calls."""
                return call("encrypt", arguments)

            def challenge(self, *arguments):
                """oracle.challenge((m0, m1)) -> {"ciphertext": hex text of m_b}. Once."""
                return call("challenge", arguments)

            def __getattr__(self, name):
                raise AttributeError(f"The oracle has no method {name!r}. This game offers: {', '.join(PUBLIC_METHODS)}.")

            def __setattr__(self, name, value):
                raise AttributeError("The oracle is read-only.")

            def __dir__(self):
                return list(PUBLIC_METHODS)

            def __repr__(self):
                return f"<oracle: {', '.join(PUBLIC_METHODS)}>"

        class AsyncOracle(Oracle):
            """In an async program: key = await oracle.public_key(), and so on."""

            __slots__ = ()

            def public_key(self, *arguments):
                return call_later("public_key", arguments)

            def encrypt(self, *arguments):
                return call_later("encrypt", arguments)

            def challenge(self, *arguments):
                return call_later("challenge", arguments)

        try:
            if source not in compiled:
                compiled[source] = compile(source, filename, "exec")
            namespace = {"__name__": "__student__"}
            namespace.update({name: getattr(helpers, name) for name in helpers.__all__})
            exec(compiled[source], namespace)
            entry = next((name for name in ENTRY_POINTS if callable(namespace.get(name))), None)
            if entry is None:
                raise RuleError("Define def adversary(oracle) -> int: at the top level of your program.")
            program = namespace[entry]
            oracle = AsyncOracle() if inspect.iscoroutinefunction(program) else Oracle()
            namespace["oracle"] = oracle
            answer = program() if entry == "build_input" and not inspect.signature(program).parameters else program(oracle)
            if inspect.iscoroutine(answer):  # a program that starts with "async def"
                answer = asyncio.run(answer)
            if failures:
                raise failures[0]
            if pending:
                raise RuleError(PENDING_MESSAGE)
            if answer is None:
                raise RuleError(NOTHING_MESSAGE)
            if answer is True or answer is False:
                answer = int(answer)  # the page counts True as 1 and False as 0
            if not isinstance(answer, int) or answer not in (0, 1):
                raise RuleError(BIT_MESSAGE)
            return {"type": "done", "ok": True, "result": int.__int__(answer)}
        except SystemExit:
            return {"type": "done", "ok": False, "message": EXIT_MESSAGE}
        except BaseException as error:  # an exception in your program ends the game
            if not isinstance(error, RuleError):
                traceback.print_exception(type(error), error, error.__traceback__)
            return {"type": "done", "ok": False, "message": str(error)[:500] or type(error).__name__}
        finally:
            for awaitable in tuple(pending):
                if inspect.getcoroutinestate(awaitable) == inspect.CORO_CREATED:
                    awaitable.close()

    send({"type": "ready"})
    while True:
        message = receive()
        if message.get("type") != "run":
            return
        send(play_one(message["source"], message.get("filename", "<your program>")))


# --- this process: it holds every game ----------------------------------------------


class Runner:
    """One separate Python process for a batch of games, as the page keeps one Python worker."""

    def __init__(self, source, filename="<your program>", time_limit=TIME_LIMIT_SECONDS, output=None):
        """`output` receives what the program prints (default: this terminal's stderr)."""
        self.source = source
        self.filename = str(filename)
        self.time_limit = time_limit
        self.process = subprocess.Popen(
            [sys.executable, str(HERE / "run_game.py"), "--child"],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=output, cwd=str(HERE),
            text=True, encoding="utf-8", bufsize=1,
        )
        self.lines = queue.Queue()
        self.reader = threading.Thread(target=self._read, daemon=True)
        self.reader.start()
        if self._next(START_LIMIT_SECONDS, "Python did not start.").get("type") != "ready":
            self._stop(RuleError("The separate Python process did not start correctly."))

    def _read(self):
        for line in self.process.stdout:
            self.lines.put(line)
        self.lines.put(None)

    def _stop(self, error):
        self.close()
        raise error

    def _next(self, seconds, late):
        try:
            line = self.lines.get(timeout=max(0.0, seconds))
        except queue.Empty:
            self._stop(RuleError(late))
        if line is None:
            self._stop(RuleError(ENDED_MESSAGE))
        try:
            message = json.loads(line)
        except ValueError:
            self._stop(RuleError(INVALID_MESSAGE))
        if not isinstance(message, dict):
            self._stop(RuleError(INVALID_MESSAGE))
        return message

    def _send(self, message):
        try:
            self.process.stdin.write(json.dumps(message) + "\n")
            self.process.stdin.flush()
        except (BrokenPipeError, OSError, ValueError):
            self._stop(RuleError(ENDED_MESSAGE))

    def play(self, game):
        """Run the program once against `game`. Returns True for a win.

        A broken rule raises an exception (the game's own refusal, or RuleError):
        the game ends with an error and is not scored.
        """
        deadline = time.monotonic() + self.time_limit
        late = time_limit_message(self.time_limit)
        calls = 0
        self._send({"type": "run", "source": self.source, "filename": self.filename})
        while True:
            message = self._next(deadline - time.monotonic(), late)
            if time.monotonic() > deadline:
                self._stop(RuleError(late))
            kind = message.get("type")
            if kind == "query":
                name = message.get("method")
                if name not in PUBLIC_METHODS:
                    self._stop(RuleError(INVALID_MESSAGE))
                calls += 1
                if calls > CALL_LIMIT:
                    self._stop(RuleError(CALL_LIMIT_MESSAGE))
                try:
                    value = as_sent(getattr(game, name)(from_wire(message.get("argument"))))
                except Exception as error:  # the game ends at its first refusal
                    self._stop(error)
                self._send({"type": "reply", "ok": True, "value": value})
            elif kind == "done":
                if not message.get("ok"):
                    self._stop(RuleError(str(message.get("message", "Your program failed."))))
                try:
                    return game.finish(message.get("result"))
                except Exception as error:
                    self._stop(error)
            else:
                self._stop(RuleError(INVALID_MESSAGE))

    def close(self):
        if self.process.poll() is None:
            self.process.kill()
        self.process.wait()
        self.reader.join(timeout=5)
        for stream in (self.process.stdin, self.process.stdout):
            try:
                stream.close()
            except OSError:
                pass

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()


def play(source, mode="textbook", game=None, time_limit=TIME_LIMIT_SECONDS):
    """Play one game (a fresh one unless `game` is given) in its own process. Returns True for a win."""
    if game is None:
        from oracle import create_game

        game = create_game(mode)
    with Runner(source, time_limit=time_limit) as runner:
        return runner.play(game)


def wilson(wins, trials):
    """The 95% Wilson interval for the true success rate, as on the page."""
    z = 1.959963984540054
    rate = wins / trials
    scale = 1 + z * z / trials
    center = (rate + z * z / (2 * trials)) / scale
    radius = z * math.sqrt(rate * (1 - rate) / trials + z * z / (4 * trials * trials)) / scale
    return max(0.0, center - radius), min(1.0, center + radius)


def main(argv=None):
    from oracle import create_game

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("program", type=Path, help="the Python file with your adversary(oracle) function")
    parser.add_argument("--mode", choices=MODES, default="textbook", help="which exercise to play (default textbook)")
    parser.add_argument("--trials", type=int, default=20, help="how many fresh games to play (default 20)")
    args = parser.parse_args(argv)
    if not 1 <= args.trials <= MAX_TRIALS:
        parser.error(f"--trials must be from 1 to {MAX_TRIALS}")
    source = args.program.read_text(encoding="utf-8")
    wins = 0
    number = 1
    try:
        with Runner(source, filename=args.program) as runner:
            for number in range(1, args.trials + 1):
                wins += int(runner.play(create_game(args.mode)))
    except Exception as error:
        print(f"Game {number} ended with an error: {error}")
        print("The run stopped, as on the page: a broken rule is never counted as a win or a loss.")
        return 1
    low, high = wilson(wins, args.trials)
    rate = wins / args.trials
    print(f"mode={args.mode}: {wins} of {args.trials} games won; success rate {100 * rate:.2f}%; signed advantage {2 * rate - 1:.4f}")
    print(f"Wilson 95% interval for advantage: {2 * low - 1:.4f} to {2 * high - 1:.4f}")
    return 0


if __name__ == "__main__":
    if sys.argv[1:] == ["--child"]:
        child_main()
    else:
        sys.exit(main())
