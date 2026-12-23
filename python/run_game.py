#!/usr/bin/env python3
"""Run your adversary(oracle) program against fresh Educational RSA games and count the wins.

    python3 run_game.py starters/adversary.py --mode textbook
    python3 run_game.py solutions/reencrypt.py --mode oaep --trials 20

The two modes are the two exercises on the page:
textbook (Textbook RSA) and oaep (RSA-OAEP (comparison), needs the cryptography package).
"""

from __future__ import annotations

import argparse
import asyncio
import copy
import inspect
import math
import signal
import sys
import threading
import time
from pathlib import Path

from labkit import helpers
from oracle import create_game

MODES = ("textbook", "oaep")
PUBLIC_METHODS = ("public_key", "encrypt", "challenge")
# The page runs the first of these functions that your file defines. The kit does the same.
ENTRY_POINTS = ("adversary", "forge", "recover", "predict", "build_input", "attack")
PENDING_MESSAGE = "Await every oracle call before returning your result."
CALL_LIMIT = 1_024
CALL_LIMIT_MESSAGE = (
    "Too many oracle calls: a game allows at most 1,024. "
    "(The page stops with 'The Python runner sent an invalid oracle request.')"
)
TIME_LIMIT_SECONDS = 4
TIME_LIMIT_MESSAGE = "Student code exceeded its 4000 ms time limit."
SAFE_INTEGER = 2**53 - 1


class RuleError(Exception):
    """A broken rule outside the game itself: a wrong value, the call limit or the time limit."""


class _TimeUp(BaseException):
    pass


def load_program(path):
    """Compile the program once. Every game then runs it again from a fresh start, as on the page."""
    code = compile(Path(path).read_text(encoding="utf-8"), str(path), "exec")

    def start():
        namespace = {"__name__": "__student__"}
        namespace.update({name: getattr(helpers, name) for name in helpers.__all__})
        exec(code, namespace)
        for name in ENTRY_POINTS:
            if callable(namespace.get(name)):
                return namespace[name]
        raise SystemExit(f"{path}: define def adversary(oracle) -> int: at the top level of the file")

    return start


def as_sent(value, depth=0):
    """Copy a value in the way the page sends it: plain Python types and nothing else."""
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
        return bytes(value)
    if isinstance(value, (list, tuple)):
        items = list.__iter__(value) if isinstance(value, list) else tuple.__iter__(value)
        return [as_sent(item, depth + 1) for item in items]
    if isinstance(value, dict):
        copied = {}
        for key, item in dict.items(value):
            if not isinstance(key, str):
                raise RuleError(f"Dictionary keys must be plain strings, such as 'message' and 'tag'; got {key!r}.")
            copied[str.__str__(key)] = as_sent(item, depth + 1)
        return copied
    if inspect.iscoroutine(value):
        value.close()
        raise RuleError("You passed or returned a coroutine. Oracle calls must be awaited: y = await oracle.f(m).")
    raise RuleError(f"The lab cannot send a value of type {type(value).__name__}. Use bytes, int, str, list or dict.")


def open_oracle(game, awaited=False):
    """Return the `oracle` that your program receives, the list of errors it has caused,
    and the set of async calls that it started but did not await.

    As on the page, `oracle` has public_key, encrypt and challenge and nothing else.
    No argument arrives as [], one argument as itself and several as one list. The first
    broken rule ends the game, even when your program catches the error.
    """
    errors = []
    pending = set()
    calls = [0]

    class PublicOracle:
        __slots__ = ()

        def __getattr__(self, name):
            raise AttributeError(f"The oracle has no method {name!r}. This game offers: {', '.join(PUBLIC_METHODS)}.")

        def __setattr__(self, name, value):
            raise AttributeError("The oracle is read-only.")

        def __dir__(self):
            return list(PUBLIC_METHODS)

        def __repr__(self):
            return f"<oracle: {', '.join(PUBLIC_METHODS)}>"

    def add(name):
        method = getattr(game, name)

        def call(*arguments):
            if not errors:
                try:
                    argument = arguments[0] if len(arguments) == 1 else list(arguments)
                    sent = as_sent(argument)
                    calls[0] += 1
                    if calls[0] > CALL_LIMIT:
                        raise RuleError(CALL_LIMIT_MESSAGE)
                    return copy.deepcopy(method(sent))
                except Exception as error:
                    errors.append(error)
            raise errors[0]

        def call_later(*arguments):
            # As on the page, the call counts as started when it is made, and as
            # finished only when the program awaits it.
            async def complete():
                try:
                    return call(*arguments)
                finally:
                    pending.discard(started)

            started = complete()
            pending.add(started)
            return started

        offered = call_later if awaited else call
        offered.__name__ = name
        setattr(PublicOracle, name, staticmethod(offered))

    for name in PUBLIC_METHODS:
        add(name)
    return PublicOracle(), errors, pending


