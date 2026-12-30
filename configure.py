from secrets import token_urlsafe
from pathlib import Path

values = Path(".env.example").read_text().splitlines()
secret = token_urlsafe(32)
with open(".env", "x", encoding="utf8") as f:
    for i, line in enumerate(values):
        print(line.replace("REPLACE", secret if i < 2 else token_urlsafe(32)), file=f)
