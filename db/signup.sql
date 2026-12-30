-- Executed once under the seed transaction's advisory lock.
INSERT INTO roles(name) VALUES ('Dashboard Viewer') ON CONFLICT DO NOTHING;
CREATE TABLE signup_limits (
    client_hash text PRIMARY KEY,
    started timestamptz NOT NULL DEFAULT now(),
    attempts integer NOT NULL DEFAULT 1
);
CREATE TABLE dashboard_samples (
    incident uuid PRIMARY KEY REFERENCES incidents ON DELETE CASCADE
);
-- Only include untouched records from the initial deterministic seed.
INSERT INTO dashboard_samples
SELECT id FROM dashboard
WHERE number BETWEEN 1 AND 1440 AND revision=1
  AND description='Simulated training event'
  AND title=category || ' · ' || host
  AND src <<= '198.51.100.0/24'::inet
  AND recorded=occurred+interval '25 seconds';
