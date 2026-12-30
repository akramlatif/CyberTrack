# Database viva notes

## Dictionary and dependencies

| Relation | Key and purpose |
|---|---|
| roles | Role name, referenced by users. |
| users | UUID, unique username, Argon2 hash, role. |
| dashboard_samples | Original seed incident UUIDs. Only untouched first revisions are visible to self-registered users. |
| signup_limits | Keyed hash of client address, window start and attempt count. Expired windows are removed during registration. |
| devices | Serial ID, lab host name and destination inet address. |
| incident_categories | Classification name shared by reports. |
| ip_locations | City and country, EPSG 4326 point, attribution and uncertainty. Synthetic assignments are independent of IP addresses. |
| geographic_regions | Named rectangular polygon windows, not administrative borders. |
| incidents | UUID, human number, inet source, origin and optional destination location keys, device, category, severity, state, analyst, occurrence, recording and revision. |
| incident_versions | Incident, revision and system interval identify a JSONB snapshot with a valid interval. |
| incident_status_history | Incident and revision identify a change and effective timestamp. |
| security_events | Sequence ID, incident, time, event description. |
| evidence | UUID, incident, uploader, name, media type, size, SHA-256, time and optional BYTEA. Larger files use the UUID under vault/. |
| audit_logs | Sequence ID, actor, action, time and optional incident. |
| sync_history | Operation UUID, actor, incident, result and time on the server. |
| sync_queue | Local SQLite operation UUID, payload, incident, queued time and state. Local sync_history records attempts. |

The design separates mutable identities, devices, site metadata and category labels from incident facts. The dashboard view joins those relations. The JSONB copy deliberately repeats incident attributes to reconstruct old versions. Current status also appears in the history for quick reads. A trigger keeps these writes in one transaction.

## Time

Use UTC for comparisons. The occurrence begins the initial valid interval. Recording begins the system interval. Intervals include their start and exclude their end. A delayed correction closes the former system belief and inserts a corrected pair of valid ranges. Changes must take effect after the most recent valid start and no later than now. This supports backdating the latest transition only.

    SELECT snapshot->>'status', valid, system_time
    FROM incident_versions
    WHERE valid @> now() AND system_time @> now()
    LIMIT 10;

## Geography and measurements

The dashboard view derives a line only for known endpoints. Points use longitude first. The map draws illustrative arcs for up to twelve recent pairs. Geographic distance is in metres. The city index covers geometry. The benchmark separately indexes geography so the indexed expression matches ST_DWithin. GiST organizes bounding regions hierarchically, allowing most candidates to be skipped before the exact test. The nearest demo orders by spherical distance and displays rounded spheroidal metres.

    SELECT city FROM ip_locations
    WHERE ST_DWithin(point::geography, ST_Point(74.36,31.52,4326)::geography, 250000);

On this Windows installation with PostgreSQL 17.6 and PostGIS 3.7.0, the API integration test measured a 250 km search around Lahore on the same 100,000 deterministic points. Each variant ran once to warm up before EXPLAIN ANALYZE. Index creation is excluded.

| Plan | Rows | Execution |
|---|---:|---:|
| Sequential scan | 33 | 453.823 ms |
| GiST bitmap heap scan | 33 | 0.329 ms |

These are single-run measurements. Hardware, cached pages and planner choices affect results. See db/benchmark.sql and backend/explorer.py for the generator and queries. Only the temporary table is indexed by the benchmark.

## Demonstration

1. Sign in as analyst and create a high severity report for Lahore with an example IP. Search by its title and click the marker.
2. Open Filters, choose Lahore as centre and set 5 km. Compare the country and severity totals. Clear filters.
3. Open an incident. Change status and review versions and events. In Historical timeline, leave the fields blank for now or set local valid and known times before and after a change. The demo shows up to 100 matching rows.
4. Attach a test image or UTF-8 log, download it and inspect the SHA-256 metadata in Evidence vault. Files over 256 KiB use disk. The upload limit is 5 MiB. Treat downloads as untrusted.
5. Stop the API and use reporter.py add. Restart the API, run sync twice and inspect Synchronization. For a conflict, queue a change at an old revision. Refresh the central record and submit a new operation after review.
6. In Database explorer choose Tables, Relations, Weekly comparison, Nearest, Regions, Routes and Benchmark. Click Run query for each. Compare counts and plan types. Review the audit log.
