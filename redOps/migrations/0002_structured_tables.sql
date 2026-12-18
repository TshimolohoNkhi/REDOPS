-- Replace the "one JSON blob per record" tables with linked tables, and move
-- every existing record across. This whole file runs as one transaction: if
-- anything below fails (including the row-count checks at the end), nothing
-- changes and redOps refuses to start.

-- 1. Set the old tables aside. They are kept (not deleted) so old data stays
--    recoverable; a later migration can drop them once everyone has upgraded.
ALTER TABLE assessments RENAME TO legacy_assessments;
ALTER TABLE scan_runs RENAME TO legacy_scan_runs;
ALTER TABLE discovery_runs RENAME TO legacy_discovery_runs;
ALTER TABLE network_discovery_runs RENAME TO legacy_network_discovery_runs;
ALTER INDEX IF EXISTS assessments_pkey RENAME TO legacy_assessments_pkey;
ALTER INDEX IF EXISTS scan_runs_pkey RENAME TO legacy_scan_runs_pkey;
ALTER INDEX IF EXISTS discovery_runs_pkey RENAME TO legacy_discovery_runs_pkey;
ALTER INDEX IF EXISTS network_discovery_runs_pkey RENAME TO legacy_network_discovery_runs_pkey;

-- 2. Assessments, their environments, and their targets.
CREATE TABLE assessments (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('draft', 'planned', 'completed')),
    authorization_confirmed BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE assessment_environments (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('development', 'staging')),
    scan_trigger TEXT NOT NULL CHECK (scan_trigger IN ('manual', 'onChange', 'onCommit', 'onPush', 'daily')),
    scan_profile TEXT NOT NULL CHECK (scan_profile IN ('focused', 'full')),
    -- An assessment has at most one Development and one Staging environment.
    UNIQUE (assessment_id, kind)
);

CREATE TABLE assessment_targets (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    environment_id BIGINT NOT NULL REFERENCES assessment_environments(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('localService', 'host', 'network')),
    address TEXT NOT NULL,
    port INTEGER CHECK (port BETWEEN 0 AND 65535),
    UNIQUE (environment_id, position)
);

-- 3. Single-port checks.
CREATE TABLE scan_runs (
    id TEXT PRIMARY KEY,
    assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    environment TEXT NOT NULL CHECK (environment IN ('development', 'staging')),
    target TEXT NOT NULL,
    port INTEGER NOT NULL CHECK (port BETWEEN 0 AND 65535),
    outcome TEXT NOT NULL CHECK (outcome IN ('open', 'closed', 'timedOut', 'unreachable')),
    duration_ms BIGINT NOT NULL,
    service_name TEXT,
    service_evidence TEXT,
    created_at TIMESTAMPTZ NOT NULL,
    CHECK ((service_name IS NULL) = (service_evidence IS NULL))
);
CREATE INDEX scan_runs_assessment_idx ON scan_runs (assessment_id, created_at DESC);

