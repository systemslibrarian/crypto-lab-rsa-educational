"""Public constructors for the Educational RSA Challenge kit."""

from labkit.game import RsaGame, fixture_encrypt


def create_game(mode="textbook"):
    return RsaGame(mode)


__all__ = ["create_game", "fixture_encrypt"]
