def adversary(oracle) -> int:
    pair = (b"YES", b"NO")
    challenge = oracle.challenge(pair)
    mine = oracle.encrypt(pair[0])
    return 0 if challenge["ciphertext"] == mine else 1
