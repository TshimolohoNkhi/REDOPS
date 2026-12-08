# ADR 0003: Use PostgreSQL for assessment data

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

The initial product plan proposed SQLite. The project owner uses PostgreSQL and wants assessment data and check history stored there.

## Decision

redOps will use PostgreSQL for assessment records and endpoint-check history. The Rust backend connects using `DATABASE_URL`; credentials stay in the developer's environment or an ignored local `.env` file, never in source code or the frontend.

The app creates its required tables when it connects. The PostgreSQL database itself must already exist.

## Consequences

- PostgreSQL must be running and reachable before the desktop app starts.
- Assessment data is kept in the configured PostgreSQL database, not in an embedded local database.
- Schema changes will need database migrations as the data model grows.
