CREATE TEMP TABLE sample ON COMMIT DROP AS
 SELECT n,ST_SetSRID(ST_MakePoint(mod(n*7919::bigint,360000)/1000.0-180,
 mod(n*4391::bigint,160000)/1000.0-80),4326)::geography AS position
 FROM generate_series(1,100000) n;
ANALYZE sample;
