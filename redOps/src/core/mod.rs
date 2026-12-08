mod assessment;

pub use assessment::{
    Assessment, AssessmentEnvironment, AssessmentError, AssessmentStatus, AssessmentTarget,
    CreateAssessmentRequest, EnvironmentKind, ScanProfile, ScanTrigger, TargetKind,
};

#[derive(Debug, thiserror::Error)]
pub enum CoreError {
    #[error(transparent)]
    Safety(#[from] crate::safety::ScopeError),
    #[error(transparent)]
    Assessment(#[from] AssessmentError),
}

/// Coordinates the safety gate and domain construction for a new draft.
pub fn create_assessment(
    id: String,
    request: CreateAssessmentRequest,
) -> Result<Assessment, CoreError> {
    crate::safety::validate_assessment_request(&request)?;
    Ok(Assessment::from_request(id, request)?)
}
