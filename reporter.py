"""Local SQLite outbox for the synthetic CyberTrack lab."""

import argparse, sqlite3, uuid, json, os
from datetime import datetime, timezone
from pathlib import Path
from getpass import getpass
import httpx


def open_queue(path):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.executescript("""
    CREATE TABLE IF NOT EXISTS sync_queue(
      operation TEXT PRIMARY KEY, incident TEXT, payload TEXT NOT NULL,
      queued TEXT DEFAULT CURRENT_TIMESTAMP, state TEXT DEFAULT 'Pending');
    CREATE TABLE IF NOT EXISTS sync_history(
      operation TEXT, at TEXT DEFAULT CURRENT_TIMESTAMP, result TEXT NOT NULL);
    """)
    return db


def enqueue(db, body, incident=None):
    op = str(uuid.uuid4())
    with db:
        db.execute(
            "INSERT INTO sync_queue(operation,incident,payload) VALUES(?,?,?)",
            (op, incident, json.dumps(dict(body, operation=op))),
        )
    return op


def sync(db, client):
    for row in db.execute(
        "SELECT * FROM sync_queue WHERE state='Pending' ORDER BY rowid"
    ).fetchall():
        op = row["operation"]
        try:
            path = "/api/incidents"
            if row["incident"]:
                path += "/" + str(uuid.UUID(row["incident"]))
            response = client.request(
                "PATCH" if row["incident"] else "POST",
                path,
                json=json.loads(row["payload"]),
            )
            response.raise_for_status()
            data = response.json()
        except httpx.HTTPError as e:
            with db:
                db.execute(
                    "INSERT INTO sync_history(operation,result) VALUES (?,?)",
                    (op, type(e).__name__),
                )
            raise
        with db:
            db.execute(
                "UPDATE sync_queue SET state=?,incident=? WHERE operation=?",
                (data["result"], data["incident"], op),
            )
            db.execute(
                "INSERT INTO sync_history(operation,result) VALUES (?,?)",
                (op, data["result"]),
            )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["add", "change", "status", "sync"])
    args = parser.parse_args()
    path = Path.home() / ".cybertrack"
    path.mkdir(exist_ok=True, mode=0o700)
    db = open_queue(path / "lab.sqlite")
    if args.command == "add":
        title = input("Synthetic phishing report title: ").strip()
        if not 1 <= len(title) <= 140:
            parser.error("Enter 1–140 characters")
        print(
            enqueue(
                db,
                dict(
                    title=title,
                    src="192.0.2.55",
                    origin=2,
                    device=1,
                    category="Phishing",
                    severity="High",
                    occurred=datetime.now(timezone.utc).isoformat(),
                ),
            )
        )
    elif args.command == "change":
        id = str(uuid.UUID(input("Incident UUID: ")))
        revision = int(input("Expected revision: "))
        if revision < 1:
            parser.error("Use a positive revision")
        print(
            enqueue(
                db,
                dict(
                    revision=revision,
                    status="Resolved",
                    description=input("Resolution note: ")[:3000],
                ),
                id,
            )
        )
    elif args.command == "sync":
        with httpx.Client(base_url="http://127.0.0.1:8000", trust_env=False) as client:
            try:
                auth = client.post(
                    "/api/login",
                    json={"username": input("User: "), "password": getpass()},
                )
                auth.raise_for_status()
                client.headers["Authorization"] = "Bearer " + auth.json()["token"]
                sync(db, client)
                print("Connected · replay complete")
            except httpx.HTTPStatusError as e:
                print("Rejected", e.response.status_code, "· pending retained")
            except httpx.HTTPError:
                print("Offline · retry with sync")
    for row in db.execute("SELECT queued,operation,incident,state FROM sync_queue"):
        print(*row)
    if args.command == "status":
        for row in db.execute("SELECT * FROM sync_history"):
            print(*row)
    db.close()


if __name__ == "__main__":
    os.umask(0o077)
    main()
