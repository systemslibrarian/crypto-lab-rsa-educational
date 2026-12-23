def adversary(oracle) -> int:
    m0, m1 = b"YES", b"NO"
    c = oracle.challenge((m0, m1))["ciphertext"]

    # Textbook RSA has no randomness: c = m^e mod n.
    # Anyone with the public key can encrypt m0 too.
    mine = oracle.encrypt(m0)

    # One message under one key always gives the same
    # ciphertext, and two different messages never do.
    # So the two are equal exactly when b = 0.
    return 0 if c == mine else 1
