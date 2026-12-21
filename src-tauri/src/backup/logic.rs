use crate::backup::BackupMetaData;
use crate::services::FileService;
use crate::{FolderModel, FolderStore, WorldModel, WorldStore};
use chrono::Utc;
use std::fs::{self, File};
use std::io::{BufReader, BufWriter};
use std::path::Path;
use std::sync::RwLock;

pub fn restore_from_backup(
    backup_path: String,
    worlds: &RwLock<WorldStore>,
    folders: &RwLock<FolderStore>,
) -> Result<(), String> {
    log::info!("Restoring from backup: {}", backup_path);
    let backup_dir = Path::new(&backup_path);

    let worlds_path = backup_dir.join("worlds.json");
    let folders_path = backup_dir.join("folders.json");
    if worlds_path.exists() && folders_path.exists() {
        let file = File::open(&worlds_path).map_err(|e| e.to_string())?;
        let reader = BufReader::new(file);
        let worlds_data: Vec<WorldModel> = serde_json::from_reader(reader)
            .map_err(|e| format!("Failed to parse worlds.json: {}", e))?;

        let file = File::open(&folders_path).map_err(|e| e.to_string())?;
        let reader = BufReader::new(file);
        let folders_data: Vec<FolderModel> = serde_json::from_reader(reader)
            .map_err(|e| format!("Failed to parse folders.json: {}", e))?;

        // Build staged stores before taking locks or mutating in-memory state
        let mut new_worlds = WorldStore::with_capacity(worlds_data.len());
        for world in worlds_data {
            new_worlds.insert(world.api_data.world_id.clone(), world);
        }
        let mut new_folders = FolderStore::with_capacity(folders_data.len());
        for folder in folders_data {
            new_folders.insert(folder.folder_name.clone(), folder);
        }

        // Acquire folders before worlds to match global lock ordering and hold both across swap
        let mut folders_lock = folders.write().map_err(|e| {
            log::error!("Failed to acquire write lock for folders: {}", e);
            "Failed to acquire write lock for folders".to_string()
        })?;
        let mut worlds_lock = worlds.write().map_err(|e| {
            log::error!("Failed to acquire write lock for worlds: {}", e);
            "Failed to acquire write lock for worlds".to_string()
        })?;

        // Persist staged stores before mutating in-memory state; roll back worlds on disk if folders fail
        FileService::write_worlds(&new_worlds).map_err(|e| e.to_string())?;
        if let Err(e) = FileService::write_folders(&new_folders) {
            if let Err(rollback_err) = FileService::write_worlds(&worlds_lock) {
                log::error!(
                    "Failed to roll back worlds.json after folders.json write failure: {}",
                    rollback_err
                );
            }
            return Err(e.to_string());
        }

        *worlds_lock = new_worlds;
        log::info!("Restored {} worlds", worlds_lock.len());

        *folders_lock = new_folders;
        log::info!("Restored {} folders", folders_lock.len());
    } else {
        log::error!("Backup files not found in the specified path");
        return Err("Backup files not found in the specified path".to_string());
    }

    Ok(())
}

pub fn create_backup(
    backup_path: String,
    worlds: &RwLock<WorldStore>,
    folders: &RwLock<FolderStore>,
) -> Result<(), String> {
    log::info!("Creating backup");

    let backup_dir = Path::new(&backup_path);
    // Create timestamped backup folder
    let timestamp = Utc::now().format("%Y-%m-%d_%H-%M-%S").to_string();
    let backup_folder_name = format!("vrc_worlds_backup_{}", timestamp);
    let backup_folder = backup_dir.join(backup_folder_name);

    fs::create_dir_all(&backup_folder)
        .map_err(|e| format!("Failed to create backup folder: {}", e))?;

    // Hold both read locks in consistent folders-before-worlds order for a consistent snapshot
    let (num_folders, num_worlds) = {
        let folders_lock = folders
            .read()
            .map_err(|e| format!("Failed to acquire read lock for folders: {}", e))?;
        let worlds_lock = worlds
            .read()
            .map_err(|e| format!("Failed to acquire read lock for worlds: {}", e))?;

        let worlds_path = backup_folder.join("worlds.json");
        let file = File::create(&worlds_path).map_err(|e| e.to_string())?;
        let writer = BufWriter::new(file);
        let worlds_vec: Vec<&WorldModel> = worlds_lock.values().collect();
        serde_json::to_writer_pretty(writer, &worlds_vec)
            .map_err(|e| format!("Failed to write worlds data: {}", e))?;
        log::info!(
            "Backed up {} worlds to {}",
            worlds_lock.len(),
            worlds_path.display()
        );

        let folders_path = backup_folder.join("folders.json");
        let file = File::create(&folders_path).map_err(|e| e.to_string())?;
        let writer = BufWriter::new(file);
        let folders_vec: Vec<&FolderModel> = folders_lock.values().collect();
        serde_json::to_writer_pretty(writer, &folders_vec)
            .map_err(|e| format!("Failed to write folders data: {}", e))?;
        log::info!(
            "Backed up {} folders to {}",
            folders_lock.len(),
            folders_path.display()
        );

        (folders_lock.len() as u32, worlds_lock.len() as u32)
    };

    // Add a backup info file with metadata
    {
        let info_path = backup_folder.join("backup_info.json");
        let file = File::create(&info_path).map_err(|e| e.to_string())?;
        let writer = BufWriter::new(file);

        let info = BackupMetaData {
            date: timestamp,
            number_of_folders: num_folders,
            number_of_worlds: num_worlds,
            app_version: env!("CARGO_PKG_VERSION").to_string(),
        };
        serde_json::to_writer_pretty(writer, &info)
            .map_err(|e| format!("Failed to write backup info: {}", e))?;
    }

    log::info!("Backup created successfully at {}", backup_folder.display());
    Ok(())
}

pub fn get_backup_metadata(backup_path: String) -> Result<BackupMetaData, String> {
    log::info!("Getting backup metadata from: {}", backup_path);
    let backup_dir = Path::new(&backup_path);

    if !backup_dir.exists() {
        return Err("Backup directory does not exist".to_string());
    }

    let info_path = backup_dir.join("backup_info.json");
    if !info_path.exists() {
        return Err("Backup info file does not exist".to_string());
    }
    let file = File::open(&info_path).map_err(|e| e.to_string())?;
    let reader = BufReader::new(file);
    let metadata: BackupMetaData = serde_json::from_reader(reader)
        .map_err(|e| format!("Failed to parse backup info: {}", e))?;
    log::info!("Backup metadata retrieved successfully");
    Ok(metadata)
}
