# Educational RSA Challenge kit

Python 3.11+ mirrors the browser’s textbook RSA and 2048-bit RSA-OAEP games.
Textbook mode uses only the standard library. OAEP mode uses the pinned
`cryptography` package rather than hand-rolled padding or RSA.

```bash
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python run_game.py solutions/reencrypt.py --mode textbook --trials 20
python run_game.py solutions/reencrypt.py --mode oaep --trials 20
python -m unittest discover -s tests -v
```

Define `def adversary(oracle) -> int:`. `public_key(None)` returns the declared
public key. `encrypt(message: bytes)` permits sixteen public encryptions.
`challenge((m0, m1))` accepts one pair of distinct one-to-three-byte printable
ASCII messages and returns one ciphertext. Return exactly `0` for the first
message or `1` for the second.

Every trial draws a fresh key and fair hidden bit. The known equality program
wins every textbook trial. Against OAEP it almost always answers one, so its
expected success is approximately one half under the fair bit; a finite run is
not a security proof.
