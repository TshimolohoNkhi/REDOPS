use std::sync::{Mutex, atomic::AtomicU64};

use crate::core::Assessment;

/// Application-lifetime state. Persistence will be introduced after the storage model is settled.
#[derive(Default)]
pub struct AppState {
    pub(crate) assessments: Mutex<Vec<Assessment>>,
    pub(crate) next_assessment_id: AtomicU64,
}
