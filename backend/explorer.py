from datetime import datetime, timezone
from time import perf_counter
from fastapi import APIRouter, Depends, HTTPException
from pydantic import AwareDatetime
from .auth import current, editor, database
from .core import ROOT

router = APIRouter(prefix="/api")
queries = {
    "Weekly comparison": """WITH weeks AS (
 SELECT date_trunc('week',occurred) AS week,count(*) incidents FROM incidents GROUP BY 1)
 SELECT week,incidents,incidents-lag(incidents) OVER (ORDER BY week) AS change
 FROM weeks ORDER BY week DESC""",
    "Relations": """SELECT category,username,count(*) AS incidents,
 count(*) FILTER(WHERE status IN ('Resolved','Closed')) AS finished
 FROM dashboard GROUP BY category,username ORDER BY incidents DESC""",
    "As of": """SELECT i.number, v.revision,v.snapshot->>'status' AS status,
 lower(v.valid) AS effective,lower(v.system_time) AS known
 FROM incident_versions v JOIN incidents i ON i.id=v.incident
 WHERE v.valid @> %(valid)s::timestamptz AND v.system_time @> %(known)s::timestamptz
 ORDER BY v.revision DESC,i.number DESC LIMIT 100""",
    "Nearest": """SELECT city,country,ST_Y(point) lat,ST_X(point) lng,
 round(ST_Distance(point::geography,ST_Point(74.36,31.52,4326)::geography)) AS metres
 FROM ip_locations ORDER BY point::geography <-> ST_Point(74.36,31.52,4326)::geography LIMIT 8""",
    "Regions": """SELECT r.name,l.city,ST_Y(point) lat,ST_X(point) lng,ST_Within(point,boundary) AS inside
 FROM geographic_regions r JOIN ip_locations l ON ST_Intersects(point,boundary)""",
    "Routes": """SELECT number,city,lat,lng,dest_lat,dest_lng,ST_AsText(route) AS path
 FROM dashboard WHERE route IS NOT NULL ORDER BY occurred DESC LIMIT 30""",
    "Tables": " UNION ALL ".join(
        f"SELECT '{name}' AS entity,count(*) AS records FROM {name}"
        for name in "roles users incidents incident_categories devices ip_locations geographic_regions security_events incident_versions incident_status_history evidence audit_logs sync_history".split()
    ),
}


@router.get("/explore")
def explore(
    name: str,
    valid: AwareDatetime | None = None,
    known: AwareDatetime | None = None,
    user=Depends(current),
    db=Depends(database),
):
    if name not in queries:
        raise HTTPException(404)
    now = datetime.now(timezone.utc)

    start = perf_counter()
    rows = db.execute(
        queries[name], dict(valid=valid or now, known=known or now)
    ).fetchall()
    return dict(
        rows=rows, sql=queries[name], ms=round((perf_counter() - start) * 1000, 3)
    )


@router.get("/benchmark")
def benchmark(user=Depends(editor), db=Depends(database)):
    db.execute("SET LOCAL statement_timeout='20s'")
    db.execute((ROOT / "db/benchmark.sql").read_text())
    query = "SELECT n FROM sample WHERE ST_DWithin(position,ST_Point(74.36,31.52,4326)::geography,250000)"
    rows = []
    for indexed in [False, True]:
        if indexed:
            db.execute("CREATE INDEX sample_gist ON sample USING gist(position)")
        sql = "EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) " + query
        db.execute(sql)
        plan = db.execute(sql).fetchone()["QUERY PLAN"][0]
        rows.append(
            dict(
                indexed=str(indexed),
                plan=plan["Plan"]["Node Type"],
                matches=plan["Plan"]["Actual Rows"],
                ms=plan["Execution Time"],
            )
        )
    return dict(rows=rows, sql=sql, ms=sum(r["ms"] for r in rows))
