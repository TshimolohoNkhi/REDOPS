use crate::storage::Storage;

/// Shared app state gives each command access to the local database.
pub struct AppState {
    pub(crate) storage: Storage,
}

impl AppState {
    pub fn new(storage: Storage) -> Self {
        Self { storage }
    }
}
