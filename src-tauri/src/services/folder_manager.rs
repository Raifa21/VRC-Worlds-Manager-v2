use log::info;

use crate::definitions::{
    FolderModel, PreferenceModel, WorldApiData, WorldDetails, WorldDisplayData, WorldModel,
};
use crate::errors::{AppError, ConcurrencyError, EntityError, StateError};
use crate::{FolderStore, WorldStore};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::sync::RwLock;

use super::FileService;

#[derive(Debug, Clone, Serialize, Deserialize, specta::Type)]
pub struct FolderData {
    pub name: String,
    pub world_count: u16,
}

impl FolderData {
    pub fn new(name: String, world_count: u16) -> Self {
        Self { name, world_count }
    }
}

/// Service for managing world/folder operations
#[derive(Debug)]
pub struct FolderManager;

impl FolderManager {
    /// Adds a world to a folder
    ///
    /// # Arguments
    /// * `folder_name` - The name of the folder
    /// * `world_id` - The ID of the world to add
    /// * `folders` - The list of folders, as a RwLock
    /// * `worlds` - The list of worlds, as a RwLock
    ///
    /// # Returns
    /// Ok if the world was added successfully
    ///
    /// # Errors
    /// Returns an error if the folder is not found
    /// Returns an error if the world is not found
    /// Returns an error if the folders lock is poisoned
    pub fn add_world_to_folder(
        folder_name: String,
        world_id: String,
        folders: &RwLock<FolderStore>,
        worlds: &RwLock<WorldStore>,
    ) -> Result<(), AppError> {
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;

        let folder = folders_lock
            .get_mut(&folder_name)
            .ok_or_else(|| EntityError::FolderNotFound(folder_name.clone()))?;
        let world = worlds_lock
            .get_mut(&world_id)
            .ok_or_else(|| EntityError::WorldNotFound(world_id.clone()))?;

        if !world.user_data.folders.iter().any(|f| f == &folder_name) {
            folder.world_ids.push(world_id);
            world.user_data.folders.push(folder_name);
        }
        FileService::write_folders(&folders_lock)?;
        Ok(())
    }

    /// Adds multiple worlds to a folder in a single lock acquisition and disk write
    pub fn add_worlds_to_folder(
        folder_name: String,
        world_ids: Vec<String>,
        folders: &RwLock<FolderStore>,
        worlds: &RwLock<WorldStore>,
    ) -> Result<(), AppError> {
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;

        let folder = folders_lock
            .get_mut(&folder_name)
            .ok_or_else(|| EntityError::FolderNotFound(folder_name.clone()))?;

        let mut existing_in_folder: HashSet<String> = folder.world_ids.iter().cloned().collect();

        for world_id in world_ids {
            if let Some(world) = worlds_lock.get_mut(&world_id) {
                if !world.user_data.folders.iter().any(|f| f == &folder_name) {
                    world.user_data.folders.push(folder_name.clone());
                }
                if existing_in_folder.insert(world_id.clone()) {
                    folder.world_ids.push(world_id);
                }
            }
        }

        FileService::write_folders(&folders_lock)?;
        Ok(())
    }

    /// Removes a world from a folder
    /// Does not do anything if the world is not in the folder
    ///
    /// # Arguments
    /// * `folder_name` - The name of the folder
    /// * `world_id` - The ID of the world to remove
    /// * `folders` - The list of folders, as a RwLock
    /// * `worlds` - The list of worlds, as a RwLock
    ///
    /// # Returns
    /// Ok if the world was removed successfully
    ///
    /// # Errors
    /// Returns an error if the folder is not found
    /// Returns an error if the folders lock is poisoned
    pub fn remove_world_from_folder(
        folder_name: String,
        world_id: String,
        folders: &RwLock<FolderStore>,
        worlds: &RwLock<WorldStore>,
    ) -> Result<(), AppError> {
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;

        let folder = folders_lock
            .get_mut(&folder_name)
            .ok_or_else(|| EntityError::FolderNotFound(folder_name.clone()))?;
        let world = worlds_lock
            .get_mut(&world_id)
            .ok_or_else(|| EntityError::WorldNotFound(world_id.clone()))?;

        if world.user_data.folders.contains(&folder_name) {
            world.user_data.folders.retain(|f| f != &folder_name);
            folder.world_ids.retain(|id| id != &world_id);
        } else {
            return Err(EntityError::FolderNotFound(folder.folder_name.clone()).into());
        }
        FileService::write_folders(&folders_lock)?;
        Ok(())
    }

