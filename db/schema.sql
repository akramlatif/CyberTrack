CREATE EXTENSION IF NOT EXISTS postgis;
CREATE TABLE roles (name text PRIMARY KEY);
INSERT INTO roles VALUES ('Administrator'),('Security Analyst'),('Viewer');
CREATE TABLE users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), username text UNIQUE NOT NULL,
 password_hash text NOT NULL, role text REFERENCES roles NOT NULL
);
CREATE TABLE devices (id serial PRIMARY KEY, name text UNIQUE NOT NULL, address inet NOT NULL);
CREATE TABLE incident_categories (name text PRIMARY KEY);
INSERT INTO incident_categories VALUES ('Phishing'),('Malware'),('Failed authentication'),
 ('Network anomaly'),('Suspicious login'),('Firewall alert');
CREATE TABLE ip_locations (
 id serial PRIMARY KEY, city text NOT NULL, country text NOT NULL,
 point geometry(Point,4326) NOT NULL, source text NOT NULL DEFAULT 'Synthetic city centre',
 uncertainty text NOT NULL DEFAULT 'Illustrative only', UNIQUE(city,country)
);
CREATE INDEX city_gist ON ip_locations USING gist(point);
CREATE TABLE geographic_regions (name text PRIMARY KEY, boundary geometry(Polygon,4326) NOT NULL);
INSERT INTO geographic_regions VALUES
 ('South Asia window',ST_MakeEnvelope(60,5,95,38,4326)),
 ('Europe window',ST_MakeEnvelope(-12,36,36,65,4326)),
 ('North America window',ST_MakeEnvelope(-130,20,-65,60,4326));
CREATE TYPE incident_state AS ENUM ('Open','Under Investigation','Resolved','Closed');
CREATE TABLE incidents (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), number serial UNIQUE NOT NULL,
 title text NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 140), description text NOT NULL,
 src inet NOT NULL, device int NOT NULL REFERENCES devices,
 origin int NOT NULL REFERENCES ip_locations, destination int REFERENCES ip_locations,
 category text NOT NULL REFERENCES incident_categories,
 severity text NOT NULL CHECK(severity IN ('Critical','High','Medium','Low')),
 status incident_state NOT NULL DEFAULT 'Open', analyst uuid NOT NULL REFERENCES users,
 occurred timestamptz NOT NULL, recorded timestamptz NOT NULL DEFAULT clock_timestamp(),
 revision int NOT NULL DEFAULT 1, CHECK(occurred<=recorded)
);
CREATE INDEX recent ON incidents(occurred DESC);
CREATE INDEX by_origin ON incidents(origin);
CREATE TABLE security_events (
 id bigserial PRIMARY KEY, incident uuid REFERENCES incidents NOT NULL,
 at timestamptz NOT NULL DEFAULT clock_timestamp(), message text NOT NULL
);
CREATE TABLE audit_logs (
 id bigserial PRIMARY KEY, actor uuid REFERENCES users NOT NULL, action text NOT NULL,
 at timestamptz NOT NULL DEFAULT clock_timestamp(), incident uuid REFERENCES incidents
);
CREATE TABLE evidence (
 id uuid PRIMARY KEY, incident uuid REFERENCES incidents NOT NULL, uploader uuid REFERENCES users NOT NULL,
 filename text NOT NULL, mime text NOT NULL, bytes int NOT NULL CHECK(bytes BETWEEN 1 AND 5242880),
 sha256 char(64) NOT NULL, content bytea, at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE sync_history (
 operation uuid PRIMARY KEY, actor uuid REFERENCES users NOT NULL, incident uuid REFERENCES incidents NOT NULL,
 result text NOT NULL, at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE VIEW dashboard AS
 SELECT i.*,host(i.src) AS ip, d.name AS host, host(d.address) AS target,u.username,
 l.city,l.country,l.source,l.uncertainty,ST_X(l.point) AS lng,ST_Y(l.point) AS lat,
 ST_X(t.point) AS dest_lng, ST_Y(t.point) AS dest_lat,
 ST_MakeLine(l.point,t.point) AS route,l.point::geography AS geo
 FROM incidents i JOIN ip_locations l ON i.origin=l.id LEFT JOIN ip_locations t ON i.destination=t.id
 JOIN devices d ON d.id=i.device JOIN users u ON u.id=i.analyst;
