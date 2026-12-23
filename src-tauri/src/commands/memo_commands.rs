use crate::AppState;
use tauri::State;

#[tauri::command]
#[specta::specta]
pub fn get_memo(world_id: String, state: State<'_, AppState>) -> Result<String, String> {
    let memo_manager = state.memo_manager.read().map_err(|e| e.to_string())?;
    let memo = memo_manager.get_memo(&world_id).unwrap_or("");
    Ok(memo.to_string())
}

#[tauri::command]
#[specta::specta]
pub fn set_memo_and_save(
    world_id: String,
    memo: String,
    state: State<'_, AppState>,
) -> Result<(), String> {
    let mut memo_manager = state.memo_manager.write().map_err(|e| e.to_string())?;
    memo_manager.set_memo(&world_id, &memo);
    memo_manager.save().map_err(|e| {
        log::error!("Error saving memo: {}", e);
        e.to_string()
    })?;
    Ok(())
}

#[tauri::command]
#[specta::specta]
pub fn search_memo_text(
    search_text: String,
    state: State<'_, AppState>,
) -> Result<Vec<String>, String> {
    let memo_manager = state.memo_manager.read().map_err(|e| e.to_string())?;
    Ok(memo_manager.search_memo_text(&search_text))
}