    /// Hide a world
    /// This is done by setting the hidden flag to true
    /// Remove the world from all folders
    ///
    /// # Arguments
    /// * `world_id` - The ID of the world to hide
    /// * `folders` - The list of folders, as a RwLock
    /// * `worlds` - The list of worlds, as a RwLock
    ///
    /// # Returns
    /// Ok if the world was hidden successfully
    ///
    /// # Errors
    /// Returns an error if the world is not found
    /// Returns an error if the worlds lock is poisoned
    pub fn hide_world(
        world_id: String,
        folders: &RwLock<FolderStore>,
        worlds: &RwLock<WorldStore>,
    ) -> Result<(), AppError> {
        // Lock order: folders -> worlds
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let world = worlds_lock
            .get_mut(&world_id)
            .ok_or_else(|| EntityError::WorldNotFound(world_id.clone()))?;
        world.user_data.hidden = true;

        let mut modified_folders = false;
        for folder in folders_lock.values_mut() {
            let before = folder.world_ids.len();
            folder.world_ids.retain(|id| id != &world_id);
            if folder.world_ids.len() != before {
                modified_folders = true;
            }
        }
        world.user_data.folders.clear();

        FileService::write_worlds(&worlds_lock)?;
        if modified_folders {
            FileService::write_folders(&folders_lock)?;
        }

        Ok(())
    }

    /// Unhide a world
    /// This is done by setting the hidden flag to false
    /// If the world.user_data.folders contains any folders, we add the world back to the folders
    ///
    ///
    /// # Arguments
    /// * `world_id` - The ID of the world to unhide
    /// * `folders` - The list of folders, as a RwLock
    /// * `worlds` - The list of worlds, as a RwLock
    ///
    /// # Returns
    /// Ok if the world was unhidden successfully
    ///
    /// # Errors
    /// Returns an error if the world is not found
    /// Returns an error if the worlds lock is poisoned
    pub fn unhide_world(
        world_id: String,
        folders: &RwLock<FolderStore>,
        worlds: &RwLock<WorldStore>,
    ) -> Result<(), AppError> {
        // Lock order: folders -> worlds
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let world = worlds_lock
            .get_mut(&world_id)
            .ok_or_else(|| EntityError::WorldNotFound(world_id.clone()))?;
        world.user_data.hidden = false;

        let mut modified_folders = false;
        for folder_name in &world.user_data.folders {
            if let Some(folder) = folders_lock.get_mut(folder_name) {
                if !folder.world_ids.contains(&world_id) {
                    folder.world_ids.push(world_id.clone());
                    modified_folders = true;
                }
            }
        }

        FileService::write_worlds(&worlds_lock)?;
        if modified_folders {
            FileService::write_folders(&folders_lock)?;
        }

        Ok(())
    }

    /// Get the names of all folders, and the number of worlds in each folder
    ///
    /// # Arguments
    /// * `folders` - The list of folders, as a RwLock
    ///
    /// # Returns
    /// A vector of folder names, each paired with the number of worlds in that folder
    ///
    /// # Errors
    /// Returns an error if the folders lock is poisoned
    #[must_use]
    pub fn get_folders(folders: &RwLock<FolderStore>) -> Result<Vec<FolderData>, AppError> {
        let folders_lock = folders.read().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let folder_data = folders_lock
            .values()
            .map(|folder| {
                FolderData::new(folder.folder_name.clone(), folder.world_ids.len() as u16)
            })
            .collect();
        Ok(folder_data)
    }
    /// Returns a unique name for a folder given an already-locked folder store.
    /// If the folder already exists, we append/increment a trailing `(N)` suffix.
    #[must_use]
    fn increment_folder_name(name: String, folders: &FolderStore) -> String {
        let mut new_name = name.clone();
        let mut base_name = name.clone();
        let mut count = 1;
        // check if the end of the name is a number
        if let Some(index) = name.rfind(" (") {
            if name.ends_with(')') {
                let number = &name[index + 2..name.len() - 1];
                base_name = name[..index].to_string();
                if let Ok(parsed_number) = number.parse::<u32>() {
                    count = parsed_number;
                } else {
                    count = 1;
                }
            }
        }
        // if not, check if the name already exists
        while folders.contains_key(&new_name) {
            log::info!("Folder name exists: {}", new_name);
            new_name = format!("{} ({})", base_name, count);
            count += 1;
        }
        new_name
    }

    /// Create a new folder, adding it to the list of folders
    /// Use the increment_folder_name function to get a unique name
    ///
    /// # Arguments
    /// * `name` - The name of the new folder
    /// * `folders` - The list of folders, as a RwLock
    ///
    /// # Returns
    /// The new folder
    ///
    /// # Errors
    /// Returns an error if the folders lock is poisoned
    #[must_use]
    pub fn create_folder(name: String, folders: &RwLock<FolderStore>) -> Result<String, AppError> {
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;

        let new_name = FolderManager::increment_folder_name(name, &folders_lock);
        let new_folder = FolderModel::new(new_name.clone());
        folders_lock.insert(new_name.clone(), new_folder);
        FileService::write_folders(&folders_lock)?;
        Ok(new_name)
    }

