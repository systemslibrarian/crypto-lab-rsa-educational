"""Native mirror of the Educational RSA distinguishing games."""

import base64
import math
import secrets

ENCRYPT_LIMIT = 16


class GameError(Exception):
    """A fail-closed game contract violation."""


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
    while True:
        candidate = secrets.randbits(16) | (1 << 15) | 1
        if _is_prime(candidate):
            return candidate


def _textbook_key():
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
    if not 1 <= len(raw) <= 3 or any(value < 0x20 or value > 0x7E for value in raw):
        raise GameError(f"{name} must be 1 to 3 printable ASCII bytes.")
    return raw


def _textbook_encrypt(key, message):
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
        raise GameError("RSA-OAEP mode needs the pinned cryptography package; install requirements.txt.") from error
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


def _oaep_encrypt(key, message):
    from cryptography.hazmat.primitives import hashes
    from cryptography.hazmat.primitives.asymmetric import padding

    return key.public_key().encrypt(
        message,
        padding.OAEP(mgf=padding.MGF1(algorithm=hashes.SHA256()), algorithm=hashes.SHA256(), label=None),
    ).hex()


class RsaGame:
    """One fresh fair-bit textbook or OAEP experiment."""

    def __init__(self, mode="textbook", bit=None, textbook_public_key=None):
        if mode not in ("textbook", "oaep"):
            raise GameError("Unknown construction.")
        self.mode = mode
        self.bit = secrets.randbits(1) if bit is None else bit
        if self.bit not in (0, 1):
            raise GameError("The fixture bit must be 0 or 1.")
        if mode == "textbook":
            self.key = textbook_public_key or _textbook_key()
        else:
            self.key = _oaep_key()
        self.encryptions = 0
        self.challenge_used = False
        self.closed = False
        self.failure = None

    def _fail(self, error):
        if self.failure is None:
            self.failure = error if isinstance(error, GameError) else GameError(str(error))
        raise self.failure

    def _open(self):
        if self.failure is not None:
            raise self.failure
        if self.closed:
            raise GameError("This game is already closed.")

    def public_key(self, argument):
        self._open()
        if argument is not None:
            self._fail(GameError("Call public_key(None)."))
        if self.mode == "textbook":
            modulus, exponent = self.key
            width = (modulus.bit_length() + 7) // 8
            return {"n": modulus.to_bytes(width, "big").hex(), "e": exponent.to_bytes(width, "big").hex()}
        numbers = self.key.public_key().public_numbers()
        return {"kty": "RSA", "alg": "RSA-OAEP-256", "n": _b64url(numbers.n, 256), "e": _b64url(numbers.e, 3)}

    def encrypt(self, raw):
        self._open()
        try:
            message = _message(raw, "The message")
            if self.encryptions >= ENCRYPT_LIMIT:
                raise GameError(f"This game allows at most {ENCRYPT_LIMIT} encrypt calls.")
            self.encryptions += 1
            return _textbook_encrypt(self.key, message) if self.mode == "textbook" else _oaep_encrypt(self.key, message)
        except Exception as error:
            self._fail(error)

    def challenge(self, pair):
        self._open()
        try:
            if not isinstance(pair, (tuple, list)) or len(pair) != 2:
                raise GameError("challenge expects (m0, m1).")
            first = _message(pair[0], "m0")
            second = _message(pair[1], "m1")
            if first == second:
                raise GameError("m0 and m1 must differ.")
            if self.challenge_used:
                raise GameError("This game encrypts one challenge.")
            self.challenge_used = True
            ciphertexts = [
                _textbook_encrypt(self.key, message) if self.mode == "textbook" else _oaep_encrypt(self.key, message)
                for message in (first, second)
            ]
            return {"ciphertext": ciphertexts[self.bit]}
        except Exception as error:
            self._fail(error)

    def finish(self, answer):
        self._open()
        if type(answer) is not int or answer not in (0, 1):
            self._fail(GameError("Return exactly 0 (m0 was encrypted) or 1 (m1 was encrypted)."))
        self.closed = True
        return answer == self.bit


def fixture_encrypt(case):
    key = (int(case["publicKey"]["n"], 16), int(case["publicKey"]["e"], 16))
    return [_textbook_encrypt(key, message.encode("ascii")) for message in case["messages"]]
