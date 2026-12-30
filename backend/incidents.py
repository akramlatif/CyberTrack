from uuid import UUID
from datetime import datetime, timezone
from typing import Literal
from ipaddress import IPv4Address, IPv4Network
from fastapi import Depends, HTTPException, APIRouter
from pydantic import BaseModel, Field, AwareDatetime
from .core import UPLOAD_MIB
from .auth import current, signed_in, DASHBOARD_ROLE, editor, database, audit

router = APIRouter(prefix="/api")
State = Literal["Open", "Under Investigation", "Resolved", "Closed"]


class Report(BaseModel):
    operation: UUID
    title: str = Field(min_length=1, max_length=140)
    description: str = Field(max_length=3000, default="")
    category: str
    severity: Literal["Critical", "High", "Medium", "Low"]
    origin: int
    device: int
    src: IPv4Address
    occurred: AwareDatetime


class Change(BaseModel):
    operation: UUID
    revision: int = Field(ge=1)
    status: State
    description: str = Field(max_length=3000)
    effective: AwareDatetime | None = None


def replay(db, user, op):
    db.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (str(op),))
    previous = db.execute(
        "SELECT incident,result,actor FROM sync_history WHERE operation=%s", (op,)
    ).fetchone()
    if previous and previous["actor"] != user["id"]:
        raise HTTPException(409)
    return previous


def record(db, user, op, id, result):
    db.execute(
        "INSERT INTO sync_history(operation,actor,incident,result) VALUES (%s,%s,%s,%s)",
        (op, user["id"], id, result),
    )
    audit(db, user, result, id)
    return {"incident": id, "result": result}


@router.get("/dashboard")
def dashboard(
    region: str = "",
    center: int = 0,
    km: int = 500,
    user=Depends(signed_in),
    db=Depends(database),
):
    if not 1 <= km <= 20000:
        raise HTTPException(422)
    query = """SELECT id,number,title,ip,target,host,username,category,severity,status,city,country,
      origin,lat,lng,dest_lat,dest_lng,occurred,recorded,revision FROM dashboard WHERE true"""
    if user["role"] == DASHBOARD_ROLE:
        query += " AND revision=1 AND id IN (SELECT incident FROM dashboard_samples)"
    args = []
    if region:
        query += " AND ST_Intersects(geo::geometry,(SELECT boundary FROM geographic_regions WHERE name=%s))"
        args.append(region)
    if center:
        query += " AND ST_DWithin(geo,(SELECT point::geography FROM ip_locations WHERE id=%s),%s)"
        args.extend([center, km * 1000])
    return dict(
        user=user,
        rows=db.execute(query + " ORDER BY occurred DESC", args).fetchall(),
        cities=db.execute(
            "SELECT id,city,country,ST_Y(point) lat,ST_X(point) lng FROM ip_locations ORDER BY city"
        ).fetchall(),
        devices=db.execute(
            "SELECT id,name,host(address) ip FROM devices ORDER BY id"
        ).fetchall(),
        categories=[
            r["name"]
            for r in db.execute("SELECT name FROM incident_categories ORDER BY name")
        ],
        regions=[r["name"] for r in db.execute("SELECT name FROM geographic_regions")],
        uploadMiB=UPLOAD_MIB,
        version=db.execute("SELECT postgis_lib_version() AS v").fetchone()["v"],
        last=db.execute(
            "SELECT max(at) AS t FROM sync_history WHERE actor=%s", (user["id"],)
        ).fetchone()["t"],
    )


@router.post("/incidents")
def create(data: Report, user=Depends(editor), db=Depends(database)):
    if prior := replay(db, user, data.operation):
        return prior
    if (
        data.occurred > datetime.now(timezone.utc)
        or not data.title.strip()
        or not any(
            data.src in IPv4Network(n + "/24")
            for n in ["192.0.2.0", "198.51.100.0", "203.0.113.0"]
        )
    ):
        raise HTTPException(422, "Use a past event and an example IP")
    row = db.execute(
        """INSERT INTO incidents(title,description,category,severity,origin,device,src,occurred,analyst)
       VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s) RETURNING id""",
        (
            data.title,
            data.description,
            data.category,
            data.severity,
            data.origin,
            data.device,
            data.src,
            data.occurred,
            user["id"],
        ),
    ).fetchone()
    return record(db, user, data.operation, row["id"], "Created")


@router.patch("/incidents/{id}")
def update(id: UUID, data: Change, user=Depends(editor), db=Depends(database)):
    if prior := replay(db, user, data.operation):
        return prior
    row = db.execute(
        "SELECT revision FROM incidents WHERE id=%s FOR UPDATE", (id,)
    ).fetchone()
    if not row:
        raise HTTPException(404)
    if data.revision != row["revision"]:
        return record(db, user, data.operation, id, "Conflict")
    if data.effective:
        start = db.execute(
            "SELECT max(effective) t FROM incident_status_history WHERE incident=%s",
            (id,),
        ).fetchone()["t"]
        latest = db.execute(
            "SELECT lower(valid) t FROM incident_versions WHERE incident=%s AND upper_inf(valid) AND upper_inf(system_time)",
            (id,),
        ).fetchone()["t"]
        if not max(start, latest) < data.effective <= datetime.now(timezone.utc):
            raise HTTPException(
                422, "Choose a time after the current version began and before now"
            )
        db.execute(
            "SELECT set_config('app.effective',%s,true)", (data.effective.isoformat(),)
        )
    db.execute(
        "UPDATE incidents SET revision=revision+1,status=%s,description=%s,analyst=%s WHERE id=%s",
        (data.status, data.description, user["id"], id),
    )
    return record(db, user, data.operation, id, "Updated")


@router.get("/incidents/{id}")
def detail(id: UUID, user=Depends(signed_in), db=Depends(database)):
    if user["role"] == DASHBOARD_ROLE:
        sample = db.execute(
            """SELECT description,source,uncertainty FROM dashboard
            JOIN dashboard_samples ON incident=id WHERE id=%s AND revision=1""",
            (id,),
        ).fetchone()
        if not sample:
            raise HTTPException(404)
        return sample
    row = db.execute(
        "SELECT description,source,uncertainty FROM dashboard WHERE id=%s", (id,)
    ).fetchone()
    if not row:
        raise HTTPException(404)
    return dict(
        **row,
        versions=db.execute(
            """SELECT revision,lower(valid) AS effective,lower(system_time) AS recorded,
        snapshot->>'status' status,snapshot->>'description' description FROM incident_versions
        WHERE incident=%s AND upper_inf(system_time) ORDER BY revision DESC""",
            (id,),
        ).fetchall(),
        logs=db.execute(
            "SELECT at,message FROM security_events WHERE incident=%s ORDER BY at DESC",
            (id,),
        ).fetchall(),
        files=db.execute(
            "SELECT id,filename,bytes,mime,sha256,at FROM evidence WHERE incident=%s",
            (id,),
        ).fetchall(),
    )


@router.get("/activity")
def activity(user=Depends(current), db=Depends(database)):
    return dict(
        logs=db.execute(
            "SELECT e.at,i.number,e.message,i.title FROM security_events e JOIN incidents i ON i.id=e.incident ORDER BY e.at DESC LIMIT 150"
        ).fetchall(),
        audit=db.execute(
            "SELECT at,username,action FROM audit_logs JOIN users ON actor=users.id ORDER BY at DESC LIMIT 100"
        ).fetchall(),
        history=db.execute(
            "SELECT at,operation,result,incident FROM sync_history WHERE actor=%s ORDER BY at DESC LIMIT 100",
            (user["id"],),
        ).fetchall(),
    )
