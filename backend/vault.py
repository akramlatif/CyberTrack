from io import BytesIO
from uuid import UUID, uuid4
import hashlib, re
from fastapi import APIRouter, Depends, UploadFile, HTTPException, Response
from PIL import Image
from .auth import database, editor, current, audit
from .core import ROOT, HOSTED, UPLOAD_MIB

router = APIRouter(prefix="/api")
vault = ROOT / "vault"


@router.get("/files")
def files(user=Depends(current), db=Depends(database)):
    return db.execute("""SELECT e.id,incident,number,filename,bytes,mime,sha256,at,username
      FROM evidence e JOIN incidents i ON i.id=e.incident JOIN users u ON uploader=u.id ORDER BY at DESC""").fetchall()


@router.post("/files/{incident}")
def upload(
    incident: UUID, file: UploadFile, user=Depends(editor), db=Depends(database)
):
    if not db.execute("SELECT 1 FROM incidents WHERE id=%s", (incident,)).fetchone():
        raise HTTPException(404)
    limit = UPLOAD_MIB * 1024 * 1024
    raw = file.file.read(limit + 1)
    if not 0 < len(raw) <= limit:
        raise HTTPException(413, f"Limit {UPLOAD_MIB} MiB")
    filename = re.sub("[^a-zA-Z0-9_.-]", "_", file.filename or "")[-100:].lstrip(".")
    ext = filename.split(".")[-1].lower()
    mime = {
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "pdf": "application/pdf",
        "log": "text/plain",
        "txt": "text/plain",
    }.get(ext)
    try:
        if not mime:
            raise ValueError
        if mime.startswith("image"):
            with Image.open(BytesIO(raw), formats=["PNG", "JPEG"]) as img:
                if (
                    img.width * img.height > 16000000
                    or img.get_format_mimetype() != mime
                ):
                    raise ValueError
                img.verify()
        elif ext == "pdf":
            if not raw.startswith(b"%PDF-") or b"%%EOF" not in raw[-1024:]:
                raise ValueError
        elif "\0" in raw.decode("utf8"):
            raise ValueError
    except Exception:
        raise HTTPException(422, "Expected PNG, JPEG, PDF or UTF-8 log")
    uid = uuid4()
    digest = hashlib.sha256(raw).hexdigest()
    inline = HOSTED or len(raw) <= 262144
    db.execute(
        "INSERT INTO evidence(id,incident,uploader,filename,mime,bytes,sha256,content) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
        (
            uid,
            incident,
            user["id"],
            filename,
            mime,
            len(raw),
            digest,
            raw if inline else None,
        ),
    )
    audit(db, user, "Attached evidence", incident)
    if not inline:
        vault.mkdir(exist_ok=True, mode=0o700)
        with (vault / str(uid)).open("xb") as out:
            out.write(raw)
    return {"id": uid}


@router.get("/files/{id}")
def download(id: UUID, user=Depends(current), db=Depends(database)):
    row = db.execute("SELECT * FROM evidence WHERE id=%s", (id,)).fetchone()
    if not row:
        raise HTTPException(404)
    raw = row["content"] or (vault / str(id)).read_bytes()
    if hashlib.sha256(raw).hexdigest() != row["sha256"]:
        raise HTTPException(409, "Integrity mismatch")
    audit(db, user, "Retrieved evidence", row["incident"])
    return Response(
        raw,
        media_type=row["mime"],
        headers={
            "Content-Disposition": 'attachment; filename="' + row["filename"] + '"',
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "no-store",
        },
    )
