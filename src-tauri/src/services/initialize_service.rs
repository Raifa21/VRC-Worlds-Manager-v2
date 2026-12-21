use crate::definitions::{AuthCookies, InitState, PreferenceModel};
use crate::services::file_service::FileService;
use crate::{FolderStore, WorldStore};

/// Runs startup tasks for the application
/// Checks if the app is being run for the first time, and loads the data
///
/// # Returns
/// Returns a tuple containing the preferences, folders, worlds, authentication cookies, and init state
///
/// # Errors
/// Returns a string error message if the app is being run for the first time, or if there was an error loading the data
pub fn initialize_app() -> Result<
    (
        PreferenceModel,
        FolderStore,
        WorldStore,
        AuthCookies,
        InitState,
    ),
    String,
> {
    // Check for first time run
    let first_time = FileService::check_first_time();
    if first_time {
        return Err("First time run".to_string());
    }

    // Load data from disk
    match FileService::load_data() {
        Ok((preferences, folders, worlds, cookies)) => {
            Ok((preferences, folders, worlds, cookies, InitState::success()))
        }
        Err(e) => Err(e.to_string()),
    }
}
