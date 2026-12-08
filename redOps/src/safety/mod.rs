use crate::core::{CreateAssessmentRequest, TargetKind};

#[derive(Debug, thiserror::Error)]
pub enum ScopeError {
    #[error("Confirm authorization before creating an assessment")]
    AuthorizationRequired,
    #[error("Scope must contain at least one target")]
    EmptyScope,
    #[error("Each environment needs at least one target")]
    MissingTarget,
    #[error("A localhost target needs a port, such as localhost:3000")]
    LocalServicePortRequired,
    #[error("A local-service target must use localhost, 127.0.0.1, or ::1")]
    LocalServiceMustUseLoopback,
    #[error("A network target must be a CIDR range, such as 192.0.2.0/24")]
    InvalidNetworkRange,
    #[error("A network range cannot also have a single port")]
    NetworkPortNotAllowed,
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

    for environment in &request.environments {
        if environment.targets.is_empty() {
            return Err(ScopeError::MissingTarget);
        }

        for target in &environment.targets {
            let address = target.address.trim();
            if address.is_empty() {
                return Err(ScopeError::EmptyScope);
            }
            if address.chars().count() > 512 {
                return Err(ScopeError::ScopeTooLong);
            }
            if address.chars().any(char::is_control) {
                return Err(ScopeError::InvalidScopeCharacters);
            }
            match target.kind {
                TargetKind::LocalService => {
                    let is_loopback = matches!(
                        address.to_ascii_lowercase().as_str(),
                        "localhost" | "127.0.0.1" | "::1"
                    );
                    if !is_loopback {
                        return Err(ScopeError::LocalServiceMustUseLoopback);
                    }
                    if target.port.is_none() {
                        return Err(ScopeError::LocalServicePortRequired);
                    }
                }
                TargetKind::Host => {}
                TargetKind::Network => {
                    if !address.contains('/') {
                        return Err(ScopeError::InvalidNetworkRange);
                    }
                    if target.port.is_some() {
                        return Err(ScopeError::NetworkPortNotAllowed);
                    }
                }
            }
        }
    }
    Ok(())
}
