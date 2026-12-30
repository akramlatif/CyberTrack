from datetime import datetime, timedelta, timezone
import os
import jwt
from fastapi import Depends, HTTPException, APIRouter
from fastapi.security import HTTPBearer
from argon2.exceptions import VerificationError
from pydantic import BaseModel, Field
from .core import connect, passwords

router = APIRouter(prefix="/api")
secret = os.environ["JWT_SECRET"]
if len(secret) < 32:
    raise RuntimeError("Generate a JWT_SECRET first")
bearer = HTTPBearer()


def database():
    with connect() as db:
        yield db


def audit(db, user, action, incident=None):
    db.execute(
        "INSERT INTO audit_logs(actor,action,incident) VALUES(%s,%s,%s)",
        (user["id"], action, incident),
    )


class Login(BaseModel):
    username: str = Field(pattern=r"^[a-zA-Z0-9_.-]{1,40}$")
    password: str = Field(min_length=1, max_length=150)


@router.post("/login")
def login(data: Login, db=Depends(database)):
    row = db.execute(
        "SELECT * FROM users WHERE username=%s", (data.username,)
    ).fetchone()
    try:
        if not row or not passwords.verify(row["password_hash"], data.password):
            raise VerificationError()
    except VerificationError:
        raise HTTPException(401, "Invalid login")
    audit(db, row, "Signed in")
    return {
        "token": jwt.encode(
            {
                "sub": str(row["id"]),
                "exp": datetime.now(timezone.utc) + timedelta(hours=2),
            },
            secret,
            algorithm="HS256",
        )
    }


def current(auth=Depends(bearer), db=Depends(database)):
    try:
        uid = jwt.decode(
            auth.credentials,
            secret,
            algorithms=["HS256"],
            options={"require": ["sub", "exp"]},
        )["sub"]
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Sign in again")
    user = db.execute(
        "SELECT id,username,role FROM users WHERE id=%s", (uid,)
    ).fetchone()
    if not user:
        raise HTTPException(401)
    return user


def editor(user=Depends(current)):
    if user["role"] == "Viewer":
        raise HTTPException(403, "Analyst access required")
    return user


def admin(user=Depends(current)):
    if user["role"] != "Administrator":
        raise HTTPException(403)
    return user


class Account(Login):
    role: str
    password: str = Field(min_length=12, max_length=150)


@router.get("/users")
def users(user=Depends(admin), db=Depends(database)):
    return db.execute("SELECT username,role FROM users ORDER BY username").fetchall()


@router.post("/users")
def create_account(data: Account, user=Depends(admin), db=Depends(database)):
    if data.role not in ["Viewer", "Security Analyst", "Administrator"]:
        raise HTTPException(422)
    if not db.execute(
        "INSERT INTO users(username,password_hash,role) VALUES(%s,%s,%s) ON CONFLICT DO NOTHING",
        (data.username, passwords.hash(data.password), data.role),
    ).rowcount:
        raise HTTPException(409, "Username in use")
    audit(db, user, "Created " + data.username)
    return {"ok": True}