    /// Delete a folder by name
    /// For each world in the folder, pass to remove_world_from_folder
    ///
    ///
    /// # Arguments
    /// * `name` - The name of the folder to delete
    /// * `folders` - The list of folders, as a RwLock
    /// * `worlds` - The list of worlds, as a RwLock
    ///
    /// # Returns
    /// Ok if the folder was deleted successfully
    ///
    /// # Errors
    /// Returns an error if the folder is not found
    pub fn delete_folder(
        name: String,
        folders: &RwLock<FolderStore>,
        worlds: &RwLock<WorldStore>,
    ) -> Result<(), AppError> {
        // Lock order: folders -> worlds
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;

        match folders_lock.shift_remove(&name) {
            Some(removed) => {
                for world_id in &removed.world_ids {
                    if let Some(world) = worlds_lock.get_mut(world_id) {
                        world.user_data.folders.retain(|f| f != &name);
                    }
                }
                FileService::write_folders(&folders_lock)?;
                Ok(())
            }
            None => Err(EntityError::FolderNotFound(name).into()),
        }
    }

    /// Move a folder to a new position in the list
    ///
    /// # Arguments
    /// * `folder_name` - The name of the folder to move
    /// * `new_index` - The new index for the folder
    /// * `folders` - The list of folders, as a RwLock
    ///
    /// # Returns
    /// Ok if the folder was moved successfully
    ///
    /// # Errors
    /// Returns an error if the folder is not found
    pub fn move_folder(
        folder_name: String,
        new_index: usize,
        folders: &RwLock<FolderStore>,
    ) -> Result<(), AppError> {
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;

        let current_index = folders_lock
            .get_index_of(&folder_name)
            .ok_or_else(|| EntityError::FolderNotFound(folder_name))?;
        // Reject invalid destinations before changing the folder order.
        if new_index >= folders_lock.len() {
            return Err(StateError::InvalidOperation("Invalid folder index").into());
        }
        // Keep the in-memory order unchanged until saving succeeds.
        let mut reordered = folders_lock.clone();
        reordered.move_index(current_index, new_index);
        FileService::write_folders(&reordered)?;
        *folders_lock = reordered;
        Ok(())
    }

    /// Rename a folder
    /// This is done by removing the folder from the list, and adding it back with the new name
    /// We also need to update the world user_data.folders list
    ///
    /// # Arguments
    /// * `old_name` - The old name of the folder
    /// * `new_name` - The new name of the folder
    /// * `folders` - The list of folders, as a RwLock
    /// * `worlds` - The list of worlds, as a RwLock
    /// * `preferences` - The preferences, as a RwLock. Used to store user-specific settings
    ///   and configurations that may influence folder renaming behavior, such as naming conventions
    ///   or restrictions.
    ///
    /// # Returns
    /// Ok if the folder was renamed successfully
    ///
    /// # Errors
    /// Returns an error if the folder is not found
    /// Returns an error if the worlds lock is poisoned
    /// Returns an error if the folders lock is poisoned
    pub fn rename_folder(
        old_name: String,
        new_name: String,
        folders: &RwLock<FolderStore>,
        worlds: &RwLock<WorldStore>,
        preferences: &RwLock<PreferenceModel>,
    ) -> Result<(), AppError> {
        // Lock order: preferences -> folders -> worlds
        let mut preferences_lock = preferences
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;

        let Some(index) = folders_lock.get_index_of(&old_name) else {
            return Err(EntityError::FolderNotFound(old_name).into());
        };

        if old_name == new_name {
            return Ok(());
        }

        if folders_lock.contains_key(&new_name) {
            return Err(EntityError::DuplicateFolder(new_name).into());
        }

        let mut reordered = folders_lock.clone();
        let (_, mut folder) = reordered.shift_remove_index(index).unwrap();
        let world_ids = folder.world_ids.clone();
        folder.folder_name = new_name.clone();
        reordered.shift_insert(index, new_name.clone(), folder);
        FileService::write_folders(&reordered)?;
        *folders_lock = reordered;
        drop(folders_lock);

        for world_id in world_ids {
            if let Some(world) = worlds_lock.get_mut(&world_id) {
                world.user_data.folders.retain(|folder| folder != &old_name);
                if !world.user_data.folders.contains(&new_name) {
                    world.user_data.folders.push(new_name.clone());
                }
            }
        }
        FileService::write_worlds(&worlds_lock)?;
        drop(worlds_lock);

        if let Some(starred_selector) = &mut preferences_lock.filter_item_selector_starred {
            if let Some(folder_index) = starred_selector.folder.iter().position(|f| f == &old_name)
            {
                starred_selector.folder[folder_index] = new_name;
                FileService::write_preferences(&preferences_lock)?;
            }
        }
        Ok(())
    }

