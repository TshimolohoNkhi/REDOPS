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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::safety::ScopeError;

    fn target(kind: TargetKind, address: &str, port: Option<u16>) -> AssessmentTarget {
        AssessmentTarget {
            kind,
            address: address.to_owned(),
            port,
        }
    }

    fn environment(kind: EnvironmentKind, targets: Vec<AssessmentTarget>) -> AssessmentEnvironment {
        AssessmentEnvironment {
            kind,
            targets,
            trigger: ScanTrigger::Manual,
            profile: ScanProfile::Focused,
        }
    }

    /// A request that passes every rule; each test breaks one thing.
    fn valid_request() -> CreateAssessmentRequest {
        CreateAssessmentRequest {
            name: "Staging review".to_owned(),
            environments: vec![environment(
                EnvironmentKind::Staging,
                vec![target(TargetKind::LocalService, "localhost", Some(3000))],
            )],
            authorization_confirmed: true,
        }
    }

    fn create(request: CreateAssessmentRequest) -> Result<Assessment, CoreError> {
        create_assessment("test-id".to_owned(), request)
    }

    #[test]
    fn accepts_a_valid_request() {
        let assessment = create(valid_request()).expect("valid request should be accepted");
        assert_eq!(assessment.id, "test-id");
        assert_eq!(assessment.name, "Staging review");
        assert!(matches!(assessment.status, AssessmentStatus::Draft));
    }

    #[test]
    fn trims_name_and_target_addresses() {
        let mut request = valid_request();
        request.name = "  Staging review  ".to_owned();
        request.environments[0].targets[0].address = "  localhost  ".to_owned();
        let assessment = create(request).unwrap();
        assert_eq!(assessment.name, "Staging review");
        assert_eq!(assessment.environments[0].targets[0].address, "localhost");
    }

    #[test]
    fn rejects_missing_authorization() {
        let mut request = valid_request();
        request.authorization_confirmed = false;
        assert!(matches!(
            create(request),
            Err(CoreError::Safety(ScopeError::AuthorizationRequired))
        ));
    }

    #[test]
    fn rejects_names_that_are_too_short_or_too_long() {
        for name in ["", "  ab  ", &"x".repeat(121)] {
            let mut request = valid_request();
            request.name = name.to_owned();
            assert!(
                matches!(
                    create(request),
                    Err(CoreError::Assessment(AssessmentError::InvalidName))
                ),
                "name {name:?} should be rejected"
            );
        }
    }

    #[test]
    fn accepts_names_at_the_length_limits() {
        for name in ["abc".to_owned(), "x".repeat(120)] {
            let mut request = valid_request();
            request.name = name;
            assert!(create(request).is_ok());
        }
    }

    #[test]
    fn rejects_no_environments() {
        let mut request = valid_request();
        request.environments.clear();
        assert!(matches!(
            create(request),
            Err(CoreError::Assessment(AssessmentError::MissingEnvironment))
        ));
    }

    #[test]
    fn rejects_duplicate_environments() {
        let mut request = valid_request();
        let copy = request.environments[0].clone();
        request.environments.push(copy);
        assert!(matches!(
            create(request),
            Err(CoreError::Assessment(AssessmentError::DuplicateEnvironment))
        ));
    }

    #[test]
    fn rejects_an_environment_with_no_targets() {
        let mut request = valid_request();
        request.environments[0].targets.clear();
        assert!(matches!(
            create(request),
            Err(CoreError::Safety(ScopeError::MissingTarget))
        ));
    }

    #[test]
    fn rejects_blank_too_long_and_control_character_addresses() {
        let cases = [
            ("   ".to_owned(), "empty"),
            ("a".repeat(513), "too long"),
            ("local\nhost".to_owned(), "control character"),
        ];
        for (address, label) in cases {
            let mut request = valid_request();
            request.environments[0].targets[0].address = address;
            let result = create(request);
            let ok = match label {
                "empty" => matches!(result, Err(CoreError::Safety(ScopeError::EmptyScope))),
                "too long" => matches!(result, Err(CoreError::Safety(ScopeError::ScopeTooLong))),
                _ => matches!(
                    result,
                    Err(CoreError::Safety(ScopeError::InvalidScopeCharacters))
                ),
            };
            assert!(ok, "{label} address was not rejected correctly");
        }
    }

    #[test]
    fn local_service_must_be_loopback_and_have_a_port() {
        for address in ["localhost", "LOCALHOST", "127.0.0.1", "::1"] {
            let mut request = valid_request();
            request.environments[0].targets =
                vec![target(TargetKind::LocalService, address, Some(8080))];
            assert!(create(request).is_ok(), "{address} should be allowed");
        }

        let mut request = valid_request();
        request.environments[0].targets =
            vec![target(TargetKind::LocalService, "192.0.2.10", Some(80))];
        assert!(matches!(
            create(request),
            Err(CoreError::Safety(ScopeError::LocalServiceMustUseLoopback))
        ));

        let mut request = valid_request();
        request.environments[0].targets = vec![target(TargetKind::LocalService, "localhost", None)];
        assert!(matches!(
            create(request),
            Err(CoreError::Safety(ScopeError::LocalServicePortRequired))
        ));
    }

    #[test]
    fn network_target_needs_a_cidr_range_and_no_port() {
        let mut request = valid_request();
        request.environments[0].targets = vec![target(TargetKind::Network, "192.0.2.0/24", None)];
        assert!(create(request).is_ok());

        let mut request = valid_request();
        request.environments[0].targets = vec![target(TargetKind::Network, "192.0.2.0", None)];
        assert!(matches!(
            create(request),
            Err(CoreError::Safety(ScopeError::InvalidNetworkRange))
        ));

        let mut request = valid_request();
        request.environments[0].targets =
            vec![target(TargetKind::Network, "192.0.2.0/24", Some(80))];
        assert!(matches!(
            create(request),
            Err(CoreError::Safety(ScopeError::NetworkPortNotAllowed))
        ));
    }
}
