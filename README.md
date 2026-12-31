# CyberTrack

**[Open CyberTrack on Vercel](https://cybertrack-lilac.vercel.app/)** · [Hosted API documentation](https://cybertrack-lilac.vercel.app/docs)

Open the dashboard and select **Sign up**. Choose a username of 3–40 letters, numbers, dots, underscores or hyphens and a password of at least 12 characters. Confirm your password and select **Create account**, then sign in. New usernames are stored in lowercase.

Dashboard Viewers can explore the original synthetic incidents, filter the map, review analytics and export sample reports. New reports, edited incidents, evidence, account records and workspace logs stay private. Contact an administrator for workspace access. The hosted app uses a separate Neon PostgreSQL database with PostGIS. Local accounts and offline reports stay separate.

A local geospatial incident lab for Advanced Database Systems. All incidents are synthetic. No threat feeds, external tile requests or live IP lookups are used.

![Synthetic CyberTrack overview](docs/overview.png)

[Sign-up screen](docs/signup.png) · [Mobile view](docs/mobile.png) · [Architecture and ER diagram](docs/design.md) · [Dictionary, queries, benchmark and demonstration](docs/database.md)

## Vercel deployment

Deploy from the repository root. The production build serves the React dashboard from web/dist and routes API requests to api/index.py. Connect Neon with DATABASE_URL and DATABASE_URL_UNPOOLED. Set JWT_SECRET, ADMIN_PASSWORD, ANALYST_PASSWORD and VIEWER_PASSWORD as private production variables. Use separate random values of at least 32 characters each. The first login or sign-up request initializes an empty database with synthetic records. Changing environment values later does not reset account passwords.

Hosted evidence is stored in PostgreSQL with a 4 MiB file limit. The local version supports 5 MiB and stores large files under vault/. Use only synthetic training data on both installations.

## Start an existing Windows installation

From PowerShell in the project directory run `.\.venv\Scripts\python.exe start.py`. Open http://127.0.0.1:8000/ and sign in as **analyst** with the value of **ANALYST_PASSWORD** in the local .env file. Admin and viewer are separate accounts named admin and viewer. Keep .env private. The optional Windows test cluster uses a temporary Q: mapping of the project directory to avoid Unicode problems with native database tools. It listens on localhost port 55432 and stays running when the API stops.

## Fresh installation with Docker Compose

Install Python 3 and Docker with Linux containers. Use an empty local database volume on first launch.

```powershell
py -3 configure.py
docker compose up --build
```

Open the same URL. Run configure.py once only. It generates unique random values and refuses to overwrite an existing .env. The first seed creates the accounts and database in a transaction. Editing a password in .env later does not change an existing account. Compose and native installs use separate databases. Stop the native app before using the same port. Stop containers with `docker compose down`. Preserve both volumes for evidence recovery.

## Fresh Windows setup without Docker

1. Install Python 3.14, Node 24 or 25, PostgreSQL 17 and PostGIS 3.5 or newer for that PostgreSQL version. Use a local development database. Do not expose it to other machines.
2. Run `py -3 configure.py`. Create a dedicated local PostgreSQL login and a database named cybertrack owned by that login. As database administrator, connect to cybertrack and run `CREATE EXTENSION IF NOT EXISTS postgis;`. Set DATABASE_URL in .env to the login, password, host, port and database. URL-encode credentials where needed. The template uses port 55432.
3. In the project directory run the commands below. Downloading dependencies needs internet access. After setup, the dashboard works without internet while the API and database are running.

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
npm.cmd --prefix web ci
npm.cmd --prefix web run build
.\.venv\Scripts\python.exe start.py
```

The initial schema and temporal trigger live in db/. The seed uses random seed 731, 40 cities and 1,440 events relative to first launch. UUIDs and absolute timestamps vary. The seed skips an existing incidents table. Future schema changes require explicit migrations.

## API and browser

FastAPI serves interactive API documentation at http://127.0.0.1:8000/docs. POST /api/login accepts username and password as JSON. Use the returned token with the Bearer scheme. Sessions expire after two hours. The UI stores the token in session storage. For hot reload, run `npm.cmd --prefix web run dev` alongside the API.

- Dashboard and map use the same filtered incident rows. The city marker color is the latest matching incident's severity. Clusters show totals. Drag the globe or use the arrow keys to rotate it. Select a glowing city to open matching incidents. Play starts automatic rotation. The route switch controls illustrative paths from origin to destination. Choose Flat map for clusters. Map boundaries come from Natural Earth via world-atlas and TopoJSON.
- Security incidents supports CSV and browser Print / Save as PDF. New reports use a city from the lab list and an example address from 192.0.2.0/24, 198.51.100.0/24 or 203.0.113.0/24.
- Analysts and administrators can edit status and notes, attach evidence and run benchmarks. Viewers have read access, including evidence downloads. Administrators can add accounts. Settings controls motion on the current browser.

## Offline reporting

Run the following with the project virtual environment. The command-line reporter works independently of the mobile-friendly online UI.

```powershell
.\.venv\Scripts\python.exe reporter.py add
.\.venv\Scripts\python.exe reporter.py status
.\.venv\Scripts\python.exe reporter.py sync
```

The add command creates a synthetic Lahore phishing report. Use change for an existing UUID and expected version. The local database lives under ~/.cybertrack/lab.sqlite. Use one OS profile per reporter. No password or token is persisted by the reporter. SQLite contains plaintext training data, so use synthetic examples only. Retry sync after connection loss with the same account. A unique operation ID protects against duplicate delivery. Stale edits are recorded as conflicts and never overwrite newer data. Review the current version before queuing a replacement.

## Verification

Use a seeded test installation with its original .env. The API tests roll back test records. PostgreSQL sequences may still advance. Browser tests require Chrome, use the analyst account and refresh the screenshots with the current synthetic dataset.

```powershell
.\.venv\Scripts\python.exe -m pytest -q
npm.cmd --prefix web run build
node web/browser.cjs
npm.cmd --prefix web run format
```

Run `node web/signup.cjs` against a local test installation to verify registration through logout. It creates one random dashboard account. The signup endpoint allows ten attempts per client address per ten minutes. Start existing installations with start.py or run `python -m backend.seed` to apply the registration schema without reseeding incidents.

Use Ruff for Python formatting with `ruff format backend tests *.py`. This is a teaching application. It returns the lab dataset to the browser for interactive filtering. It has no malware inspection service, live telemetry, arbitrary SQL console or production deployment hardening.
