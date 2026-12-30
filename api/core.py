from pathlib import Path
import os
import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv
from argon2 import PasswordHasher

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
passwords = PasswordHasher()


def connect():
    return psycopg.connect(
        os.environ["DATABASE_URL"], row_factory=dict_row, options="-c timezone=UTC"
    )
