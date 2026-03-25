-- Create a read-only Postgres role for Directus admin UI.
-- Directus needs SELECT on all tables; writes go through HUB, not Directus.

CREATE ROLE directus_reader LOGIN PASSWORD 'CHANGE_ME';

-- Grant read access to all schemas
GRANT USAGE ON SCHEMA core, hub, registry, agents, memory, aep, cns, ops TO directus_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA core TO directus_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA hub TO directus_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA registry TO directus_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA agents TO directus_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA memory TO directus_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA aep TO directus_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA cns TO directus_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA ops TO directus_reader;

-- Directus needs its own schema for internal tables (migrations, settings, etc.)
CREATE SCHEMA IF NOT EXISTS directus;
GRANT ALL ON SCHEMA directus TO directus_reader;
GRANT ALL ON ALL TABLES IN SCHEMA directus TO directus_reader;
GRANT ALL ON ALL SEQUENCES IN SCHEMA directus TO directus_reader;

-- Auto-grant SELECT on future tables
ALTER DEFAULT PRIVILEGES IN SCHEMA core GRANT SELECT ON TABLES TO directus_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA hub GRANT SELECT ON TABLES TO directus_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA registry GRANT SELECT ON TABLES TO directus_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA agents GRANT SELECT ON TABLES TO directus_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA memory GRANT SELECT ON TABLES TO directus_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA aep GRANT SELECT ON TABLES TO directus_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA cns GRANT SELECT ON TABLES TO directus_reader;
ALTER DEFAULT PRIVILEGES IN SCHEMA ops GRANT SELECT ON TABLES TO directus_reader;