-- 4. Host discovery: one run, many port results.
CREATE TABLE discovery_runs (
    id TEXT PRIMARY KEY,
    assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    environment TEXT NOT NULL CHECK (environment IN ('development', 'staging')),
    target TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX discovery_runs_assessment_idx ON discovery_runs (assessment_id, created_at DESC);

CREATE TABLE discovery_port_results (
    run_id TEXT NOT NULL REFERENCES discovery_runs(id) ON DELETE CASCADE,
    port INTEGER NOT NULL CHECK (port BETWEEN 0 AND 65535),
    outcome TEXT NOT NULL CHECK (outcome IN ('open', 'closed', 'timedOut', 'unreachable')),
    duration_ms BIGINT NOT NULL,
    service_name TEXT,
    service_evidence TEXT,
    PRIMARY KEY (run_id, port),
    CHECK ((service_name IS NULL) = (service_evidence IS NULL))
);

-- 5. Network range scans: one run, many hosts, many port results per host.
CREATE TABLE network_discovery_runs (
    id TEXT PRIMARY KEY,
    assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
    environment TEXT NOT NULL CHECK (environment IN ('development', 'staging')),
    range_cidr TEXT NOT NULL,
    addresses_checked INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX network_discovery_runs_assessment_idx ON network_discovery_runs (assessment_id, created_at DESC);

CREATE TABLE network_hosts (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    run_id TEXT NOT NULL REFERENCES network_discovery_runs(id) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    address TEXT NOT NULL,
    responded BOOLEAN NOT NULL,
    UNIQUE (run_id, position)
);

CREATE TABLE network_host_ports (
    host_id BIGINT NOT NULL REFERENCES network_hosts(id) ON DELETE CASCADE,
    port INTEGER NOT NULL CHECK (port BETWEEN 0 AND 65535),
    outcome TEXT NOT NULL CHECK (outcome IN ('open', 'closed', 'timedOut', 'unreachable')),
    duration_ms BIGINT NOT NULL,
    service_name TEXT,
    service_evidence TEXT,
    PRIMARY KEY (host_id, port),
    CHECK ((service_name IS NULL) = (service_evidence IS NULL))
);

-- 6. Copy every existing record into the new tables.
INSERT INTO assessments (id, name, status, authorization_confirmed, created_at)
SELECT id, payload->>'name', payload->>'status',
       (payload->>'authorizationConfirmed')::boolean, created_at
FROM legacy_assessments;

INSERT INTO assessment_environments (assessment_id, position, kind, scan_trigger, scan_profile)
SELECT a.id, e.ord - 1, e.value->>'kind', e.value->>'trigger', e.value->>'profile'
FROM legacy_assessments a,
     jsonb_array_elements(a.payload->'environments') WITH ORDINALITY AS e(value, ord);

INSERT INTO assessment_targets (environment_id, position, kind, address, port)
SELECT env.id, t.ord - 1, t.value->>'kind', t.value->>'address', (t.value->>'port')::integer
FROM legacy_assessments a,
     jsonb_array_elements(a.payload->'environments') WITH ORDINALITY AS e(value, ord),
     jsonb_array_elements(e.value->'targets') WITH ORDINALITY AS t(value, ord),
     assessment_environments env
WHERE env.assessment_id = a.id AND env.kind = e.value->>'kind';

INSERT INTO scan_runs (id, assessment_id, environment, target, port, outcome, duration_ms,
                       service_name, service_evidence, created_at)
SELECT id, assessment_id, payload->>'environment', payload->>'target',
       (payload->>'port')::integer, payload->>'outcome', (payload->>'durationMs')::bigint,
       payload->'service'->>'name', payload->'service'->>'evidence',
       to_timestamp((payload->>'createdAt')::bigint)
FROM legacy_scan_runs;

INSERT INTO discovery_runs (id, assessment_id, environment, target, created_at)
SELECT id, assessment_id, payload->>'environment', payload->>'target',
       to_timestamp((payload->>'createdAt')::bigint)
FROM legacy_discovery_runs;

INSERT INTO discovery_port_results (run_id, port, outcome, duration_ms, service_name, service_evidence)
SELECT r.id, (p.value->>'port')::integer, p.value->>'outcome', (p.value->>'durationMs')::bigint,
       p.value->'service'->>'name', p.value->'service'->>'evidence'
FROM legacy_discovery_runs r, jsonb_array_elements(r.payload->'results') AS p(value);

INSERT INTO network_discovery_runs (id, assessment_id, environment, range_cidr, addresses_checked, created_at)
SELECT id, assessment_id, payload->>'environment', payload->>'range',
       (payload->>'addressesChecked')::integer, to_timestamp((payload->>'createdAt')::bigint)
FROM legacy_network_discovery_runs;

INSERT INTO network_hosts (run_id, position, address, responded)
SELECT r.id, h.ord - 1, h.value->>'address', (h.value->>'responded')::boolean
FROM legacy_network_discovery_runs r,
     jsonb_array_elements(r.payload->'hosts') WITH ORDINALITY AS h(value, ord);

INSERT INTO network_host_ports (host_id, port, outcome, duration_ms, service_name, service_evidence)
SELECT nh.id, (p.value->>'port')::integer, p.value->>'outcome', (p.value->>'durationMs')::bigint,
       p.value->'service'->>'name', p.value->'service'->>'evidence'
FROM legacy_network_discovery_runs r,
     jsonb_array_elements(r.payload->'hosts') WITH ORDINALITY AS h(value, ord),
     network_hosts nh,
     jsonb_array_elements(h.value->'results') AS p(value)
WHERE nh.run_id = r.id AND nh.position = h.ord - 1;

-- 7. Prove nothing was lost. If any count differs, raising an error rolls back
--    this entire migration and leaves the old tables exactly as they were.
DO $$
DECLARE
    expected BIGINT;
    actual BIGINT;
BEGIN
    SELECT count(*) INTO expected FROM legacy_assessments;
    SELECT count(*) INTO actual FROM assessments;
    IF expected <> actual THEN RAISE EXCEPTION 'assessments: expected %, copied %', expected, actual; END IF;

    SELECT coalesce(sum(jsonb_array_length(payload->'environments')), 0) INTO expected FROM legacy_assessments;
    SELECT count(*) INTO actual FROM assessment_environments;
    IF expected <> actual THEN RAISE EXCEPTION 'environments: expected %, copied %', expected, actual; END IF;

    SELECT coalesce(sum(jsonb_array_length(e.value->'targets')), 0) INTO expected
    FROM legacy_assessments a, jsonb_array_elements(a.payload->'environments') AS e(value);
    SELECT count(*) INTO actual FROM assessment_targets;
    IF expected <> actual THEN RAISE EXCEPTION 'targets: expected %, copied %', expected, actual; END IF;

    SELECT count(*) INTO expected FROM legacy_scan_runs;
    SELECT count(*) INTO actual FROM scan_runs;
    IF expected <> actual THEN RAISE EXCEPTION 'scan runs: expected %, copied %', expected, actual; END IF;

    SELECT count(*) INTO expected FROM legacy_discovery_runs;
    SELECT count(*) INTO actual FROM discovery_runs;
    IF expected <> actual THEN RAISE EXCEPTION 'discovery runs: expected %, copied %', expected, actual; END IF;

    SELECT coalesce(sum(jsonb_array_length(payload->'results')), 0) INTO expected FROM legacy_discovery_runs;
    SELECT count(*) INTO actual FROM discovery_port_results;
    IF expected <> actual THEN RAISE EXCEPTION 'discovery port results: expected %, copied %', expected, actual; END IF;

    SELECT count(*) INTO expected FROM legacy_network_discovery_runs;
    SELECT count(*) INTO actual FROM network_discovery_runs;
    IF expected <> actual THEN RAISE EXCEPTION 'network runs: expected %, copied %', expected, actual; END IF;

    SELECT coalesce(sum(jsonb_array_length(payload->'hosts')), 0) INTO expected FROM legacy_network_discovery_runs;
    SELECT count(*) INTO actual FROM network_hosts;
    IF expected <> actual THEN RAISE EXCEPTION 'network hosts: expected %, copied %', expected, actual; END IF;

    SELECT coalesce(sum(jsonb_array_length(h.value->'results')), 0) INTO expected
    FROM legacy_network_discovery_runs r, jsonb_array_elements(r.payload->'hosts') AS h(value);
    SELECT count(*) INTO actual FROM network_host_ports;
    IF expected <> actual THEN RAISE EXCEPTION 'network host ports: expected %, copied %', expected, actual; END IF;
END $$;
