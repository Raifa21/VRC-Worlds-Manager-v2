use std::{
    collections::HashMap,
    fs::File,
    io::{BufReader, BufWriter},
    path::PathBuf,
};

pub struct MemoManager {
    path: PathBuf,
    memo: HashMap<String, String>,
}

impl MemoManager {
    pub fn empty() -> Self {
        Self {
            path: PathBuf::new(),
            memo: HashMap::new(),
        }
    }

    pub fn load(path: PathBuf) -> Result<Self, String> {
        if !path.exists() {
            return Ok(Self {
                path,
                memo: HashMap::new(),
            });
        }

        let file = File::open(&path).map_err(|e| e.to_string())?;
        let reader = BufReader::new(file);
        let memo: HashMap<String, String> =
            serde_json::from_reader(reader).map_err(|e| e.to_string())?;

        Ok(Self { path, memo })
    }

    pub fn save(&self) -> Result<(), String> {
        if self.path.as_os_str().is_empty() {
            return Err("Memo storage path is not initialized".to_string());
        }
        let file = File::create(&self.path).map_err(|e| e.to_string())?;
        let writer = BufWriter::new(file);
        serde_json::to_writer_pretty(writer, &self.memo).map_err(|e| e.to_string())?;

        Ok(())
    }

    pub fn get_memo(&self, world_id: &str) -> Option<&str> {
        self.memo.get(world_id).map(|s| s.as_str())
    }

    pub fn set_memo(&mut self, world_id: &str, memo: &str) {
        self.memo.insert(world_id.to_string(), memo.to_string());
    }

    pub fn search_memo_text(&self, search_text: &str) -> Vec<String> {
        let search_text = search_text.to_lowercase();
        let results: Vec<String> = self
            .memo
            .iter()
            .filter_map(|(id, memo)| {
                if memo.to_lowercase().contains(&search_text) {
                    Some(id.clone())
                } else {
                    None
                }
            })
            .collect();

        results
    }
}

#[cfg(test)]
mod tests {
    use super::MemoManager;

    #[test]
    fn empty_memo_manager_refuses_to_save_without_path() {
        let mut manager = MemoManager::empty();
        manager.set_memo("wrld_123", "hello");
        let err = manager.save().unwrap_err();
        assert!(err.contains("not initialized"));
    }
}
