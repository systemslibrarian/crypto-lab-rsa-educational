# Educational RSA Challenge: Python kit

The same game as the Challenge panel on the Educational RSA page, on your own
computer. You need Python 3.10 or newer.

Run only your own or trusted Python files. The kit starts each program with
your local account’s permissions, including access to files and the network
that your account can use.

## Start here

```bash
python run_game.py starters/adversary.py --mode textbook
```

The starter prints what it gets and always answers 0, so it wins about half of
the games. Open `starters/adversary.py`, write your idea where it says `TODO`,
and run it again. When you are done, compare with `solutions/reencrypt.py`.

## The two exercises

| `--mode` | Name on the page | What the game uses |
| --- | --- | --- |
| `textbook` | Textbook RSA | plain c = m^e mod n with a new small key (two 16-bit primes) in each game; Python standard library only |
| `oaep` | RSA-OAEP (comparison) | RSA-OAEP with SHA-256 and a new 2048-bit key in each game; needs the `cryptography` package |

For the `oaep` mode, install the package first:

```bash
python -m venv .venv
. .venv/bin/activate            # on Windows: .venv\Scripts\activate
python -m pip install -r requirements.txt
python run_game.py solutions/reencrypt.py --mode oaep
```

## The game

In each game you choose two different messages m0 and m1. The game picks a
secret bit b at random and gives you the encryption of m_b. Your program says
which message was encrypted.

Write `def adversary(oracle) -> int:`. The `oracle` has three methods:

- `oracle.public_key()` returns this game's public key as a dict of text:
  `{"n": hex, "e": hex}` for textbook RSA, or a JSON Web Key with `n` and `e`
  in base64url for RSA-OAEP. `oracle.public_key(None)` works too.
- `oracle.encrypt(m)` returns the ciphertext of the message `m` as hex text.
  You may call it at most 16 times in a game, before or after the challenge.
- `oracle.challenge((m0, m1))` returns `{"ciphertext": hex text}`, the
  encryption of m_b. You may call it once in a game.

A message is bytes: 1 to 3 printable ASCII characters, such as `b"YES"`. The
two messages of the challenge must be different.

Return 0 if m0 was encrypted or 1 if m1 was encrypted (`True` and `False`
count as 1 and 0). Each game runs your file again from the start, with a new
key and a new secret bit.

The native kit runs your code in a child Python process. The three oracle
methods are the exercise interface to the state held by `run_game.py`.
What your program prints appears in the terminal. The child process keeps
your local account’s permissions.

## How to win, and what ends a run

Your score is the percentage of games in which your program named the
encrypted message. A program that only guesses wins about half of the games.

As on the page, the first broken rule ends the game with an error and stops
the run, even when your program catches the error: a wrong message, a second
challenge, a 17th `encrypt` call, more than 1,024 oracle calls, an exception,
an answer other than 0 or 1, or more than 4 seconds for one game.

`run_game.py` prints the number of games won, the success rate, the signed
advantage (2 × success rate − 1) and the Wilson 95% interval, as the page does.
`--trials` sets the number of games (1 to 1000, default 20).

## What is in the kit

- `run_game.py` runs your program in a separate Python process against fresh
  games and counts the wins.
- `oracle.py` and `labkit/game.py`: the game, written again in Python with the
  same rules, limits and refusal texts as the page.
- `labkit/helpers.py`: the helpers that the page also puts in scope (`hex`,
  `xor`, `blocks`, `concat`, `equal`, `complement`, `fill`).
- `starters/adversary.py`: the starter, the same as on the page.
- `solutions/reencrypt.py`: the worked solution, the same as on the page.
- `fixtures/`: values that both the page tests and the kit tests check.
- `tests/test_kit.py`: the kit's tests. Run them with
  `python -m unittest discover -s tests -v` (the two RSA-OAEP tests skip
  themselves without the `cryptography` package).
