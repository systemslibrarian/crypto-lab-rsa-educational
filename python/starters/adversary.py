def adversary(oracle) -> int:
    key = oracle.public_key(None)
    challenge = oracle.challenge((b"YES", b"NO"))
    _ = (key, challenge)
    return 0
