def adversary(oracle) -> int:
    # This game's public key, as a dict of text.
    key = oracle.public_key()
    print("public key:", key)

    # Your two messages: 1 to 3 printable ASCII bytes each.
    m0, m1 = b"YES", b"NO"
    challenge = oracle.challenge((m0, m1))
    c = challenge["ciphertext"]  # hex text
    print("challenge ciphertext:", c)

    # TODO: decide whether c is the encryption of m0 or of m1.
    # oracle.encrypt(m) returns the ciphertext (hex text)
    # of any message m you choose, at most 16 times.
    return 0  # 0 means m0, 1 means m1
