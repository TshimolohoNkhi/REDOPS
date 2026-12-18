-- Each run now records exactly what was approved: the saved target, the exact
-- IP addresses it could connect to, and the limits that applied.
--
-- This stays JSON on purpose: it is a self-contained snapshot, written once and
-- never queried by field, and it carries its own "version" so the shape can
-- change later without another migration. Runs saved before this existed have
-- no record of their scope, so the column is empty (NULL) for them.

ALTER TABLE scan_runs ADD COLUMN approved_scope JSONB;
ALTER TABLE discovery_runs ADD COLUMN approved_scope JSONB;
ALTER TABLE network_discovery_runs ADD COLUMN approved_scope JSONB;