def _raise_time_up(signum, frame):
    raise _TimeUp()


def play(adversary, mode="textbook", game=None):
    """Play one game (a fresh one unless `game` is given) and return True for a win.

    A broken rule raises an exception: the game ends with an error and is not scored.
    """
    game = game if game is not None else create_game(mode)
    oracle, errors, pending = open_oracle(game, awaited=inspect.iscoroutinefunction(adversary))
    # The page stops a game after 4 seconds. Where the operating system allows it
    # (Linux, macOS), the kit interrupts the program too; it always checks the time after.
    alarm = (hasattr(signal, "setitimer") and hasattr(signal, "SIGALRM")
             and threading.current_thread() is threading.main_thread())
    previous = signal.signal(signal.SIGALRM, _raise_time_up) if alarm else None
    if alarm:
        signal.setitimer(signal.ITIMER_REAL, TIME_LIMIT_SECONDS)
    began = time.monotonic()
    timed_out = False
    failure = None
    answer = None
    try:
        answer = adversary(oracle)
        if inspect.iscoroutine(answer):  # a program that starts with "async def"
            answer = asyncio.run(answer)
    except _TimeUp:
        timed_out = True
    except SystemExit:
        failure = RuleError("Your program called exit(): return 0 or 1 instead.")
    except Exception as error:  # an exception in your program ends the game
        failure = error
    finally:
        if alarm:
            signal.setitimer(signal.ITIMER_REAL, 0)
            signal.signal(signal.SIGALRM, previous)
        for started in tuple(pending):
            started.close()
    # Also caught: a program that stopped the clock by catching the alarm itself.
    if timed_out or time.monotonic() - began > TIME_LIMIT_SECONDS:
        raise RuleError(TIME_LIMIT_MESSAGE)
    # The page ends a game at the first refused oracle call, so that refusal is reported first.
    if errors:
        raise errors[0]
    if failure is not None:
        raise failure
    if pending:
        raise RuleError(PENDING_MESSAGE)
    if answer is None:
        raise RuleError("adversary(oracle) finished without returning anything. End it with return 0 or return 1.")
    if answer is True or answer is False:
        answer = int(answer)  # the page counts True as 1 and False as 0
    if not isinstance(answer, int) or answer not in (0, 1):
        raise RuleError("adversary(oracle) must return the number 0 or 1.")
    return game.finish(as_sent(answer))


def wilson(wins, trials):
    """The 95% Wilson interval for the true success rate, as on the page."""
    z = 1.959963984540054
    rate = wins / trials
    scale = 1 + z * z / trials
    center = (rate + z * z / (2 * trials)) / scale
    radius = z * math.sqrt(rate * (1 - rate) / trials + z * z / (4 * trials * trials)) / scale
    return max(0.0, center - radius), min(1.0, center + radius)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("program", type=Path, help="the Python file with your adversary(oracle) function")
    parser.add_argument("--mode", choices=MODES, default="textbook", help="which exercise to play (default textbook)")
    parser.add_argument("--trials", type=int, default=20, help="how many fresh games to play (default 20)")
    args = parser.parse_args(argv)
    if not 1 <= args.trials <= 1_000:
        parser.error("--trials must be from 1 to 1000")
    start = load_program(args.program)
    wins = 0
    for number in range(1, args.trials + 1):
        try:
            wins += int(play(start(), args.mode))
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
    sys.exit(main())
