use std::collections::HashSet;

use serde::{Deserialize, Serialize};

// An assessment is a project that can contain more than one environment.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Assessment {
    pub id: String,
    pub name: String,
    pub environments: Vec<AssessmentEnvironment>,
    pub status: AssessmentStatus,
    pub authorization_confirmed: bool,
}

// An environment keeps its own targets and scan preferences.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssessmentEnvironment {
    pub kind: EnvironmentKind,
    pub targets: Vec<AssessmentTarget>,
    pub trigger: ScanTrigger,
    pub profile: ScanProfile,
}

// These are the two environments redOps supports in the first version.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "camelCase")]
pub enum EnvironmentKind {
    Development,
    Staging,
}

// A target is one local service, host, or network range.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AssessmentTarget {
    pub kind: TargetKind,
    pub address: String,
    pub port: Option<u16>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TargetKind {
    LocalService,
    Host,
    Network,
}

// Triggers are saved preferences; the scheduler is not active yet.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ScanTrigger {
    Manual,
    OnChange,
    OnCommit,
    OnPush,
    Daily,
}

// Profiles are saved preferences; full scans are not active yet.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ScanProfile {
    Focused,
    Full,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AssessmentStatus {
    Draft,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAssessmentRequest {
    pub name: String,
    pub environments: Vec<AssessmentEnvironment>,
    pub authorization_confirmed: bool,
}

#[derive(Debug, thiserror::Error)]
pub enum AssessmentError {
    #[error("Assessment name must be between 3 and 120 characters")]
    InvalidName,
    #[error("Add at least one environment")]
    MissingEnvironment,
    #[error("Development or Staging can only appear once in an assessment")]
    DuplicateEnvironment,
}

impl Assessment {
    pub fn from_request(
        id: String,
        request: CreateAssessmentRequest,
    ) -> Result<Self, AssessmentError> {
        let name = request.name.trim();
        if !(3..=120).contains(&name.chars().count()) {
            return Err(AssessmentError::InvalidName);
        }
        if request.environments.is_empty() {
            return Err(AssessmentError::MissingEnvironment);
        }

        let mut seen_environments = HashSet::new();
        for environment in &request.environments {
            if !seen_environments.insert(environment.kind.clone()) {
                return Err(AssessmentError::DuplicateEnvironment);
            }
        }

        let environments = request
            .environments
            .into_iter()
            .map(|mut environment| {
                for target in &mut environment.targets {
                    target.address = target.address.trim().to_owned();
                }
                environment
            })
            .collect();

        Ok(Self {
            id,
            name: name.to_owned(),
            environments,
            status: AssessmentStatus::Draft,
            authorization_confirmed: request.authorization_confirmed,
        })
    }
}
