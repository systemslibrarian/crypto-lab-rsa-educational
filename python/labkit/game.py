"""The Educational RSA Challenge game, written again in Python for the take-home kit.

It follows the page's game (src/rsa/ind-challenge.ts) rule by rule: the same
checks in the same order, the same limits and the same refusal texts.

Your program never gets this object. run_game.py gives it an oracle with
public_key, encrypt and challenge and nothing else, as the page does.
"""

import base64
import math
import secrets

ENCRYPT_LIMIT = 16
MAX_MESSAGE_BYTES = 3
MODES = ("textbook", "oaep")


class GameError(Exception):
    """A broken rule. The game ends with an error and is not scored."""


def _is_prime(value):
    if value < 2:
        return False
    for prime in (2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37):
        if value == prime:
            return True
        if value % prime == 0:
            return False
    divisor = 41
    while divisor * divisor <= value:
        if value % divisor == 0:
            return False
        divisor += 2
    return True


def _prime16():
    """A random 16-bit prime, as the page's randomPrime(16): an odd number from 2**15 to 2**16 - 1."""
    while True:
        candidate = (1 << 15) + secrets.randbelow(1 << 15) | 1
        if _is_prime(candidate):
            return candidate


def _textbook_key():
    """A fresh small key, as the page's randomKeypair(16): returns (n, e)."""
    p = _prime16()
    q = _prime16()
    while q == p:
        q = _prime16()
    phi = (p - 1) * (q - 1)
    exponent = 65537
    if exponent >= phi or math.gcd(exponent, phi) != 1:
        exponent = next(value for value in range(3, phi, 2) if math.gcd(value, phi) == 1)
    return p * q, exponent


def _message(raw, name):
    if not isinstance(raw, bytes):
        raise GameError(f"{name} must be bytes.")
    if not 1 <= len(raw) <= MAX_MESSAGE_BYTES or any(value < 0x20 or value > 0x7E for value in raw):
        raise GameError(f"{name} must be 1 to {MAX_MESSAGE_BYTES} printable ASCII bytes.")
    return raw


def _textbook_encrypt(key, message):
    """c = m^e mod n, written as hex with the width of n (as the page does)."""
    modulus, exponent = key
    value = int.from_bytes(message, "big")
    if value >= modulus:
        raise GameError("The message integer must be smaller than the modulus.")
    width = (modulus.bit_length() + 7) // 8
    return pow(value, exponent, modulus).to_bytes(width, "big").hex()


def _b64url(value, width):
    return base64.urlsafe_b64encode(value.to_bytes(width, "big")).rstrip(b"=").decode("ascii")


def _oaep_key():
    try:
        from cryptography.hazmat.primitives.asymmetric import rsa
    except ImportError as error:
        raise GameError("The RSA-OAEP exercise needs the cryptography package: python -m pip install -r requirements.txt") from error
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


def _oaep_encrypt(key, message):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import padding

    return key.public_key().encrypt(
        message,
        padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
    ).hex()


class RsaGame:
    """One game: a fresh key and a fresh secret bit b. The challenge encrypts m_b."""

    def __init__(self, mode="textbook", bit=None, textbook_public_key=None):
        if mode not in MODES:
            raise GameError("Unknown construction.")
        self._mode = mode
        self._bit = secrets.randbits(1) if bit is None else bit
        if self._bit not in (0, 1):
            raise GameError("The fixture bit must be 0 or 1.")
        if mode == "textbook":
            self._key = textbook_public_key or _textbook_key()
        else:
            self._key = _oaep_key()
        self._encryptions = 0
        self._challenge_used = False
        self._closed = False
        self._failure = None

    def _fail(self, error):
        if self._failure is None:
            self._failure = error if isinstance(error, GameError) else GameError(str(error))
        raise self._failure

    def _open(self):
        if self._failure is not None:
            raise self._failure
        if self._closed:
            raise GameError("This game is already closed.")

    def _encrypt(self, message):
        if self._mode == "textbook":
            return _textbook_encrypt(self._key, message)
        return _oaep_encrypt(self._key, message)

    def public_key(self, argument=None):
        """oracle.public_key(): textbook {'n': hex, 'e': hex}; OAEP a JSON Web Key (n and e in base64url)."""
        self._open()
        if argument is not None and argument != []:
            self._fail(GameError("public_key takes no argument: call oracle.public_key()."))
        if self._mode == "textbook":
            modulus, exponent = self._key
            width = (modulus.bit_length() + 7) // 8
            return {"n": modulus.to_bytes(width, "big").hex(), "e": exponent.to_bytes(width, "big").hex()}
        numbers = self._key.public_key().public_numbers()
        return {"kty": "RSA", "alg": "RSA-OAEP-256", "n": _b64url(numbers.n, 256), "e": _b64url(numbers.e, 3)}

    def encrypt(self, raw):
        """oracle.encrypt(m): the ciphertext of m as hex text. At most 16 calls."""
        self._open()
        try:
            message = _message(raw, "The message")
            if self._encryptions >= ENCRYPT_LIMIT:
                raise GameError(f"This game allows at most {ENCRYPT_LIMIT} encrypt calls.")
            self._encryptions += 1
            return self._encrypt(message)
        except Exception as error:
            self._fail(error)

    def challenge(self, pair):
        """oracle.challenge((m0, m1)): {'ciphertext': hex text of the encryption of m_b}. Once."""
        self._open()
        try:
            if not isinstance(pair, (list, tuple)) or len(pair) != 2:
                raise GameError("challenge expects one pair of messages: oracle.challenge((m0, m1)).")
            first = _message(pair[0], "m0")
            second = _message(pair[1], "m1")
            if first == second:
                raise GameError("m0 and m1 must differ.")
            if self._challenge_used:
                raise GameError("This game encrypts one challenge.")
            self._challenge_used = True
            # Both ciphertexts are made in both worlds; only the one returned depends on b.
            ciphertexts = [self._encrypt(first), self._encrypt(second)]
            return {"ciphertext": ciphertexts[self._bit]}
        except Exception as error:
            self._fail(error)

    def finish(self, answer):
        """Score the answer once: True when it names the encrypted message."""
        self._open()
        if type(answer) is not int or answer not in (0, 1):
            self._fail(GameError("Return exactly 0 (m0 was encrypted) or 1 (m1 was encrypted)."))
        self._closed = True
        return answer == self._bit


def fixture_encrypt(case):
    key = (int(case["publicKey"]["n"], 16), int(case["publicKey"]["e"], 16))
    return [_textbook_encrypt(key, message.encode("ascii")) for message in case["messages"]]
