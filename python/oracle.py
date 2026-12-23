"""Make a fresh Educational RSA game for the take-home kit.

The modes are the page's two exercises:
  textbook  Textbook RSA (page id rsa-textbook)
  oaep      RSA-OAEP (comparison) (page id rsa-oaep)

run_game.py gives your program only the game's public methods
(public_key, encrypt, challenge), as the page does.
"""

from labkit.game import ENCRYPT_LIMIT, GameError, RsaGame, fixture_encrypt

EXERCISES = {"rsa-textbook": "textbook", "rsa-oaep": "oaep"}


def create_game(mode="textbook"):
    return RsaGame(EXERCISES.get(mode, mode))


__all__ = ["ENCRYPT_LIMIT", "EXERCISES", "GameError", "create_game", "fixture_encrypt"]