    /// Get a world by its ID
    ///
    /// # Arguments
    /// * world_id - The ID of the world
    /// * worlds - The list of worlds, as a RwLock
    ///
    /// # Returns
    /// Returns the world with the specified ID if found
    ///
    /// # Errors
    /// Returns an error if the world is not found
    #[must_use]
    fn get_world(world_id: String, worlds: &RwLock<WorldStore>) -> Result<WorldModel, AppError> {
        let worlds_lock = worlds.read().map_err(|_| ConcurrencyError::PoisonedLock)?;
        match worlds_lock.get(&world_id) {
            Some(world) => Ok(world.clone()),
            None => Err(EntityError::WorldNotFound(world_id).into()),
        }
    }

    fn normalize_custom_tag(tag: &str) -> Option<String> {
        let trimmed = tag.trim();
        if trimmed.is_empty() {
            return None;
        }

        let without_prefix = trimmed.strip_prefix("custom:").unwrap_or(trimmed).trim();

        if without_prefix.is_empty() {
            return None;
        }

        Some(format!("custom:{}", without_prefix))
    }

    pub fn get_world_details(
        world_id: String,
        worlds: &RwLock<WorldStore>,
    ) -> Result<WorldDetails, AppError> {
        let world = Self::get_world(world_id, worlds)?;
        Ok(world.to_world_details())
    }

    pub fn get_custom_tags(
        world_id: String,
        worlds: &RwLock<WorldStore>,
    ) -> Result<Vec<String>, AppError> {
        let world = Self::get_world(world_id, worlds)?;
        Ok(world.user_data.custom_tags.clone())
    }

