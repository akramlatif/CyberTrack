# CyberTrack lab design

```mermaid
flowchart LR
    Browser[React / Leaflet] -->|JWT + JSON| API[FastAPI]
    Phone[Offline reporter] --> SQLite
    SQLite -->|Retry with operation ID| API
    API --> PG[(PostgreSQL + PostGIS)]
    API --> Files[Private evidence directory]
```

```mermaid
erDiagram
    roles ||--o{ users : grants
    users ||--o{ incidents : assigned
    devices ||--o{ incidents : receives
    incident_categories ||--o{ incidents : classifies
    ip_locations ||--o{ incidents : source
    ip_locations o|--o{ incidents : destination
    incidents ||--|{ incident_versions : versions
    incidents ||--|{ incident_status_history : transitions
    incidents ||--o{ security_events : observations
    incidents ||--o{ evidence : artifacts
    users ||--o{ evidence : uploaded
    users ||--o{ audit_logs : actions
    users ||--o{ sync_history : submitted
    sync_queue ||--o{ sync_history : retries
```

The queue-to-history link is logical across databases. Geographic regions join locations by shape.

## Build order

1. Define relational keys, version intervals and spatial indexes in db/. Seed synthetic events.
2. Put authorization, parameterized queries and atomic changes in backend/.
3. Render the same filtered records in web/ for the map, charts and detail panels.
4. Demonstrate evidence storage, point-in-time reads and isolated spatial benchmarks.
5. Queue writes locally in SQLite and reconcile by operation ID and expected revision.
6. Exercise the workflows in tests/ and record setup, measurements and viva notes in docs/.
