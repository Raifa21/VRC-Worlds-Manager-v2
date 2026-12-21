use api::auth::VRChatAPIClientAuthenticator;
use commands::generate_tauri_specta_builder;
use definitions::{FolderModel, InitState, PreferenceModel, WorldModel};
use directories::BaseDirs;
use indexmap::IndexMap;
use services::ApiService;
use specta_typescript::{BigIntExportBehavior, Typescript};
use state::InitCell;
use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use tauri::async_runtime::Mutex;
use tauri::{AppHandle, Manager};
use tauri_plugin_updater::UpdaterExt;
use tauri_specta::collect_events;

use crate::services::memo_manager::MemoManager;
use crate::task::cancellable_task::TaskContainer;
use crate::task::definitions::TaskStatusChanged;
use crate::updater::update_handler::{UpdateChannel, UpdateHandler, UpdateProgress};

mod api;
mod backup;
mod changelog;
mod commands;
mod definitions;
mod errors;
mod logging;
mod migration;
mod services;
mod task;
mod updater;

pub type WorldStore = HashMap<String, WorldModel>;
pub type FolderStore = IndexMap<String, FolderModel>;

pub struct AppState {
    pub preferences: RwLock<PreferenceModel>,
    pub folders: RwLock<FolderStore>,
    pub worlds: RwLock<WorldStore>,
    pub init_state: tokio::sync::RwLock<InitState>,
    pub authenticator: tokio::sync::RwLock<VRChatAPIClientAuthenticator>,
    pub memo_manager: RwLock<MemoManager>,
}

static RATE_LIMIT_STORE: InitCell<RwLock<api::RateLimitStore>> = InitCell::new();

/// Application entry point for all platforms
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder =
        generate_tauri_specta_builder().events(collect_events![TaskStatusChanged, UpdateProgress]);

    #[cfg(debug_assertions)]
    builder
        .export(
            Typescript::default()
                .bigint(BigIntExportBehavior::Number)
                .header("/* eslint-disable */\n// @ts-nocheck"),
            "../src/lib/bindings.ts",
        )
        .expect("Failed to export typescript bindings");

    let mut tauri_builder = tauri::Builder::default();

    #[cfg(desktop)]
    {
        tauri_builder =
            tauri_builder.plugin(tauri_plugin_single_instance::init(|app, argv, _cwd| {
                log::info!("a new app instance was opened with {argv:?}");
                if let Some(window) = app.get_webview_window("main") {
                    let _ = window.set_focus();
                }
            }));
    }

    tauri_builder = tauri_builder.plugin(tauri_plugin_deep_link::init());

    tauri_builder
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(builder.invoke_handler())
        .plugin(
            tauri_plugin_log::Builder::new()
                .target({
                    let timestamp = chrono::Utc::now()
                        .format("%Y-%m-%d_%H-%M-%S.%6f")
                        .to_string();
                    let log_path = format!("vrc-worlds-manager-{}", timestamp);
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir {
                        file_name: Some(log_path),
                    })
                })
                .level(log::LevelFilter::Info)
                .build(),
        )
        .setup(move |app| {
            builder.mount_events(app);
            app.manage(app.handle().clone());

            app.manage(Arc::new(Mutex::new(TaskContainer::new(
                app.handle().clone(),
            ))));

            let handle = app.handle().clone();
            let logs_dir = handle.path().app_log_dir().unwrap();
            logging::purge_outdated_logs(&logs_dir).expect("Failed to purge outdated logs");

            let app_data_dir = handle.path().app_data_dir().unwrap_or_else(|_| {
                log::warn!(
                    "Could not resolve app data directory, using temp dir for rate limit data"
                );
                std::env::temp_dir()
            });
            let rate_limit_path = app_data_dir.join("rate_limits.json");
            RATE_LIMIT_STORE.set(RwLock::new(api::RateLimitStore::load(rate_limit_path)));
            log::info!("Rate limit store initialized");

            commands::patreon_cache::init_cache();
            log::info!("Patreon cache initialized");

            let app_state = match build_app_state() {
                Ok(state) => state,
                Err((state, e)) => {
                    log::error!("Failed to initialize app: {}", e);
                    state
                }
            };

            let update_channel = app_state
                .preferences
                .read()
                .expect("Failed to read preferences")
                .update_channel
                .clone();

            app.manage(app_state);
            app.manage(Arc::new(Mutex::new(get_update_handler(
                app.handle().clone(),
                &update_channel,
            ))));

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
    log::info!("Application started");
}

fn build_app_state() -> Result<AppState, (AppState, String)> {
    let fallback_state = |e: String| -> (AppState, String) {
        log::info!("Error initializing app: {}", e);
        (
            AppState {
                preferences: RwLock::new(PreferenceModel::new()),
                folders: RwLock::new(FolderStore::new()),
                worlds: RwLock::new(WorldStore::new()),
                init_state: tokio::sync::RwLock::new(InitState::error(e.clone())),
                authenticator: tokio::sync::RwLock::new(VRChatAPIClientAuthenticator::new(
                    String::new(),
                )),
                memo_manager: RwLock::new(MemoManager::empty()),
            },
            e,
        )
    };

    match services::initialize_service::initialize_app() {
        Ok((preferences, folders, worlds, cookies, init_state)) => {
            let memo_path = BaseDirs::new()
                .expect("Failed to get base directories")
                .data_local_dir()
                .join("VRC_Worlds_Manager_new")
                .join("memo.json");
            let memo_manager = match MemoManager::load(memo_path) {
                Ok(m) => m,
                Err(e) => return Err(fallback_state(e)),
            };

            log::info!("App initialized successfully");
            let cookie_store = ApiService::initialize_with_cookies(cookies);
            Ok(AppState {
                preferences: RwLock::new(preferences),
                folders: RwLock::new(folders),
                worlds: RwLock::new(worlds),
                init_state: tokio::sync::RwLock::new(init_state),
                authenticator: tokio::sync::RwLock::new(
                    VRChatAPIClientAuthenticator::from_cookie_store(cookie_store),
                ),
                memo_manager: RwLock::new(memo_manager),
            })
        }
        Err(e) => Err(fallback_state(e)),
    }
}

fn get_update_handler(app: AppHandle, channel: &UpdateChannel) -> UpdateHandler {
    tauri::async_runtime::block_on(async move {
        let mut update_handler = UpdateHandler::new(app);
        let result = update_handler.check_for_update(channel).await;

        if result.is_err() {
            log::error!("Failed to check for update: {}", result.unwrap_err());
        }

        update_handler
    })
}
