from pathlib import Path
import os
import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv
from argon2 import PasswordHasher

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
passwords = PasswordHasher()


HOSTED = os.getenv("VERCEL") == "1"
UPLOAD_MIB = 4 if HOSTED else 5


def connect(*, direct=False):
    return psycopg.connect(
        (os.getenv("DATABASE_URL_UNPOOLED") if direct else None)
        or os.environ["DATABASE_URL"],
        row_factory=dict_row,
        connect_timeout=12,
        prepare_threshold=None,
        **({} if HOSTED else {"options": "-c timezone=UTC"}),
    )
