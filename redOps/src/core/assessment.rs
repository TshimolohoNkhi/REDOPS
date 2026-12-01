use serde::{Deserialize, Serialize};

use crate::safety;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Assessment {
    pub id: String,
    pub name: String,
    pub objective: String,
    pub scope: String,
    pub status: AssessmentStatus,
    pub authorization_confirmed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AssessmentStatus {
    Draft,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateAssessmentRequest {
    pub name: String,
    pub objective: String,
    pub scope: String,
    pub authorization_confirmed: bool,
}

#[derive(Debug, thiserror::Error)]
pub enum AssessmentError {
    #[error("Assessment name must be between 3 and 120 characters")]
    InvalidName,
    #[error("Assessment objective must be 1,000 characters or fewer")]
    ObjectiveTooLong,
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
        if request.objective.chars().count() > 1_000 {
            return Err(AssessmentError::ObjectiveTooLong);
        }

        Ok(Self {
            id,
            name: name.to_owned(),
            objective: request.objective.trim().to_owned(),
            scope: safety::normalize_scope(&request.scope),
            status: AssessmentStatus::Draft,
            authorization_confirmed: request.authorization_confirmed,
        })
    }
}