    pub fn set_custom_tags(
        world_id: String,
        tags: Vec<String>,
        worlds: &RwLock<WorldStore>,
    ) -> Result<Vec<String>, AppError> {
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;

        let world = worlds_lock
            .get_mut(&world_id)
            .ok_or_else(|| EntityError::WorldNotFound(world_id.clone()))?;

        let mut seen = HashSet::new();
        let mut normalized = Vec::new();

        for tag in tags {
            if let Some(canonical) = Self::normalize_custom_tag(&tag) {
                let key = canonical.to_lowercase();
                if seen.insert(key) {
                    normalized.push(canonical);
                }
            }
        }

        normalized.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));

        world.user_data.custom_tags = normalized.clone();
        FileService::write_worlds(&worlds_lock)?;

        Ok(normalized)
    }

    #[must_use]
    pub fn get_worlds(
        folder_name: String,
        folders: &RwLock<FolderStore>,
        worlds: &RwLock<WorldStore>,
    ) -> Result<Vec<WorldDisplayData>, AppError> {
        let folders_lock = folders.read().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let worlds_lock = worlds.read().map_err(|_| ConcurrencyError::PoisonedLock)?;

        let folder = folders_lock
            .get(&folder_name)
            .ok_or_else(|| EntityError::FolderNotFound(folder_name))?;

        let mut folder_worlds = Vec::with_capacity(folder.world_ids.len());
        for world_id in &folder.world_ids {
            let world = worlds_lock
                .get(world_id)
                .ok_or_else(|| EntityError::WorldNotFound(world_id.clone()))?;
            folder_worlds.push(world.to_display_data());
        }
        Ok(folder_worlds)
    }

    #[must_use]
    pub fn get_all_worlds(worlds: &RwLock<WorldStore>) -> Result<Vec<WorldDisplayData>, AppError> {
        let worlds_lock = worlds.read().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let all_worlds = worlds_lock
            .values()
            .filter(|w| !w.user_data.hidden)
            .map(|w| w.to_display_data())
            .collect();
        Ok(all_worlds)
    }

    #[must_use]
    pub fn get_unclassified_worlds(
        worlds: &RwLock<WorldStore>,
    ) -> Result<Vec<WorldDisplayData>, AppError> {
        let worlds_lock = worlds.read().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let unclassified_worlds = worlds_lock
            .values()
            .filter(|w| w.user_data.folders.is_empty() && !w.user_data.hidden)
            .map(|w| w.to_display_data())
            .collect();
        Ok(unclassified_worlds)
    }

    #[must_use]
    pub fn get_hidden_worlds(
        worlds: &RwLock<WorldStore>,
    ) -> Result<Vec<WorldDisplayData>, AppError> {
        let worlds_lock = worlds.read().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let hidden_worlds = worlds_lock
            .values()
            .filter(|w| w.user_data.hidden)
            .map(|w| w.to_display_data())
            .collect();
        Ok(hidden_worlds)
    }

    pub fn add_worlds(
        worlds: &RwLock<WorldStore>,
        new_worlds: Vec<WorldApiData>,
    ) -> Result<(), AppError> {
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;
        for new_world in new_worlds {
            let world_id = new_world.world_id.clone();
            log::info!("Adding world: {}", world_id);
            match worlds_lock.get_mut(&world_id) {
                Some(world) => {
                    log::info!("World already exists, updating world data: {}", world_id);
                    // Only update if new_world has a more recent last_update
                    if new_world.last_update > world.api_data.last_update {
                        world.api_data = new_world;
                    } else if new_world.last_update == world.api_data.last_update {
                        // If updatedAt is equal, use the one with greater visits
                        let existing_visits = world.api_data.visits.unwrap_or(0);
                        let new_visits = new_world.visits.unwrap_or(0);
                        if new_visits > existing_visits {
                            world.api_data = new_world;
                        }
                    }
                    world.user_data.last_checked = chrono::Utc::now();
                }
                None => {
                    worlds_lock.insert(world_id, WorldModel::new(new_world));
                }
            }
        }
        FileService::write_worlds(&worlds_lock)?;
        Ok(())
    }

    #[must_use]
    pub fn get_tags_by_count(worlds: &RwLock<WorldStore>) -> Result<Vec<String>, AppError> {
        let worlds_lock = worlds.read().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut tag_map: HashMap<String, usize> = HashMap::new();
        for world in worlds_lock.values() {
            for tag in &world.api_data.tags {
                if let Some(stripped) = tag.strip_prefix("author_tag_") {
                    *tag_map.entry(stripped.to_string()).or_insert(0) += 1;
                }
            }
        }
        let mut tags: Vec<(String, usize)> = tag_map.into_iter().collect();
        tags.sort_by(|a, b| b.1.cmp(&a.1));

        let tags: Vec<String> = tags.into_iter().map(|(tag, _)| tag).collect();

        Ok(tags)
    }

    #[must_use]
    pub fn get_authors_by_count(worlds: &RwLock<WorldStore>) -> Result<Vec<String>, AppError> {
        let worlds_lock = worlds.read().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut author_map: HashMap<String, usize> = HashMap::new();
        for world in worlds_lock.values() {
            *author_map
                .entry(world.api_data.author_name.clone())
                .or_insert(0) += 1;
        }
        let mut authors: Vec<(String, usize)> = author_map.into_iter().collect();
        authors.sort_by(|a, b| b.1.cmp(&a.1));

        let authors: Vec<String> = authors.into_iter().map(|(author, _)| author).collect();

        Ok(authors)
    }

    pub fn delete_world(
        world_id: String,
        folders: &RwLock<FolderStore>,
        worlds: &RwLock<WorldStore>,
    ) -> Result<(), AppError> {
        // Lock order: folders -> worlds
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;

        let world = worlds_lock
            .remove(&world_id)
            .ok_or_else(|| EntityError::WorldNotFound(world_id.clone()))?;
        info!("Deleting world: {}", world.api_data.world_id);
        FileService::write_worlds(&worlds_lock)?;

        let mut modified_folders = false;
        for folder in folders_lock.values_mut() {
            let before = folder.world_ids.len();
            folder.world_ids.retain(|id| id != &world_id);
            if folder.world_ids.len() != before {
                log::info!("Removing world from folder: {}", folder.folder_name);
                modified_folders = true;
            }
        }
        if modified_folders {
            FileService::write_folders(&folders_lock)?;
        }
        Ok(())
    }

    #[must_use]
    pub fn get_folders_for_world(
        world_id: String,
        worlds: &RwLock<WorldStore>,
    ) -> Result<Vec<String>, AppError> {
        let worlds_lock = worlds.read().map_err(|_| ConcurrencyError::PoisonedLock)?;
        let world = worlds_lock
            .get(&world_id)
            .ok_or_else(|| EntityError::WorldNotFound(world_id))?;
        Ok(world.user_data.folders.clone())
    }

    pub fn set_folder_share(
        folder_name: String,
        folders: &RwLock<FolderStore>,
        share_id: String,
        ts: String,
    ) -> Result<(), AppError> {
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;

        let folder = folders_lock
            .get_mut(&folder_name)
            .ok_or_else(|| EntityError::FolderNotFound(folder_name))?;

        let time = ts
            .parse::<chrono::DateTime<chrono::Utc>>()
            .map_err(|_| EntityError::InvalidTimestamp(ts))?;

        folder.share = Some(crate::definitions::ShareInfo {
            id: share_id,
            expiry_time: time + chrono::Duration::days(30),
        });

        FileService::write_folders(&folders_lock)?;
        Ok(())
    }

    pub fn update_folder_share(
        folder_name: String,
        folders: &RwLock<FolderStore>,
    ) -> Result<Option<String>, AppError> {
        let mut folders_lock = folders
            .write()
            .map_err(|_| ConcurrencyError::PoisonedLock)?;

        let folder = folders_lock
            .get_mut(&folder_name)
            .ok_or_else(|| EntityError::FolderNotFound(folder_name.clone()))?;

        if let Some(ref share_info) = folder.share {
            if share_info.expiry_time <= chrono::Utc::now() {
                folder.share = None;
                log::info!(
                    "Share ID for folder '{}' has expired, setting share to None",
                    folder_name
                );
                FileService::write_folders(&folders_lock)?;
                Ok(None)
            } else {
                Ok(Some(share_info.id.clone()))
            }
        } else {
            Ok(None)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::definitions::Platform;
    use crate::definitions::{AuthCookies, FolderModel, PreferenceModel, WorldModel};
    use chrono::{NaiveDate, NaiveDateTime, NaiveTime};
    use std::sync::LazyLock;
    use std::sync::RwLock;

    static TEST_STATE: LazyLock<TestState> = LazyLock::new(|| TestState {
        preferences: RwLock::new(PreferenceModel::new()),
        folders: RwLock::new(FolderStore::new()),
        worlds: RwLock::new(WorldStore::new()),
        auth: RwLock::new(AuthCookies::new()),
    });

    struct TestState {
        preferences: RwLock<PreferenceModel>,
        folders: RwLock<FolderStore>,
        worlds: RwLock<WorldStore>,
        auth: RwLock<AuthCookies>,
    }

    fn add_test_world_to_state(
        world_id: String,
        worlds: &RwLock<WorldStore>,
    ) -> Result<(), AppError> {
        let world = WorldModel::new(WorldApiData {
            world_id: world_id.clone(),
            world_name: "Test World".to_string(),
            description: "Test Description".to_string(),
            author_name: "Test Author".to_string(),
            author_id: "test_author".to_string(),
            tags: vec!["Test Tag".to_string()],
            publication_date: Some(
                NaiveDateTime::new(
                    NaiveDate::from_ymd_opt(2024, 1, 1).unwrap(),
                    NaiveTime::from_hms_opt(0, 0, 0).unwrap(),
                )
                .and_local_timezone(chrono::Utc)
                .unwrap(),
            ),
            last_update: NaiveDateTime::new(
                NaiveDate::from_ymd_opt(2024, 1, 1).unwrap(),
                NaiveTime::from_hms_opt(0, 0, 0).unwrap(),
            )
            .and_local_timezone(chrono::Utc)
            .unwrap(),
            image_url: "".to_string(),
            capacity: 0,
            recommended_capacity: Some(0),
            visits: Some(0),
            favorites: 0,
            platform: vec![Platform::StandaloneWindows],
        });
        let mut worlds_lock = worlds.write().map_err(|_| ConcurrencyError::PoisonedLock)?;
        worlds_lock.insert(world_id, world);
        Ok(())
    }

    fn setup_test_state() -> TestState {
        TestState {
            preferences: RwLock::new(PreferenceModel::new()),
            folders: RwLock::new(FolderStore::new()),
            worlds: RwLock::new(WorldStore::new()),
            auth: RwLock::new(AuthCookies::new()),
        }
    }

    #[test]
    fn test_increment_folder_name() {
        let state = setup_test_state();
        let name = "Test Folder".to_string();

        // Test basic increment
        let result =
            FolderManager::increment_folder_name(name.clone(), &state.folders.read().unwrap());
        assert_eq!(result, "Test Folder");

        // Test increment with existing folder
        state
            .folders
            .write()
            .unwrap()
            .insert(name.clone(), FolderModel::new(name.clone()));
        let result = FolderManager::increment_folder_name(name, &state.folders.read().unwrap());
        assert_eq!(result, "Test Folder (1)");
    }

    #[test]
    fn test_increment_folder_name_numbered() {
        let state = setup_test_state();
        state.folders.write().unwrap().insert(
            "Test Folder".to_string(),
            FolderModel::new("Test Folder".to_string()),
        );
        let name = "Test Folder (1)".to_string();

        // Test increment of already numbered folder
        let result =
            FolderManager::increment_folder_name(name.clone(), &state.folders.read().unwrap());
        assert_eq!(result, "Test Folder (1)");

        // Test increment with existing numbered folder
        state
            .folders
            .write()
            .unwrap()
            .insert(name.clone(), FolderModel::new(name));
        let result = FolderManager::increment_folder_name(
            "Test Folder (1)".to_string(),
            &state.folders.read().unwrap(),
        );
        assert_eq!(result, "Test Folder (2)");
    }

    #[test]
    fn test_rename_folder_rejects_duplicate_target_without_panic() {
        let state = setup_test_state();
        {
            let mut folders = state.folders.write().unwrap();
            folders.insert("Alpha".to_string(), FolderModel::new("Alpha".to_string()));
            folders.insert("Beta".to_string(), FolderModel::new("Beta".to_string()));
        }

        // Renaming the last folder onto an existing folder must return DuplicateFolder (not panic or overwrite)
        let err = FolderManager::rename_folder(
            "Beta".to_string(),
            "Alpha".to_string(),
            &state.folders,
            &state.worlds,
            &state.preferences,
        )
        .unwrap_err();
        assert!(matches!(
            err,
            AppError::Entity(EntityError::DuplicateFolder(_))
        ));

        let folders = state.folders.read().unwrap();
        assert_eq!(folders.len(), 2);
        assert!(folders.contains_key("Alpha"));
        assert!(folders.contains_key("Beta"));
    }

    #[test]
    fn test_rename_folder_same_name_is_noop() {
        let state = setup_test_state();
        state
            .folders
            .write()
            .unwrap()
            .insert("Alpha".to_string(), FolderModel::new("Alpha".to_string()));

        let res = FolderManager::rename_folder(
            "Alpha".to_string(),
            "Alpha".to_string(),
            &state.folders,
            &state.worlds,
            &state.preferences,
        );
        assert!(res.is_ok());
    }

    #[test]
    fn test_create_folder() {
        let state = setup_test_state();
        let name = "Test Folder".to_string();

        let result = FolderManager::create_folder(name.clone(), &state.folders).unwrap();
        assert_eq!(result, name);

        // Test creating duplicate folder
        let result = FolderManager::create_folder(name, &state.folders).unwrap();
        assert_eq!(result, "Test Folder (1)");
    }

    #[test]
    fn test_delete_folder() {
        let state = setup_test_state();
        let name = "Test Folder".to_string();

        // Test delete existing folder
        let _ = FolderManager::create_folder(name.clone(), &state.folders).unwrap();
        let result = FolderManager::delete_folder(name, &state.folders, &state.worlds);
        if let Err(e) = result.clone() {
            log::error!("Error deleting folder: {}", e);
        }
        assert!(result.is_ok());

        // Test delete non-existent folder
        let result =
            FolderManager::delete_folder("NonExistent".to_string(), &state.folders, &state.worlds);
        assert!(result.is_err());
    }

    #[test]
    fn test_add_world_to_folder() {
        let state = setup_test_state();
        let folder_name = "Test Folder".to_string();
        let world_id = "test_world".to_string();
        add_test_world_to_state(world_id.clone(), &state.worlds).unwrap();

        let _ = FolderManager::create_folder(folder_name.clone(), &state.folders).unwrap();
        let result = FolderManager::add_world_to_folder(
            folder_name,
            world_id,
            &state.folders,
            &state.worlds,
        );
        if let Err(e) = result.clone() {
            log::error!("Error adding world to folder: {}", e);
        }
        assert!(result.is_ok());
    }

    #[test]
    fn test_remove_world_from_folder() {
        let state = setup_test_state();
        let folder_name = "Test Folder".to_string();
        let world_id = "test_world".to_string();
        add_test_world_to_state(world_id.clone(), &state.worlds).unwrap();

        let _ = FolderManager::create_folder(folder_name.clone(), &state.folders).unwrap();

        let _ = FolderManager::add_world_to_folder(
            folder_name.clone(),
            world_id.clone(),
            &state.folders,
            &state.worlds,
        )
        .unwrap();

        let result = FolderManager::remove_world_from_folder(
            folder_name,
            world_id,
            &state.folders,
            &state.worlds,
        );
        if let Err(e) = result.clone() {
            log::error!("Error removing world from folder: {}", e);
        }
        assert!(result.is_ok());
    }

    #[test]
    fn test_get_worlds() {
        let state = setup_test_state();
        let name = "Test Folder".to_string();
        let _ = FolderManager::create_folder(name.clone(), &state.folders).unwrap();
        let result = FolderManager::get_worlds(name, &state.folders, &state.worlds);
        if let Err(e) = result.clone() {
            log::error!("Error getting worlds: {}", e);
        }
        assert!(result.is_ok());
    }

    #[test]
    fn test_get_world() {
        let state = setup_test_state();
        let world_id = "test_world_123".to_string();
        let result = FolderManager::get_world(world_id, &state.worlds);
        assert!(result.is_err());
    }

    #[test]
    fn test_get_unclassified_worlds() {
        let state = setup_test_state();
        let world_id = "test_world_123".to_string();
        add_test_world_to_state(world_id.clone(), &state.worlds).unwrap();
        let result = FolderManager::get_unclassified_worlds(&state.worlds);
        if let Err(e) = result.clone() {
            log::error!("Error getting unclassified worlds: {}", e);
        }
        assert!(result.is_ok());
    }

    #[test]
    fn test_delete_world() {
        let state = setup_test_state();
        let world_id = "test_world_to_delete".to_string();
        let folder_name = "Test Folder".to_string();

        // Add a test world
        add_test_world_to_state(world_id.clone(), &state.worlds).unwrap();

        // Create a folder and add the world to it
        let _ = FolderManager::create_folder(folder_name.clone(), &state.folders).unwrap();
        let _ = FolderManager::add_world_to_folder(
            folder_name.clone(),
            world_id.clone(),
            &state.folders,
            &state.worlds,
        )
        .unwrap();

        // Verify world is in the folder
        let worlds_in_folder =
            FolderManager::get_worlds(folder_name.clone(), &state.folders, &state.worlds).unwrap();
        assert_eq!(worlds_in_folder.len(), 1);
        assert_eq!(worlds_in_folder[0].world_id, world_id);

        // Delete the world
        let result = FolderManager::delete_world(world_id.clone(), &state.folders, &state.worlds);
        assert!(result.is_ok());

        // Verify world is removed from the folder
        let worlds_in_folder =
            FolderManager::get_worlds(folder_name, &state.folders, &state.worlds).unwrap();
        assert_eq!(worlds_in_folder.len(), 0);

        // Verify the world is no longer in the worlds list
        let all_worlds = FolderManager::get_all_worlds(&state.worlds).unwrap();
        assert!(all_worlds.iter().find(|w| w.world_id == world_id).is_none());

        // Test deleting a non-existent world
        let non_existent_id = "non_existent_world".to_string();
        let result = FolderManager::delete_world(non_existent_id, &state.folders, &state.worlds);
        assert!(result.is_err());
    }

    #[test]
    fn test_delete_world_in_multiple_folders() {
        let state = setup_test_state();
        let world_id = "test_world_multi_folders".to_string();
        let folder1 = "Folder One".to_string();
        let folder2 = "Folder Two".to_string();

        // Add a test world
        add_test_world_to_state(world_id.clone(), &state.worlds).unwrap();

        // Create two folders and add the world to both
        let _ = FolderManager::create_folder(folder1.clone(), &state.folders).unwrap();
        let _ = FolderManager::create_folder(folder2.clone(), &state.folders).unwrap();

        let _ = FolderManager::add_world_to_folder(
            folder1.clone(),
            world_id.clone(),
            &state.folders,
            &state.worlds,
        )
        .unwrap();

        let _ = FolderManager::add_world_to_folder(
            folder2.clone(),
            world_id.clone(),
            &state.folders,
            &state.worlds,
        )
        .unwrap();

        // Verify world is in both folders
        let worlds_in_folder1 =
            FolderManager::get_worlds(folder1.clone(), &state.folders, &state.worlds).unwrap();
        assert_eq!(worlds_in_folder1.len(), 1);

        let worlds_in_folder2 =
            FolderManager::get_worlds(folder2.clone(), &state.folders, &state.worlds).unwrap();
        assert_eq!(worlds_in_folder2.len(), 1);

        // Delete the world
        let result = FolderManager::delete_world(world_id.clone(), &state.folders, &state.worlds);
        assert!(result.is_ok());

        // Verify world is removed from both folders
        let worlds_in_folder1 =
            FolderManager::get_worlds(folder1, &state.folders, &state.worlds).unwrap();
        assert_eq!(worlds_in_folder1.len(), 0);

        let worlds_in_folder2 =
            FolderManager::get_worlds(folder2, &state.folders, &state.worlds).unwrap();
        assert_eq!(worlds_in_folder2.len(), 0);
    }

    #[test]
    fn test_delete_hidden_world() {
        let state = setup_test_state();
        let world_id = "test_hidden_world".to_string();

        // Add a test world and hide it
        add_test_world_to_state(world_id.clone(), &state.worlds).unwrap();
        let _ = FolderManager::hide_world(world_id.clone(), &state.folders, &state.worlds).unwrap();

        // Verify the world is in hidden worlds
        let hidden_worlds = FolderManager::get_hidden_worlds(&state.worlds).unwrap();
        assert_eq!(hidden_worlds.len(), 1);
        assert_eq!(hidden_worlds[0].world_id, world_id);

        // Delete the hidden world
        let result = FolderManager::delete_world(world_id.clone(), &state.folders, &state.worlds);
        assert!(result.is_ok());

        // Verify the world is no longer in hidden worlds
        let hidden_worlds = FolderManager::get_hidden_worlds(&state.worlds).unwrap();
        assert_eq!(hidden_worlds.len(), 0);
    }
}
