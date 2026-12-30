"""Run the built UI and API with the configured PostgreSQL database."""

import os
import subprocess
import sys
from pathlib import Path
import socket

root = Path(__file__).resolve().parent


def listening(port):
    with socket.socket() as sock:
        sock.settimeout(1)
        return sock.connect_ex(("127.0.0.1", port)) == 0


def main():
    os.chdir(root)
    port = int(os.environ.get("CYBERTRACK_PORT", "8000"))
    if listening(port):
        sys.exit(f"Port {port} is in use. Check http://127.0.0.1:{port}/")
    if (
        os.name == "nt"
        and (root / ".local/data/PG_VERSION").exists()
        and not listening(55432)
    ):
        drive = Path("Q:/")
        if not drive.exists():
            subprocess.run(["subst.exe", "Q:", str(root)], check=True)
        if not drive.samefile(root):
            sys.exit("Q: is occupied. Start your configured PostgreSQL service first.")
        local = drive / ".local"
        subprocess.run(
            [
                str(local / "pgsql/bin/pg_ctl.exe"),
                "-D",
                "data",
                "-l",
                "pg.log",
                "-o",
                "-h 127.0.0.1 -p 55432",
                "start",
            ],
            cwd=local,
            check=True,
        )
    if not (root / "web/dist/index.html").exists():
        sys.exit("Build the dashboard with npm --prefix web run build first.")
    from backend.seed import seed
    import uvicorn

    seed()
    uvicorn.run("backend.main:app", host="127.0.0.1", port=port)


if __name__ == "__main__":
    main()
