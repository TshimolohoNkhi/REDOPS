use serde_json::Value;
use sqlx::{PgPool, postgres::PgPoolOptions};

use crate::{
    core::Assessment,
    discovery::{HostDiscoveryRun, NetworkDiscoveryRun},
    execution::ScanRun,
};

/// Holds the shared connection pool for the PostgreSQL database.
#[derive(Clone)]
pub struct Storage {
    pool: PgPool,
}

impl Storage {
    /// Connects to PostgreSQL and creates the tables redOps needs.
    pub async fn connect(database_url: &str) -> Result<Self, String> {
        let pool = PgPoolOptions::new()
            .max_connections(5)
            .connect(database_url)
            .await
            .map_err(|error| format!("Could not connect to PostgreSQL: {error}"))?;

        // Keep the first schema small; we can add migrations as the data model grows.
        sqlx::query(
            "CREATE TABLE IF NOT EXISTS assessments (
                id TEXT PRIMARY KEY,
                payload JSONB NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )",
        )
        .execute(&pool)
        .await
        .map_err(|error| format!("Could not create assessments table: {error}"))?;

        sqlx::query(
            "CREATE TABLE IF NOT EXISTS scan_runs (
                id TEXT PRIMARY KEY,
                assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
                payload JSONB NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )",
        )
        .execute(&pool)
        .await
        .map_err(|error| format!("Could not create scan runs table: {error}"))?;

        sqlx::query(
            "CREATE TABLE IF NOT EXISTS discovery_runs (
                id TEXT PRIMARY KEY,
                assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
                payload JSONB NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )",
        )
        .execute(&pool)
        .await
        .map_err(|error| format!("Could not create discovery runs table: {error}"))?;

        sqlx::query(
            "CREATE TABLE IF NOT EXISTS network_discovery_runs (
                id TEXT PRIMARY KEY,
                assessment_id TEXT NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
                payload JSONB NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )",
        )
        .execute(&pool)
        .await
        .map_err(|error| format!("Could not create network discovery table: {error}"))?;

        Ok(Self { pool })
    }

    /// Saves an assessment so it stays available after redOps closes.
    pub async fn save_assessment(&self, assessment: &Assessment) -> Result<(), String> {
        let payload = serde_json::to_value(assessment).map_err(|error| error.to_string())?;
        sqlx::query(
            "INSERT INTO assessments (id, payload) VALUES ($1, $2)
             ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload",
        )
        .bind(&assessment.id)
        .bind(payload)
        .execute(&self.pool)
        .await
        .map_err(|error| error.to_string())?;
        Ok(())
    }

    /// Loads assessments, with the newest one first.
    pub async fn list_assessments(&self) -> Result<Vec<Assessment>, String> {
        let rows = sqlx::query_scalar::<_, Value>(
            "SELECT payload FROM assessments ORDER BY created_at DESC",
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|error| error.to_string())?;

        rows.into_iter()
            .map(|payload| serde_json::from_value(payload).map_err(|error| error.to_string()))
            .collect()
    }

    /// Finds one assessment so a scan request can only use its saved targets.
    pub async fn get_assessment(&self, id: &str) -> Result<Option<Assessment>, String> {
        let payload =
            sqlx::query_scalar::<_, Value>("SELECT payload FROM assessments WHERE id = $1")
                .bind(id)
                .fetch_optional(&self.pool)
                .await
                .map_err(|error| error.to_string())?;

        payload
            .map(|value| serde_json::from_value(value).map_err(|error| error.to_string()))
            .transpose()
    }

    /// Saves a check result so it can be reviewed later.
    pub async fn save_scan_run(&self, run: &ScanRun) -> Result<(), String> {
        let payload = serde_json::to_value(run).map_err(|error| error.to_string())?;
        sqlx::query("INSERT INTO scan_runs (id, assessment_id, payload) VALUES ($1, $2, $3)")
            .bind(&run.id)
            .bind(&run.assessment_id)
            .bind(payload)
            .execute(&self.pool)
            .await
            .map_err(|error| error.to_string())?;
        Ok(())
    }

    /// Loads an assessment's check history, newest first.
    pub async fn list_scan_runs(&self, assessment_id: &str) -> Result<Vec<ScanRun>, String> {
        let rows = sqlx::query_scalar::<_, Value>(
            "SELECT payload FROM scan_runs WHERE assessment_id = $1 ORDER BY created_at DESC",
        )
        .bind(assessment_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|error| error.to_string())?;

        rows.into_iter()
            .map(|payload| serde_json::from_value(payload).map_err(|error| error.to_string()))
            .collect()
    }

    /// Saves all port results from one bounded host-discovery run.
    pub async fn save_discovery_run(&self, run: &HostDiscoveryRun) -> Result<(), String> {
        let payload = serde_json::to_value(run).map_err(|error| error.to_string())?;
        sqlx::query("INSERT INTO discovery_runs (id, assessment_id, payload) VALUES ($1, $2, $3)")
            .bind(&run.id)
            .bind(&run.assessment_id)
            .bind(payload)
            .execute(&self.pool)
            .await
            .map_err(|error| error.to_string())?;
        Ok(())
    }

    /// Loads past host-discovery runs, with the newest run first.
    pub async fn list_discovery_runs(
        &self,
        assessment_id: &str,
    ) -> Result<Vec<HostDiscoveryRun>, String> {
        let rows = sqlx::query_scalar::<_, Value>(
            "SELECT payload FROM discovery_runs WHERE assessment_id = $1 ORDER BY created_at DESC",
        )
        .bind(assessment_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|error| error.to_string())?;

        rows.into_iter()
            .map(|payload| serde_json::from_value(payload).map_err(|error| error.to_string()))
            .collect()
    }

    /// Saves results from one confirmed network-range scan.
    pub async fn save_network_discovery_run(
        &self,
        run: &NetworkDiscoveryRun,
    ) -> Result<(), String> {
        let payload = serde_json::to_value(run).map_err(|error| error.to_string())?;
        sqlx::query(
            "INSERT INTO network_discovery_runs (id, assessment_id, payload) VALUES ($1, $2, $3)",
        )
        .bind(&run.id)
        .bind(&run.assessment_id)
        .bind(payload)
        .execute(&self.pool)
        .await
        .map_err(|error| error.to_string())?;
        Ok(())
    }

    /// Loads past network-range scans, newest first.
    pub async fn list_network_discovery_runs(
        &self,
        assessment_id: &str,
    ) -> Result<Vec<NetworkDiscoveryRun>, String> {
        let rows = sqlx::query_scalar::<_, Value>(
            "SELECT payload FROM network_discovery_runs WHERE assessment_id = $1 ORDER BY created_at DESC",
        )
        .bind(assessment_id)
        .fetch_all(&self.pool)
        .await
        .map_err(|error| error.to_string())?;

        rows.into_iter()
            .map(|payload| serde_json::from_value(payload).map_err(|error| error.to_string()))
            .collect()
    }
}
