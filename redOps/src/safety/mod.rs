use crate::core::CreateAssessmentRequest;

#[derive(Debug, thiserror::Error)]
pub enum ScopeError {
    #[error("Confirm authorization before creating an assessment")]
    AuthorizationRequired,
    #[error("Scope must contain at least one target")]
    EmptyScope,
    #[error("Scope contains unsupported control characters")]
    InvalidScopeCharacters,
    #[error("Scope must be 512 characters or fewer")]
    ScopeTooLong,
}

/// Initial gate for assessment setup. This does not authorize or execute network activity.
pub fn validate_assessment_request(request: &CreateAssessmentRequest) -> Result<(), ScopeError> {
    if !request.authorization_confirmed {
        return Err(ScopeError::AuthorizationRequired);
    }

    let scope = request.scope.trim();
    if scope.is_empty() {
        return Err(ScopeError::EmptyScope);
    }
    if scope.chars().count() > 512 {
        return Err(ScopeError::ScopeTooLong);
    }
    if scope.chars().any(char::is_control) {
        return Err(ScopeError::InvalidScopeCharacters);
    }
    Ok(())
}

pub(crate) fn normalize_scope(scope: &str) -> String {
    scope.trim().to_owned()
}
