use crate::api::instance::InstanceRegion;
use crate::definitions::CardSize;
use crate::definitions::FilterItemSelectorStarred;
use crate::definitions::FilterItemSelectorStarredType;
use crate::definitions::FolderRemovalPreference;
use crate::services::FileService;
use crate::updater::update_handler::UpdateChannel;
use crate::AppState;
use tauri::State;

#[tauri::command]
#[specta::specta]
pub fn get_theme(state: State<'_, AppState>) -> Result<String, String> {
    let preferences = state
        .preferences
        .read()
        .map_err(|e| format!("Failed to read preferences: {}", e))?;
    Ok(preferences.theme.clone())
}

#[tauri::command]
#[specta::specta]
pub fn set_theme(theme: String, state: State<'_, AppState>) -> Result<(), String> {
    let mut preferences = state
        .preferences
        .write()
        .map_err(|e| format!("Failed to write preferences: {}", e))?;
    preferences.theme = theme;
    FileService::write_preferences(&preferences).map_err(|e| {
        log::error!("Error writing preferences: {}", e);
        e.to_string()
    })?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn get_language(state: State<'_, AppState>) -> Result<String, String> {
    let preferences = state
        .preferences
        .read()
        .map_err(|e| format!("Failed to read preferences: {}", e))?;
    Ok(preferences.language.clone())
}

#[tauri::command]
#[specta::specta]
pub fn set_language(language: String, state: State<'_, AppState>) -> Result<(), String> {
    let mut preferences = state
        .preferences
        .write()
        .map_err(|e| format!("Failed to write preferences: {}", e))?;
    preferences.language = language;
    FileService::write_preferences(&preferences).map_err(|e| {
        log::error!("Error writing preferences: {}", e);
        e.to_string()
    })?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn get_card_size(state: State<'_, AppState>) -> Result<CardSize, String> {
    let preferences = state
        .preferences
        .read()
        .map_err(|e| format!("Failed to read preferences: {}", e))?;
    Ok(preferences.card_size.clone())
}

#[tauri::command]
#[specta::specta]
pub fn set_card_size(card_size: CardSize, state: State<'_, AppState>) -> Result<(), String> {
    let mut preferences = state
        .preferences
        .write()
        .map_err(|e| format!("Failed to write preferences: {}", e))?;
    preferences.card_size = card_size;
    FileService::write_preferences(&preferences).map_err(|e| {
        log::error!("Error writing preferences: {}", e);
        e.to_string()
    })?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn get_region(state: State<'_, AppState>) -> Result<InstanceRegion, String> {
    let preferences = state
        .preferences
        .read()
        .map_err(|e| format!("Failed to read preferences: {}", e))?;
    Ok(preferences.region.clone())
}

#[tauri::command]
#[specta::specta]
pub fn set_region(region: InstanceRegion, state: State<'_, AppState>) -> Result<(), String> {
    let mut preferences = state
        .preferences
        .write()
        .map_err(|e| format!("Failed to write preferences: {}", e))?;
    preferences.region = region;
    FileService::write_preferences(&preferences).map_err(|e| {
        log::error!("Error writing preferences: {}", e);
        e.to_string()
    })?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn get_starred_filter_items(
    id: FilterItemSelectorStarredType,
    state: State<'_, AppState>,
) -> Result<Vec<String>, String> {
    let preferences = state
        .preferences
        .read()
        .map_err(|e| format!("Failed to read preferences: {}", e))?;
    if let Some(filter_item_selector_starred) = &preferences.filter_item_selector_starred {
        match id {
            FilterItemSelectorStarredType::Author => {
                Ok(filter_item_selector_starred.author.clone())
            }
            FilterItemSelectorStarredType::Tag => Ok(filter_item_selector_starred.tag.clone()),
            FilterItemSelectorStarredType::ExcludeTag => {
                Ok(filter_item_selector_starred.exclude_tag.clone())
            }
            FilterItemSelectorStarredType::Folder => {
                Ok(filter_item_selector_starred.folder.clone())
            }
        }
    } else {
        Ok(vec![])
    }
}

#[tauri::command]
#[specta::specta]
pub fn set_starred_filter_items(
    id: FilterItemSelectorStarredType,
    values: Vec<String>,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut preferences = state
        .preferences
        .write()
        .map_err(|e| format!("Failed to write preferences: {}", e))?;

    if preferences.filter_item_selector_starred.is_none() {
        let (author, tag, exclude_tag, folder) = match id {
            FilterItemSelectorStarredType::Author => (values, vec![], vec![], vec![]),
            FilterItemSelectorStarredType::Tag => (vec![], values, vec![], vec![]),
            FilterItemSelectorStarredType::ExcludeTag => (vec![], vec![], values, vec![]),
            FilterItemSelectorStarredType::Folder => (vec![], vec![], vec![], values),
        };
        preferences.filter_item_selector_starred = Some(FilterItemSelectorStarred {
            author,
            tag,
            exclude_tag,
            folder,
        });
    } else {
        let filter_item_selector_starred =
            preferences.filter_item_selector_starred.as_mut().unwrap();
        match id {
            FilterItemSelectorStarredType::Author => {
                filter_item_selector_starred.author = values;
            }
            FilterItemSelectorStarredType::Tag => {
                filter_item_selector_starred.tag = values;
            }
            FilterItemSelectorStarredType::ExcludeTag => {
                filter_item_selector_starred.exclude_tag = values;
            }
            FilterItemSelectorStarredType::Folder => {
                filter_item_selector_starred.folder = values;
            }
        }
    }
    FileService::write_preferences(&preferences).map_err(|e| {
        log::error!("Error writing preferences: {}", e);
        e.to_string()
    })?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn get_folder_removal_preference(
    state: State<'_, AppState>,
) -> Result<FolderRemovalPreference, String> {
    let preferences = state
        .preferences
        .read()
        .map_err(|e| format!("Failed to read preferences: {}", e))?;
    Ok(preferences.dont_show_remove_from_folder)
}

#[tauri::command]
#[specta::specta]
pub fn set_folder_removal_preference(
    dont_show_remove_from_folder: FolderRemovalPreference,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut preferences = state
        .preferences
        .write()
        .map_err(|e| format!("Failed to write preferences: {}", e))?;
    preferences.dont_show_remove_from_folder = dont_show_remove_from_folder;
    FileService::write_preferences(&preferences).map_err(|e| {
        log::error!("Error writing preferences: {}", e);
        e.to_string()
    })?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn get_update_channel(state: State<'_, AppState>) -> Result<UpdateChannel, String> {
    let preferences = state
        .preferences
        .read()
        .map_err(|e| format!("Failed to read preferences: {}", e))?;
    Ok(preferences.update_channel.clone())
}

#[tauri::command]
#[specta::specta]
pub fn set_update_channel(
    channel: UpdateChannel,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut preferences = state
        .preferences
        .write()
        .map_err(|e| format!("Failed to write preferences: {}", e))?;
    preferences.update_channel = channel;
    FileService::write_preferences(&preferences).map_err(|e| {
        log::error!("Error writing preferences: {}", e);
        e.to_string()
    })?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn get_sort_preferences(state: State<'_, AppState>) -> Result<(String, String), String> {
    let preferences = state
        .preferences
        .read()
        .map_err(|e| format!("Failed to read preferences: {}", e))?;
    Ok((
        preferences.sort_field.clone(),
        preferences.sort_direction.clone(),
    ))
}

#[tauri::command]
#[specta::specta]
pub fn set_sort_preferences(
    sort_field: String,
    sort_direction: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let valid_fields = [
        "name",
        "authorName",
        "visits",
        "favorites",
        "capacity",
        "dateAdded",
        "lastUpdated",
        "publicationDate",
    ];
    let valid_directions = ["asc", "desc"];

    if !valid_fields.contains(&sort_field.as_str()) {
        return Err(format!("Invalid sort_field: {}", sort_field));
    }
    if !valid_directions.contains(&sort_direction.as_str()) {
        return Err(format!("Invalid sort_direction: {}", sort_direction));
    }

    let mut preferences = state
        .preferences
        .write()
        .map_err(|e| format!("Failed to write preferences: {}", e))?;
    preferences.sort_field = sort_field;
    preferences.sort_direction = sort_direction;
    FileService::write_preferences(&preferences).map_err(|e| {
        log::error!("Error writing preferences: {}", e);
        e.to_string()
    })?;
    Ok(())
}
