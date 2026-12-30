import random, os
from datetime import datetime, timezone, timedelta
from .core import ROOT, passwords, connect

cities = """Karachi,Pakistan,24.86,67.01
Lahore,Pakistan,31.52,74.36
Islamabad,Pakistan,33.69,73.04
Delhi,India,28.61,77.21
Mumbai,India,19.08,72.88
Dhaka,Bangladesh,23.81,90.41
Dubai,UAE,25.2,55.27
Tokyo,Japan,35.68,139.69
Singapore,Singapore,1.35,103.82
London,UK,51.51,-0.13
Paris,France,48.86,2.35
Berlin,Germany,52.52,13.4
Madrid,Spain,40.42,-3.7
Oslo,Norway,59.91,10.75
Istanbul,Turkey,41.01,28.98
Moscow,Russia,55.75,37.62
Beijing,China,39.9,116.4
Shanghai,China,31.23,121.47
Bangkok,Thailand,13.76,100.5
Jakarta,Indonesia,-6.21,106.85
Sydney,Australia,-33.87,151.21
Perth,Australia,-31.95,115.86
Auckland,New Zealand,-36.85,174.76
Cairo,Egypt,30.04,31.24
Nairobi,Kenya,-1.29,36.82
Lagos,Nigeria,6.52,3.38
Cape Town,South Africa,-33.92,18.42
New York,USA,40.71,-74.01
Chicago,USA,41.88,-87.63
San Francisco,USA,37.77,-122.42
Seattle,USA,47.61,-122.33
Dallas,USA,32.78,-96.8
Toronto,Canada,43.65,-79.38
Vancouver,Canada,49.28,-123.12
Mexico City,Mexico,19.43,-99.13
Bogotá,Colombia,4.71,-74.07
São Paulo,Brazil,-23.55,-46.63
Lima,Peru,-12.05,-77.04
Buenos Aires,Argentina,-34.6,-58.38
Seoul,South Korea,37.57,126.98"""


def enable_signup(db):
    if not db.execute("SELECT to_regclass('public.dashboard_samples') AS t").fetchone()[
        "t"
    ]:
        db.execute((ROOT / "db/signup.sql").read_text(encoding="utf8"))


def seed():
    rng = random.Random(731)
    now = datetime.now(timezone.utc).replace(microsecond=0)
    with connect(direct=True) as db:
        db.execute("SELECT pg_advisory_xact_lock(731)")
        if db.execute("SELECT to_regclass('public.incidents') AS t").fetchone()["t"]:
            enable_signup(db)
            return
        for name in ["schema", "history"]:
            db.execute((ROOT / "db" / f"{name}.sql").read_text(encoding="utf8"))
        for name, role in [
            ("admin", "Administrator"),
            ("analyst", "Security Analyst"),
            ("viewer", "Viewer"),
        ]:
            password = os.environ[name.upper() + "_PASSWORD"]
            if len(password) < 12:
                raise ValueError("Set passwords of at least 12 characters")
            db.execute(
                "INSERT INTO users(username,password_hash,role) VALUES (%s,%s,%s)",
                (name, passwords.hash(password), role),
            )
        for row in cities.splitlines():
            city, country, lat, lng = row.split(",")
            db.execute(
                "INSERT INTO ip_locations(city,country,point) VALUES (%s,%s,ST_SetSRID(ST_Point(%s,%s),4326))",
                (city, country, float(lng), float(lat)),
            )
        for i in range(1, 7):
            db.execute(
                "INSERT INTO devices(name,address) VALUES(%s,%s)",
                (f"LAB-{i:02}", f"203.0.113.{i}"),
            )
        analyst = db.execute(
            "SELECT id FROM users WHERE username='analyst'"
        ).fetchone()["id"]
        categories = [
            r["name"]
            for r in db.execute("SELECT name FROM incident_categories ORDER BY name")
        ]
        with db.cursor() as cur:
            rows = []
            for _ in range(1440):
                occurred = now - timedelta(seconds=rng.randint(90, 30 * 86400))
                place = rng.choice(list(range(1, 41)) + [1, 2, 3, 4, 10, 17, 28] * 2)
                category = rng.choices(categories, [12, 10, 22, 18, 30, 8])[0]
                device = rng.randint(1, 6)
                rows.append(
                    (
                        category + f" · LAB-{device:02}",
                        "Simulated training event",
                        f"198.51.100.{rng.randint(1, 254)}",
                        device,
                        place,
                        [10, 28, 9, 2, 12, 21][device - 1],
                        category,
                        rng.choices(
                            ["Critical", "High", "Medium", "Low"], [9, 24, 42, 25]
                        )[0],
                        rng.choice(
                            [
                                "Open",
                                "Under Investigation",
                                "Resolved",
                                "Resolved",
                                "Closed",
                            ]
                        ),
                        analyst,
                        occurred,
                        occurred + timedelta(seconds=25),
                    )
                )
            cur.executemany(
                "INSERT INTO incidents(title,description,src,device,origin,destination,category,severity,status,analyst,occurred,recorded) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                rows,
            )
        db.execute("ANALYZE incidents")
        enable_signup(db)


if __name__ == "__main__":
    seed()
