CREATE TABLE incident_versions (
 incident uuid NOT NULL REFERENCES incidents, revision int NOT NULL, snapshot jsonb NOT NULL,
 valid tstzrange NOT NULL, system_time tstzrange NOT NULL,
 PRIMARY KEY(incident,revision,system_time)
);
CREATE INDEX versions_at ON incident_versions USING gist(valid,system_time);
CREATE TABLE incident_status_history (
 incident uuid NOT NULL REFERENCES incidents, revision int NOT NULL, status incident_state NOT NULL,
 effective timestamptz NOT NULL, PRIMARY KEY(incident,revision)
);
CREATE FUNCTION keep_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
 stamp timestamptz := clock_timestamp();
 effective_at timestamptz := stamp;
 prior incident_versions;
BEGIN
 IF TG_OP='INSERT' THEN
   effective_at:=NEW.occurred;
   stamp:=NEW.recorded;
 ELSE
   IF NEW.revision<>OLD.revision+1 THEN RAISE EXCEPTION 'Revision must advance'; END IF;
   effective_at:=coalesce(nullif(current_setting('app.effective',true),'')::timestamptz,stamp);
   UPDATE incident_versions SET system_time=tstzrange(lower(system_time),stamp)
     WHERE incident=NEW.id AND upper_inf(system_time) AND upper_inf(valid)
     RETURNING * INTO STRICT prior;
   IF effective_at<=lower(prior.valid) OR effective_at>stamp THEN RAISE EXCEPTION 'Invalid effective time'; END IF;
   INSERT INTO incident_versions VALUES(NEW.id,OLD.revision,prior.snapshot,
     tstzrange(lower(prior.valid),effective_at),tstzrange(stamp,NULL));
 END IF;
 INSERT INTO incident_versions VALUES(NEW.id,NEW.revision,to_jsonb(NEW),
   tstzrange(effective_at,NULL),tstzrange(stamp,NULL));
 IF TG_OP='INSERT' OR NEW.status<>OLD.status THEN
   INSERT INTO incident_status_history VALUES(NEW.id,NEW.revision,NEW.status,effective_at);
 END IF;
 INSERT INTO security_events(incident,at,message) VALUES(NEW.id,stamp,
   CASE WHEN TG_OP='INSERT' THEN 'Recorded' ELSE 'Updated' END || ' · ' || NEW.status);
 RETURN NEW;
END $$;
CREATE TRIGGER version_incident AFTER INSERT OR UPDATE ON incidents
 FOR EACH ROW EXECUTE FUNCTION keep_history();
