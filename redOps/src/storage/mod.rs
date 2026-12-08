use std::{path::Path, sync::Mutex, time::{SystemTime, UNIX_EPOCH}};

use rusqlite::{Connection, params};

use crate::{core::Assessment, execution::ScanRun};

/// Keeps assessments and scan results in a local SQLite database.
pub struct Storage {
    connection: Mutex<Connection>,
}

impl Storage {
    /// Opens the database and creates its tables the first time the app runs.
    pub fn open(path: impl AsRef<Path>) -> Result<Self, String> {
        let connection = Connection::open(path).map_err(|error| error.to_string())?;
        connection.execute_batch(
            "PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS assessments (
                 id TEXT PRIMARY KEY NOT NULL,
                 payload TEXT NOT NULL,
                 created_at INTEGER NOT NULL
             );
             CREATE TABLE IF NOT EXISTS scan_runs (
                 id TEXT PRIMARY KEY NOT NULL,
                 assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
                 payload TEXT NOT NULL,
                 created_at INTEGER NOT NULL
             );",
        ).map_err(|error| error.to_string())?;

        Ok(Self { connection: Mutex::new(connection) })
    }

    /// Saves an assessment so it is still there after the app closes.
    pub fn save_assessment(&self, assessment: &Assessment) -> Result<(), String> {
        let payload = serde_json::to_string(assessment).map_err(|error| error.to_string())?;
        let connection = self.connection.lock().map_err(|_| "Database is unavailable".to_string())?;
        connection.execute(
            "INSERT INTO assessments (id, payload, created_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(id) DO UPDATE SET payload = excluded.payload",
            params![assessment.id, payload, now_seconds()],
        ).map_err(|error| error.to_string())?;
        Ok(())
    }

    /// Loads every saved assessment, newest first.
    pub fn list_assessments(&self) -> Result<Vec<Assessment>, String> {
        let connection = self.connection.lock().map_err(|_| "Database is unavailable".to_string())?;
        let mut statement = connection.prepare(
            "SELECT payload FROM assessments ORDER BY created_at DESC",
        ).map_err(|error| error.to_string())?;
        let payloads = statement.query_map([], |row| row.get::<_, String>(0))
            .map_err(|error| error.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| error.to_string())?;
        payloads.into_iter()
            .map(|payload| serde_json::from_str(&payload).map_err(|error| error.to_string()))
            .collect()
    }

    /// Finds one assessment by its ID.
    pub fn get_assessment(&self, id: &str) -> Result<Option<Assessment>, String> {
        let connection = self.connection.lock().map_err(|_| "Database is unavailable".to_string())?;
        let payload = connection.query_row(
            "SELECT payload FROM assessments WHERE id = ?1",
            [id],
            |row| row.get::<_, String>(0),
        ).optional().map_err(|error| error.to_string())?;
        payload.map(|json| serde_json::from_str(&json).map_err(|error| error.to_string())).transpose()
    }

    /// Saves one result so it can be reviewed later.
    pub fn save_scan_run(&self, run: &ScanRun) -> Result<(), String> {
        let payload = serde_json::to_string(run).map_err(|error| error.to_string())?;
        let connection = self.connection.lock().map_err(|_| "Database is unavailable".to_string())?;
        connection.execute(
            "INSERT INTO scan_runs (id, assessment_id, payload, created_at) VALUES (?1, ?2, ?3, ?4)",
            params![run.id, run.assessment_id, payload, run.created_at],
        ).map_err(|error| error.to_string())?;
        Ok(())
    }

    /// Loads the saved results for one assessment, newest first.
    pub fn list_scan_runs(&self, assessment_id: &str) -> Result<Vec<ScanRun>, String> {
        let connection = self.connection.lock().map_err(|_| "Database is unavailable".to_string())?;
        let mut statement = connection.prepare(
            "SELECT payload FROM scan_runs WHERE assessment_id = ?1 ORDER BY created_at DESC",
        ).map_err(|error| error.to_string())?;
        let payloads = statement.query_map([assessment_id], |row| row.get::<_, String>(0))
            .map_err(|error| error.to_string())?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| error.to_string())?;
        payloads.into_iter()
            .map(|payload| serde_json::from_str(&payload).map_err(|error| error.to_string()))
            .collect()
    }
}

/// Uses Unix time so saved runs sort consistently across app restarts.
fn now_seconds() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs() as i64
}

use rusqlite::OptionalExtension;
