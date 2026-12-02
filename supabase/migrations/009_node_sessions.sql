BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'osab_session_runtime') THEN
    CREATE ROLE osab_session_runtime NOLOGIN NOINHERIT NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

CREATE SCHEMA IF NOT EXISTS osab_private;
REVOKE ALL ON SCHEMA osab_private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS osab_private.web_sessions (
  sid text PRIMARY KEY,
  sess json NOT NULL,
  expire timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS web_sessions_expire_idx
  ON osab_private.web_sessions (expire);

REVOKE ALL ON TABLE osab_private.web_sessions FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA osab_private TO osab_session_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON TABLE osab_private.web_sessions TO osab_session_runtime;

ALTER TABLE osab_private.web_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS osab_session_runtime_access
  ON osab_private.web_sessions;

CREATE POLICY osab_session_runtime_access
  ON osab_private.web_sessions
  FOR ALL
  TO osab_session_runtime
  USING (true)
  WITH CHECK (true);
COMMIT;
