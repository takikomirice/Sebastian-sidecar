use crate::document_text::{build_document_text_record, should_reuse_document_text};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::{collections::HashMap, fs, path::PathBuf};

#[derive(Clone)]
pub struct SqliteRepository {
    database_path: PathBuf,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum AssetKind {
    Image,
    Document,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetFolderRecord {
    pub id: String,
    pub kind: AssetKind,
    pub path: String,
    pub added_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MaterialSetRecord {
    pub id: String,
    pub name: String,
    pub description: String,
    pub agent_instructions: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_used_at: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AssetRecord {
    pub id: String,
    pub file_path: String,
    pub file_name: String,
    pub parent_path: String,
    pub parent_folder_name: String,
    pub extension: String,
    pub modified_at: Option<String>,
    pub size: Option<i64>,
    pub indexed_at: String,
}

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DocumentTextStatus {
    Ready,
    Failed,
    Unsupported,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DocumentTextRecord {
    pub asset_id: String,
    pub file_path: String,
    pub extracted_text: String,
    pub extracted_at: String,
    pub source_modified_at: Option<String>,
    pub source_size: Option<i64>,
    pub status: DocumentTextStatus,
    pub error_message: Option<String>,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PartRecord {
    pub id: String,
    pub kind: String,
    pub title: String,
    pub category: String,
    pub tags_json: String,
    pub body: String,
    pub file_path: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub last_used_at: Option<String>,
    pub use_count: i64,
    pub is_favorite: bool,
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CommentRecord {
    pub id: String,
    pub comment_set_id: String,
    pub title: String,
    pub body: String,
    pub category: String,
    pub tags_json: String,
    pub is_favorite: bool,
    pub created_at: String,
    pub updated_at: String,
    pub last_used_at: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommentSetRecord {
    pub id: String,
    pub name: String,
    pub created_at: String,
    pub updated_at: String,
    pub last_used_at: Option<String>,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentMessageRecord {
    pub id: String,
    pub role: String,
    pub content: String,
    pub created_at: String,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentThreadRecord {
    pub id: String,
    pub material_set_id: String,
    pub title: String,
    pub messages: Vec<AgentMessageRecord>,
    pub answer_draft: String,
    pub instructions: String,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentArtifactRecord {
    pub id: String,
    pub chat_id: String,
    pub source_file_path: Option<String>,
    pub output_file_path: String,
    pub parent_artifact_id: Option<String>,
    pub created_at: String,
    pub prompt: String,
    pub status: String,
}

const DEFAULT_COMMENT_SET_ID: &str = "comment-set-uncategorized";
const DEFAULT_COMMENT_SET_NAME: &str = "未分類";
const DEFAULT_AGENT_MATERIAL_SET_ID: &str = "__all__";

impl AssetKind {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Image => "image",
            Self::Document => "document",
        }
    }

    fn folder_id(self, path: &str) -> String {
        format!("{}:{path}", self.as_str())
    }
}

impl DocumentTextStatus {
    fn as_str(self) -> &'static str {
        match self {
            Self::Ready => "ready",
            Self::Failed => "failed",
            Self::Unsupported => "unsupported",
        }
    }

    fn from_str(value: &str) -> Self {
        match value {
            "ready" => Self::Ready,
            "failed" => Self::Failed,
            "unsupported" => Self::Unsupported,
            _ => Self::Failed,
        }
    }
}

fn document_text_from_row(row: &rusqlite::Row<'_>) -> rusqlite::Result<DocumentTextRecord> {
    let status_text: String = row.get(6)?;

    Ok(DocumentTextRecord {
        asset_id: row.get(0)?,
        file_path: row.get(1)?,
        extracted_text: row.get(2)?,
        extracted_at: row.get(3)?,
        source_modified_at: row.get(4)?,
        source_size: row.get(5)?,
        status: DocumentTextStatus::from_str(&status_text),
        error_message: row.get(7)?,
    })
}

fn normalize_path_for_comparison(path: &str) -> String {
    path.replace('/', "\\")
        .trim_end_matches('\\')
        .to_lowercase()
}

fn is_path_inside_folder(file_path: &str, folder_path: &str) -> bool {
    let normalized_file_path = normalize_path_for_comparison(file_path);
    let normalized_folder_path = normalize_path_for_comparison(folder_path);

    normalized_file_path == normalized_folder_path
        || normalized_file_path.starts_with(&format!("{normalized_folder_path}\\"))
}

impl SqliteRepository {
    pub fn new(database_path: PathBuf) -> Result<Self, String> {
        if let Some(parent) = database_path.parent() {
            fs::create_dir_all(parent).map_err(|error| {
                format!("SQLite保存先ディレクトリを作成できませんでした: {error}")
            })?;
        }

        let repository = Self { database_path };
        repository.initialize()?;
        Ok(repository)
    }

    fn connection(&self) -> Result<Connection, String> {
        Connection::open(&self.database_path)
            .map_err(|error| format!("SQLiteデータベースを開けませんでした: {error}"))
    }

    fn initialize(&self) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute_batch(
                r#"
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS asset_folders (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'document')),
  path TEXT NOT NULL,
  added_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(kind, path)
);

CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('image', 'document')),
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  parent_path TEXT NOT NULL,
  parent_folder_name TEXT NOT NULL,
  extension TEXT NOT NULL,
  modified_at TEXT,
  size INTEGER,
  indexed_at TEXT NOT NULL,
  UNIQUE(kind, file_path)
);

CREATE INDEX IF NOT EXISTS idx_assets_kind_parent_path ON assets(kind, parent_path);
CREATE INDEX IF NOT EXISTS idx_assets_kind_file_name ON assets(kind, file_name);

CREATE TABLE IF NOT EXISTS document_texts (
  asset_id TEXT PRIMARY KEY,
  file_path TEXT NOT NULL UNIQUE,
  extracted_text TEXT NOT NULL,
  extracted_at TEXT NOT NULL,
  source_modified_at TEXT,
  source_size INTEGER,
  status TEXT NOT NULL CHECK (status IN ('ready', 'failed', 'unsupported')),
  error_message TEXT
);

CREATE INDEX IF NOT EXISTS idx_document_texts_file_path ON document_texts(file_path);
CREATE INDEX IF NOT EXISTS idx_document_texts_status ON document_texts(status);

CREATE TABLE IF NOT EXISTS parts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'text',
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  body TEXT NOT NULL,
  file_path TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT,
  use_count INTEGER NOT NULL DEFAULT 0,
  is_favorite INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_parts_updated_at ON parts(updated_at);
CREATE INDEX IF NOT EXISTS idx_parts_last_used_at ON parts(last_used_at);

CREATE TABLE IF NOT EXISTS comment_sets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_comment_sets_last_used_at ON comment_sets(last_used_at);

CREATE TABLE IF NOT EXISTS comments (
  id TEXT PRIMARY KEY,
  comment_set_id TEXT NOT NULL DEFAULT 'comment-set-uncategorized',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_comments_updated_at ON comments(updated_at);
CREATE INDEX IF NOT EXISTS idx_comments_last_used_at ON comments(last_used_at);
CREATE INDEX IF NOT EXISTS idx_comments_category ON comments(category);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS material_sets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  agent_instructions TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_material_sets_last_used_at ON material_sets(last_used_at);

CREATE TABLE IF NOT EXISTS material_set_folders (
  material_set_id TEXT NOT NULL,
  folder_id TEXT NOT NULL,
  PRIMARY KEY(material_set_id, folder_id),
  FOREIGN KEY(material_set_id) REFERENCES material_sets(id) ON DELETE CASCADE,
  FOREIGN KEY(folder_id) REFERENCES asset_folders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS material_set_parts (
  material_set_id TEXT NOT NULL,
  part_id TEXT NOT NULL,
  PRIMARY KEY(material_set_id, part_id),
  FOREIGN KEY(material_set_id) REFERENCES material_sets(id) ON DELETE CASCADE,
  FOREIGN KEY(part_id) REFERENCES parts(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  material_set_id TEXT NOT NULL DEFAULT '__all__',
  title TEXT NOT NULL,
  answer_draft TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_chat_created_at ON messages(chat_id, created_at);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_type TEXT NOT NULL,
  FOREIGN KEY(message_id) REFERENCES messages(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS artifacts (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  source_file_path TEXT,
  output_file_path TEXT NOT NULL,
  parent_artifact_id TEXT,
  created_at TEXT NOT NULL,
  prompt TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'discarded')),
  FOREIGN KEY(chat_id) REFERENCES chats(id) ON DELETE CASCADE,
  FOREIGN KEY(parent_artifact_id) REFERENCES artifacts(id) ON DELETE SET NULL
);
                "#,
            )
            .map_err(|error| format!("SQLiteスキーマを初期化できませんでした: {error}"))?;
        self.ensure_part_schema(&connection)?;
        self.ensure_comment_set_schema(&connection)?;
        self.ensure_agent_chat_schema(&connection)?;
        self.ensure_agent_artifact_schema(&connection)?;
        Ok(())
    }

    fn ensure_part_schema(&self, connection: &Connection) -> Result<(), String> {
        let columns = Self::table_columns(connection, "parts")?;

        if !columns.iter().any(|column_name| column_name == "kind") {
            connection
                .execute(
                    "ALTER TABLE parts ADD COLUMN kind TEXT NOT NULL DEFAULT 'text'",
                    [],
                )
                .map_err(|error| format!("SQLite partsへkindを追加できませんでした: {error}"))?;
        }

        if !columns.iter().any(|column_name| column_name == "file_path") {
            connection
                .execute("ALTER TABLE parts ADD COLUMN file_path TEXT", [])
                .map_err(|error| format!("SQLite partsへfile_pathを追加できませんでした: {error}"))?;
        }

        Ok(())
    }

    fn ensure_comment_set_schema(&self, connection: &Connection) -> Result<(), String> {
        let has_comment_set_id = connection
            .prepare("PRAGMA table_info(comments)")
            .map_err(|error| format!("SQLite commentsスキーマを確認できませんでした: {error}"))?
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(|error| format!("SQLite commentsスキーマを読み込めませんでした: {error}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite commentsスキーマ行を変換できませんでした: {error}"))?
            .iter()
            .any(|column_name| column_name == "comment_set_id");

        if !has_comment_set_id {
            connection
                .execute(
                    "ALTER TABLE comments ADD COLUMN comment_set_id TEXT NOT NULL DEFAULT 'comment-set-uncategorized'",
                    [],
                )
                .map_err(|error| format!("SQLite commentsへcomment_set_idを追加できませんでした: {error}"))?;
        }

        connection
            .execute(
                "CREATE INDEX IF NOT EXISTS idx_comments_comment_set_id ON comments(comment_set_id)",
                [],
            )
            .map_err(|error| format!("SQLite commentsのcomment_set_id indexを作成できませんでした: {error}"))?;

        connection
            .execute(
                r#"
INSERT INTO comment_sets(id, name, created_at, updated_at, last_used_at)
VALUES (?1, ?2, datetime('now'), datetime('now'), NULL)
ON CONFLICT(id) DO NOTHING
                "#,
                params![DEFAULT_COMMENT_SET_ID, DEFAULT_COMMENT_SET_NAME],
            )
            .map_err(|error| format!("SQLite default comment_setを保存できませんでした: {error}"))?;

        Ok(())
    }

    fn ensure_agent_artifact_schema(&self, connection: &Connection) -> Result<(), String> {
        let columns = Self::table_columns(connection, "artifacts")?;

        if !columns.iter().any(|column_name| column_name == "status") {
            connection
                .execute(
                    "ALTER TABLE artifacts ADD COLUMN status TEXT NOT NULL DEFAULT 'active'",
                    [],
                )
                .map_err(|error| format!("SQLite artifactsへstatusを追加できませんでした: {error}"))?;
        }

        connection
            .execute(
                "CREATE INDEX IF NOT EXISTS idx_artifacts_chat_created_at ON artifacts(chat_id, created_at)",
                [],
            )
            .map_err(|error| format!("SQLite artifactsのchat indexを作成できませんでした: {error}"))?;

        Ok(())
    }

    fn table_columns(connection: &Connection, table_name: &str) -> Result<Vec<String>, String> {
        connection
            .prepare(&format!("PRAGMA table_info({table_name})"))
            .map_err(|error| format!("SQLite {table_name}スキーマを確認できませんでした: {error}"))?
            .query_map([], |row| row.get::<_, String>(1))
            .map_err(|error| format!("SQLite {table_name}スキーマを読み込めませんでした: {error}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite {table_name}スキーマ行を変換できませんでした: {error}"))
    }

    fn ensure_agent_chat_schema(&self, connection: &Connection) -> Result<(), String> {
        let columns = Self::table_columns(connection, "chats")?;

        if !columns.iter().any(|column_name| column_name == "material_set_id") {
            connection
                .execute(
                    "ALTER TABLE chats ADD COLUMN material_set_id TEXT NOT NULL DEFAULT '__all__'",
                    [],
                )
                .map_err(|error| format!("SQLite chatsへmaterial_set_idを追加できませんでした: {error}"))?;
        }

        if !columns.iter().any(|column_name| column_name == "answer_draft") {
            connection
                .execute("ALTER TABLE chats ADD COLUMN answer_draft TEXT NOT NULL DEFAULT ''", [])
                .map_err(|error| format!("SQLite chatsへanswer_draftを追加できませんでした: {error}"))?;
        }

        if !columns.iter().any(|column_name| column_name == "instructions") {
            connection
                .execute("ALTER TABLE chats ADD COLUMN instructions TEXT NOT NULL DEFAULT ''", [])
                .map_err(|error| format!("SQLite chatsへinstructionsを追加できませんでした: {error}"))?;
        }

        connection
            .execute(
                "CREATE INDEX IF NOT EXISTS idx_chats_material_set_updated_at ON chats(material_set_id, updated_at)",
                [],
            )
            .map_err(|error| format!("SQLite chatsのmaterial_set_id indexを作成できませんでした: {error}"))?;

        Ok(())
    }

    pub fn set_app_meta(&self, key: &str, value: &str) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO app_meta(key, value)
VALUES (?1, ?2)
ON CONFLICT(key) DO UPDATE SET value = excluded.value
                "#,
                params![key, value],
            )
            .map_err(|error| format!("SQLite app_metaを保存できませんでした: {error}"))?;
        Ok(())
    }

    pub fn get_app_meta(&self, key: &str) -> Result<Option<String>, String> {
        let connection = self.connection()?;
        connection
            .query_row(
                "SELECT value FROM app_meta WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| format!("SQLite app_metaを読み込めませんでした: {error}"))
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO settings(key, value)
VALUES (?1, ?2)
ON CONFLICT(key) DO UPDATE SET value = excluded.value
                "#,
                params![key, value],
            )
            .map_err(|error| format!("SQLite settingsを保存できませんでした: {error}"))?;
        Ok(())
    }

    pub fn get_setting(&self, key: &str) -> Result<Option<String>, String> {
        let connection = self.connection()?;
        connection
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![key],
                |row| row.get(0),
            )
            .optional()
            .map_err(|error| format!("SQLite settingsを読み込めませんでした: {error}"))
    }

    pub fn upsert_asset_folder(
        &self,
        kind: AssetKind,
        path: &str,
        added_at: &str,
        updated_at: &str,
    ) -> Result<(), String> {
        let connection = self.connection()?;
        let id = kind.folder_id(path);
        connection
            .execute(
                r#"
INSERT INTO asset_folders(id, kind, path, added_at, updated_at)
VALUES (?1, ?2, ?3, ?4, ?5)
ON CONFLICT(kind, path) DO UPDATE SET updated_at = excluded.updated_at
                "#,
                params![id, kind.as_str(), path, added_at, updated_at],
            )
            .map_err(|error| format!("SQLite asset_foldersを保存できませんでした: {error}"))?;
        Ok(())
    }

    pub fn list_asset_folders(&self, kind: AssetKind) -> Result<Vec<AssetFolderRecord>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT id, kind, path, added_at, updated_at
FROM asset_folders
WHERE kind = ?1
ORDER BY added_at ASC, path ASC
                "#,
            )
            .map_err(|error| {
                format!("SQLite asset_foldersクエリを準備できませんでした: {error}")
            })?;
        let rows = statement
            .query_map(params![kind.as_str()], |row| {
                Ok(AssetFolderRecord {
                    id: row.get(0)?,
                    kind,
                    path: row.get(2)?,
                    added_at: row.get(3)?,
                    updated_at: row.get(4)?,
                })
            })
            .map_err(|error| format!("SQLite asset_foldersを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite asset_folders行を変換できませんでした: {error}"))
    }

    pub fn replace_assets(&self, kind: AssetKind, assets: &[AssetRecord]) -> Result<(), String> {
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("SQLite assets更新を開始できませんでした: {error}"))?;
        transaction
            .execute("DELETE FROM assets WHERE kind = ?1", params![kind.as_str()])
            .map_err(|error| format!("SQLite assetsを置き換えできませんでした: {error}"))?;

        {
            let mut statement = transaction
                .prepare(
                    r#"
INSERT INTO assets(
  id,
  kind,
  file_path,
  file_name,
  parent_path,
  parent_folder_name,
  extension,
  modified_at,
  size,
  indexed_at
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                    "#,
                )
                .map_err(|error| {
                    format!("SQLite assets保存クエリを準備できませんでした: {error}")
                })?;

            for asset in assets {
                statement
                    .execute(params![
                        asset.id,
                        kind.as_str(),
                        asset.file_path,
                        asset.file_name,
                        asset.parent_path,
                        asset.parent_folder_name,
                        asset.extension,
                        asset.modified_at,
                        asset.size,
                        asset.indexed_at,
                    ])
                    .map_err(|error| format!("SQLite assetを保存できませんでした: {error}"))?;
            }
        }

        transaction
            .commit()
            .map_err(|error| format!("SQLite assets更新を確定できませんでした: {error}"))?;
        Ok(())
    }

    pub fn list_assets(&self, kind: AssetKind) -> Result<Vec<AssetRecord>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT id, file_path, file_name, parent_path, parent_folder_name, extension, modified_at, size, indexed_at
FROM assets
WHERE kind = ?1
ORDER BY modified_at DESC, file_name ASC
                "#,
            )
            .map_err(|error| format!("SQLite assetsクエリを準備できませんでした: {error}"))?;
        let rows = statement
            .query_map(params![kind.as_str()], |row| {
                Ok(AssetRecord {
                    id: row.get(0)?,
                    file_path: row.get(1)?,
                    file_name: row.get(2)?,
                    parent_path: row.get(3)?,
                    parent_folder_name: row.get(4)?,
                    extension: row.get(5)?,
                    modified_at: row.get(6)?,
                    size: row.get(7)?,
                    indexed_at: row.get(8)?,
                })
            })
            .map_err(|error| format!("SQLite assetsを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite assets行を変換できませんでした: {error}"))
    }

    pub fn get_document_text(&self, file_path: &str) -> Result<Option<DocumentTextRecord>, String> {
        let connection = self.connection()?;
        connection
            .query_row(
                r#"
SELECT asset_id, file_path, extracted_text, extracted_at, source_modified_at, source_size, status, error_message
FROM document_texts
WHERE file_path = ?1
                "#,
                params![file_path],
                document_text_from_row,
            )
            .optional()
            .map_err(|error| format!("SQLite document_textsを読み込めませんでした: {error}"))
    }

    pub fn list_document_texts(&self) -> Result<Vec<DocumentTextRecord>, String> {
        let connection = self.connection()?;
        Self::list_document_texts_from_connection(&connection)
    }

    pub fn extract_document_text(
        &self,
        asset: &AssetRecord,
        extracted_at: &str,
    ) -> Result<DocumentTextRecord, String> {
        if let Some(existing) = self.get_document_text(&asset.file_path)? {
            if should_reuse_document_text(&existing, asset) {
                return Ok(existing);
            }
        }

        let record = build_document_text_record(asset, extracted_at);
        self.upsert_document_text(&record)?;
        Ok(record)
    }

    pub fn refresh_document_texts_all(
        &self,
        assets: &[AssetRecord],
        extracted_at: &str,
    ) -> Result<Vec<DocumentTextRecord>, String> {
        let mut connection = self.connection()?;
        let existing_by_file_path = Self::list_document_texts_from_connection(&connection)?
            .into_iter()
            .map(|record| (record.file_path.clone(), record))
            .collect::<HashMap<_, _>>();
        let records = assets
            .iter()
            .map(|asset| {
                existing_by_file_path
                    .get(&asset.file_path)
                    .filter(|existing| should_reuse_document_text(existing, asset))
                    .cloned()
                    .unwrap_or_else(|| build_document_text_record(asset, extracted_at))
            })
            .collect::<Vec<_>>();
        let transaction = connection
            .transaction()
            .map_err(|error| format!("SQLite document_texts更新を開始できませんでした: {error}"))?;
        transaction
            .execute("DELETE FROM document_texts", [])
            .map_err(|error| format!("SQLite document_textsを置き換えできませんでした: {error}"))?;
        Self::insert_document_texts(&transaction, &records)?;
        transaction
            .commit()
            .map_err(|error| format!("SQLite document_texts更新を確定できませんでした: {error}"))?;

        Ok(records)
    }

    pub fn refresh_document_texts_for_folders(
        &self,
        folder_paths: &[String],
        assets: &[AssetRecord],
        extracted_at: &str,
    ) -> Result<Vec<DocumentTextRecord>, String> {
        if folder_paths.is_empty() {
            return Ok(Vec::new());
        }

        let mut connection = self.connection()?;
        let existing_by_file_path = Self::list_document_texts_from_connection(&connection)?
            .into_iter()
            .map(|record| (record.file_path.clone(), record))
            .collect::<HashMap<_, _>>();
        let target_existing_file_paths = existing_by_file_path
            .keys()
            .filter(|file_path| {
                folder_paths
                    .iter()
                    .any(|folder_path| is_path_inside_folder(file_path, folder_path))
            })
            .cloned()
            .collect::<Vec<_>>();
        let records = assets
            .iter()
            .filter(|asset| {
                folder_paths
                    .iter()
                    .any(|folder_path| is_path_inside_folder(&asset.file_path, folder_path))
            })
            .map(|asset| {
                existing_by_file_path
                    .get(&asset.file_path)
                    .filter(|existing| should_reuse_document_text(existing, asset))
                    .cloned()
                    .unwrap_or_else(|| build_document_text_record(asset, extracted_at))
            })
            .collect::<Vec<_>>();
        let transaction = connection
            .transaction()
            .map_err(|error| format!("SQLite document_texts更新を開始できませんでした: {error}"))?;

        {
            let mut delete_statement = transaction
                .prepare("DELETE FROM document_texts WHERE file_path = ?1")
                .map_err(|error| {
                    format!("SQLite document_texts削除クエリを準備できませんでした: {error}")
                })?;

            for file_path in target_existing_file_paths {
                delete_statement
                    .execute(params![file_path])
                    .map_err(|error| {
                        format!("SQLite document_textsを部分削除できませんでした: {error}")
                    })?;
            }
        }

        Self::insert_document_texts(&transaction, &records)?;
        transaction
            .commit()
            .map_err(|error| format!("SQLite document_texts更新を確定できませんでした: {error}"))?;

        Ok(records)
    }

    fn upsert_document_text(&self, record: &DocumentTextRecord) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO document_texts(
  asset_id,
  file_path,
  extracted_text,
  extracted_at,
  source_modified_at,
  source_size,
  status,
  error_message
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
ON CONFLICT(file_path) DO UPDATE SET
  asset_id = excluded.asset_id,
  extracted_text = excluded.extracted_text,
  extracted_at = excluded.extracted_at,
  source_modified_at = excluded.source_modified_at,
  source_size = excluded.source_size,
  status = excluded.status,
  error_message = excluded.error_message
                "#,
                params![
                    record.asset_id,
                    record.file_path,
                    record.extracted_text,
                    record.extracted_at,
                    record.source_modified_at,
                    record.source_size,
                    record.status.as_str(),
                    record.error_message,
                ],
            )
            .map_err(|error| format!("SQLite document_textを保存できませんでした: {error}"))?;
        Ok(())
    }

    fn list_document_texts_from_connection(
        connection: &Connection,
    ) -> Result<Vec<DocumentTextRecord>, String> {
        let mut statement = connection
            .prepare(
                r#"
SELECT asset_id, file_path, extracted_text, extracted_at, source_modified_at, source_size, status, error_message
FROM document_texts
ORDER BY extracted_at DESC, file_path ASC
                "#,
            )
            .map_err(|error| {
                format!("SQLite document_textsクエリを準備できませんでした: {error}")
            })?;
        let rows = statement
            .query_map([], document_text_from_row)
            .map_err(|error| format!("SQLite document_textsを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite document_texts行を変換できませんでした: {error}"))
    }

    fn insert_document_texts(
        connection: &Connection,
        records: &[DocumentTextRecord],
    ) -> Result<(), String> {
        let mut statement = connection
            .prepare(
                r#"
INSERT INTO document_texts(
  asset_id,
  file_path,
  extracted_text,
  extracted_at,
  source_modified_at,
  source_size,
  status,
  error_message
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                "#,
            )
            .map_err(|error| {
                format!("SQLite document_texts保存クエリを準備できませんでした: {error}")
            })?;

        for record in records {
            statement
                .execute(params![
                    record.asset_id,
                    record.file_path,
                    record.extracted_text,
                    record.extracted_at,
                    record.source_modified_at,
                    record.source_size,
                    record.status.as_str(),
                    record.error_message,
                ])
                .map_err(|error| format!("SQLite document_textを保存できませんでした: {error}"))?;
        }

        Ok(())
    }

    pub fn save_part(&self, part: &PartRecord) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO parts(
  id,
  kind,
  title,
  category,
  tags_json,
  body,
  file_path,
  created_at,
  updated_at,
  last_used_at,
  use_count,
  is_favorite
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
ON CONFLICT(id) DO UPDATE SET
  kind = excluded.kind,
  title = excluded.title,
  category = excluded.category,
  tags_json = excluded.tags_json,
  body = excluded.body,
  file_path = excluded.file_path,
  created_at = excluded.created_at,
  updated_at = excluded.updated_at,
  last_used_at = excluded.last_used_at,
  use_count = excluded.use_count,
  is_favorite = excluded.is_favorite
                "#,
                params![
                    part.id,
                    part.kind,
                    part.title,
                    part.category,
                    part.tags_json,
                    part.body,
                    part.file_path,
                    part.created_at,
                    part.updated_at,
                    part.last_used_at,
                    part.use_count,
                    if part.is_favorite { 1 } else { 0 },
                ],
            )
            .map_err(|error| format!("SQLite partsを保存できませんでした: {error}"))?;
        Ok(())
    }

    pub fn list_parts(&self) -> Result<Vec<PartRecord>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT id, kind, title, category, tags_json, body, file_path, created_at, updated_at, last_used_at, use_count, is_favorite
FROM parts
ORDER BY updated_at DESC, id ASC
                "#,
            )
            .map_err(|error| format!("SQLite partsクエリを準備できませんでした: {error}"))?;
        let rows = statement
            .query_map([], |row| {
                let is_favorite: i64 = row.get(11)?;
                let kind: String = row.get(1)?;
                let normalized_kind = if kind == "docx" { "docx" } else { "text" };

                Ok(PartRecord {
                    id: row.get(0)?,
                    kind: normalized_kind.to_string(),
                    title: row.get(2)?,
                    category: row.get(3)?,
                    tags_json: row.get(4)?,
                    body: row.get(5)?,
                    file_path: row.get(6)?,
                    created_at: row.get(7)?,
                    updated_at: row.get(8)?,
                    last_used_at: row.get(9)?,
                    use_count: row.get(10)?,
                    is_favorite: is_favorite != 0,
                })
            })
            .map_err(|error| format!("SQLite partsを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite parts行を変換できませんでした: {error}"))
    }

    pub fn delete_part(&self, id: &str) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute("DELETE FROM parts WHERE id = ?1", params![id])
            .map_err(|error| format!("SQLite partを削除できませんでした: {error}"))?;
        Ok(())
    }

    pub fn save_comment(&self, comment: &CommentRecord) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO comments(
  id,
  comment_set_id,
  title,
  body,
  category,
  tags_json,
  is_favorite,
  created_at,
  updated_at,
  last_used_at
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
ON CONFLICT(id) DO UPDATE SET
  comment_set_id = excluded.comment_set_id,
  title = excluded.title,
  body = excluded.body,
  category = excluded.category,
  tags_json = excluded.tags_json,
  is_favorite = excluded.is_favorite,
  created_at = excluded.created_at,
  updated_at = excluded.updated_at,
  last_used_at = excluded.last_used_at
                "#,
                params![
                    comment.id,
                    comment.comment_set_id,
                    comment.title,
                    comment.body,
                    comment.category,
                    comment.tags_json,
                    if comment.is_favorite { 1 } else { 0 },
                    comment.created_at,
                    comment.updated_at,
                    comment.last_used_at,
                ],
            )
            .map_err(|error| format!("SQLite commentsを保存できませんでした: {error}"))?;
        Ok(())
    }

    pub fn list_comments(&self) -> Result<Vec<CommentRecord>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT id, comment_set_id, title, body, category, tags_json, is_favorite, created_at, updated_at, last_used_at
FROM comments
ORDER BY is_favorite DESC, COALESCE(last_used_at, updated_at) DESC, id ASC
                "#,
            )
            .map_err(|error| format!("SQLite commentsクエリを準備できませんでした: {error}"))?;
        let rows = statement
            .query_map([], |row| {
                let is_favorite: i64 = row.get(6)?;

                Ok(CommentRecord {
                    id: row.get(0)?,
                    comment_set_id: row.get(1)?,
                    title: row.get(2)?,
                    body: row.get(3)?,
                    category: row.get(4)?,
                    tags_json: row.get(5)?,
                    is_favorite: is_favorite != 0,
                    created_at: row.get(7)?,
                    updated_at: row.get(8)?,
                    last_used_at: row.get(9)?,
                })
            })
            .map_err(|error| format!("SQLite commentsを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite comments行を変換できませんでした: {error}"))
    }

    pub fn update_comment_last_used_at(
        &self,
        id: &str,
        last_used_at: &str,
    ) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                "UPDATE comments SET last_used_at = ?2 WHERE id = ?1",
                params![id, last_used_at],
            )
            .map_err(|error| format!("SQLite commentの使用日時を更新できませんでした: {error}"))?;
        Ok(())
    }

    pub fn delete_comment(&self, id: &str) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute("DELETE FROM comments WHERE id = ?1", params![id])
            .map_err(|error| format!("SQLite commentを削除できませんでした: {error}"))?;
        Ok(())
    }

    pub fn save_comment_set(&self, comment_set: &CommentSetRecord) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO comment_sets(id, name, created_at, updated_at, last_used_at)
VALUES (?1, ?2, ?3, ?4, ?5)
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  updated_at = excluded.updated_at,
  last_used_at = excluded.last_used_at
                "#,
                params![
                    comment_set.id,
                    comment_set.name,
                    comment_set.created_at,
                    comment_set.updated_at,
                    comment_set.last_used_at,
                ],
            )
            .map_err(|error| format!("SQLite comment_setsを保存できませんでした: {error}"))?;
        Ok(())
    }

    pub fn list_comment_sets(&self) -> Result<Vec<CommentSetRecord>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT id, name, created_at, updated_at, last_used_at
FROM comment_sets
ORDER BY CASE WHEN id = 'comment-set-uncategorized' THEN 0 ELSE 1 END,
         COALESCE(last_used_at, updated_at) DESC,
         name ASC
                "#,
            )
            .map_err(|error| format!("SQLite comment_setsクエリを準備できませんでした: {error}"))?;
        let rows = statement
            .query_map([], |row| {
                Ok(CommentSetRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    created_at: row.get(2)?,
                    updated_at: row.get(3)?,
                    last_used_at: row.get(4)?,
                })
            })
            .map_err(|error| format!("SQLite comment_setsを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite comment_sets行を変換できませんでした: {error}"))
    }

    pub fn delete_comment_set(&self, id: &str) -> Result<(), String> {
        if id == DEFAULT_COMMENT_SET_ID {
            return Ok(());
        }

        let mut connection = self.connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("SQLite comment_set削除を開始できませんでした: {error}"))?;
        transaction
            .execute(
                "UPDATE comments SET comment_set_id = ?2 WHERE comment_set_id = ?1",
                params![id, DEFAULT_COMMENT_SET_ID],
            )
            .map_err(|error| {
                format!("SQLite comment_set内コメントを未分類へ移動できませんでした: {error}")
            })?;
        transaction
            .execute("DELETE FROM comment_sets WHERE id = ?1", params![id])
            .map_err(|error| format!("SQLite comment_setを削除できませんでした: {error}"))?;
        transaction
            .commit()
            .map_err(|error| format!("SQLite comment_set削除を確定できませんでした: {error}"))?;
        Ok(())
    }

    pub fn save_material_set(&self, material_set: &MaterialSetRecord) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO material_sets(
  id,
  name,
  description,
  agent_instructions,
  created_at,
  updated_at,
  last_used_at
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
ON CONFLICT(id) DO UPDATE SET
  name = excluded.name,
  description = excluded.description,
  agent_instructions = excluded.agent_instructions,
  updated_at = excluded.updated_at,
  last_used_at = excluded.last_used_at
                "#,
                params![
                    material_set.id,
                    material_set.name,
                    material_set.description,
                    material_set.agent_instructions,
                    material_set.created_at,
                    material_set.updated_at,
                    material_set.last_used_at,
                ],
            )
            .map_err(|error| format!("SQLite material_setsを保存できませんでした: {error}"))?;
        Ok(())
    }

    pub fn list_material_sets(&self) -> Result<Vec<MaterialSetRecord>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT id, name, description, agent_instructions, created_at, updated_at, last_used_at
FROM material_sets
ORDER BY COALESCE(last_used_at, updated_at) DESC, name ASC
                "#,
            )
            .map_err(|error| {
                format!("SQLite material_setsクエリを準備できませんでした: {error}")
            })?;
        let rows = statement
            .query_map([], |row| {
                Ok(MaterialSetRecord {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    description: row.get(2)?,
                    agent_instructions: row.get(3)?,
                    created_at: row.get(4)?,
                    updated_at: row.get(5)?,
                    last_used_at: row.get(6)?,
                })
            })
            .map_err(|error| format!("SQLite material_setsを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite material_sets行を変換できませんでした: {error}"))
    }

    pub fn delete_material_set(&self, id: &str) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute("DELETE FROM material_sets WHERE id = ?1", params![id])
            .map_err(|error| format!("SQLite material_setを削除できませんでした: {error}"))?;
        Ok(())
    }

    pub fn add_material_set_folder(
        &self,
        material_set_id: &str,
        folder_id: &str,
    ) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO material_set_folders(material_set_id, folder_id)
VALUES (?1, ?2)
ON CONFLICT(material_set_id, folder_id) DO NOTHING
                "#,
                params![material_set_id, folder_id],
            )
            .map_err(|error| {
                format!("SQLite material_set_foldersを保存できませんでした: {error}")
            })?;
        Ok(())
    }

    pub fn replace_material_set_folders(
        &self,
        material_set_id: &str,
        folder_ids: &[String],
    ) -> Result<(), String> {
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("SQLite material_set_folders更新を開始できませんでした: {error}"))?;
        transaction
            .execute(
                "DELETE FROM material_set_folders WHERE material_set_id = ?1",
                params![material_set_id],
            )
            .map_err(|error| format!("SQLite material_set_foldersを削除できませんでした: {error}"))?;

        {
            let mut statement = transaction
                .prepare(
                    r#"
INSERT INTO material_set_folders(material_set_id, folder_id)
VALUES (?1, ?2)
ON CONFLICT(material_set_id, folder_id) DO NOTHING
                    "#,
                )
                .map_err(|error| {
                    format!("SQLite material_set_folders保存クエリを準備できませんでした: {error}")
                })?;

            for folder_id in folder_ids {
                statement
                    .execute(params![material_set_id, folder_id])
                    .map_err(|error| {
                        format!("SQLite material_set_foldersを保存できませんでした: {error}")
                    })?;
            }
        }

        transaction
            .commit()
            .map_err(|error| format!("SQLite material_set_folders更新を確定できませんでした: {error}"))?;
        Ok(())
    }

    pub fn list_material_set_folders(
        &self,
        material_set_id: &str,
    ) -> Result<Vec<AssetFolderRecord>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT asset_folders.id, asset_folders.kind, asset_folders.path, asset_folders.added_at, asset_folders.updated_at
FROM material_set_folders
JOIN asset_folders ON asset_folders.id = material_set_folders.folder_id
WHERE material_set_folders.material_set_id = ?1
ORDER BY asset_folders.kind ASC, asset_folders.added_at ASC, asset_folders.path ASC
                "#,
            )
            .map_err(|error| format!("SQLite material_set_foldersクエリを準備できませんでした: {error}"))?;
        let rows = statement
            .query_map(params![material_set_id], |row| {
                let kind_text: String = row.get(1)?;
                let kind = if kind_text == "document" {
                    AssetKind::Document
                } else {
                    AssetKind::Image
                };

                Ok(AssetFolderRecord {
                    id: row.get(0)?,
                    kind,
                    path: row.get(2)?,
                    added_at: row.get(3)?,
                    updated_at: row.get(4)?,
                })
            })
            .map_err(|error| {
                format!("SQLite material_set_foldersを読み込めませんでした: {error}")
            })?;

        rows.collect::<Result<Vec<_>, _>>().map_err(|error| {
            format!("SQLite material_set_folders行を変換できませんでした: {error}")
        })
    }

    pub fn add_material_set_part(
        &self,
        material_set_id: &str,
        part_id: &str,
    ) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO material_set_parts(material_set_id, part_id)
VALUES (?1, ?2)
ON CONFLICT(material_set_id, part_id) DO NOTHING
                "#,
                params![material_set_id, part_id],
            )
            .map_err(|error| format!("SQLite material_set_partsを保存できませんでした: {error}"))?;
        Ok(())
    }

    pub fn list_material_set_part_ids(&self, material_set_id: &str) -> Result<Vec<String>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT part_id
FROM material_set_parts
WHERE material_set_id = ?1
ORDER BY part_id ASC
                "#,
            )
            .map_err(|error| {
                format!("SQLite material_set_partsクエリを準備できませんでした: {error}")
            })?;
        let rows = statement
            .query_map(params![material_set_id], |row| row.get(0))
            .map_err(|error| format!("SQLite material_set_partsを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite material_set_parts行を変換できませんでした: {error}"))
    }

    fn list_messages_for_chat(
        connection: &Connection,
        chat_id: &str,
    ) -> Result<Vec<AgentMessageRecord>, String> {
        let mut statement = connection
            .prepare(
                r#"
SELECT id, role, content, created_at
FROM messages
WHERE chat_id = ?1
ORDER BY created_at ASC, id ASC
                "#,
            )
            .map_err(|error| format!("SQLite messagesクエリを準備できませんでした: {error}"))?;
        let rows = statement
            .query_map(params![chat_id], |row| {
                Ok(AgentMessageRecord {
                    id: row.get(0)?,
                    role: row.get(1)?,
                    content: row.get(2)?,
                    created_at: row.get(3)?,
                })
            })
            .map_err(|error| format!("SQLite messagesを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite messages行を変換できませんでした: {error}"))
    }

    pub fn list_agent_threads(
        &self,
        material_set_id: &str,
    ) -> Result<Vec<AgentThreadRecord>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT id, material_set_id, title, answer_draft, instructions, created_at, updated_at
FROM chats
WHERE material_set_id = ?1
ORDER BY updated_at DESC, title ASC
                "#,
            )
            .map_err(|error| format!("SQLite chatsクエリを準備できませんでした: {error}"))?;
        let rows = statement
            .query_map(params![material_set_id], |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                ))
            })
            .map_err(|error| format!("SQLite chatsを読み込めませんでした: {error}"))?;

        let chat_rows = rows
            .collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite chats行を変換できませんでした: {error}"))?;
        let mut threads = Vec::with_capacity(chat_rows.len());

        for (id, material_set_id, title, answer_draft, instructions, created_at, updated_at) in
            chat_rows
        {
            threads.push(AgentThreadRecord {
                messages: Self::list_messages_for_chat(&connection, &id)?,
                id,
                material_set_id,
                title,
                answer_draft,
                instructions,
                created_at,
                updated_at,
            });
        }

        Ok(threads)
    }

    pub fn save_agent_thread(&self, thread: &AgentThreadRecord) -> Result<(), String> {
        let mut connection = self.connection()?;
        let transaction = connection
            .transaction()
            .map_err(|error| format!("SQLite chat保存を開始できませんでした: {error}"))?;

        transaction
            .execute(
                r#"
INSERT INTO chats(
  id,
  material_set_id,
  title,
  answer_draft,
  instructions,
  created_at,
  updated_at
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
ON CONFLICT(id) DO UPDATE SET
  material_set_id = excluded.material_set_id,
  title = excluded.title,
  answer_draft = excluded.answer_draft,
  instructions = excluded.instructions,
  created_at = excluded.created_at,
  updated_at = excluded.updated_at
                "#,
                params![
                    thread.id,
                    if thread.material_set_id.trim().is_empty() {
                        DEFAULT_AGENT_MATERIAL_SET_ID
                    } else {
                        thread.material_set_id.as_str()
                    },
                    thread.title,
                    thread.answer_draft,
                    thread.instructions,
                    thread.created_at,
                    thread.updated_at,
                ],
            )
            .map_err(|error| format!("SQLite chatを保存できませんでした: {error}"))?;
        transaction
            .execute("DELETE FROM messages WHERE chat_id = ?1", params![thread.id])
            .map_err(|error| format!("SQLite chat messagesを置き換えできませんでした: {error}"))?;

        {
            let mut statement = transaction
                .prepare(
                    r#"
INSERT INTO messages(id, chat_id, role, content, created_at)
VALUES (?1, ?2, ?3, ?4, ?5)
                    "#,
                )
                .map_err(|error| format!("SQLite messages保存クエリを準備できませんでした: {error}"))?;

            for message in &thread.messages {
                statement
                    .execute(params![
                        message.id,
                        thread.id,
                        message.role,
                        message.content,
                        message.created_at,
                    ])
                    .map_err(|error| format!("SQLite messageを保存できませんでした: {error}"))?;
            }
        }

        transaction
            .commit()
            .map_err(|error| format!("SQLite chat保存を確定できませんでした: {error}"))?;
        Ok(())
    }

    pub fn delete_agent_thread(&self, id: &str) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute("DELETE FROM chats WHERE id = ?1", params![id])
            .map_err(|error| format!("SQLite chatを削除できませんでした: {error}"))?;
        Ok(())
    }

    pub fn save_agent_artifact(&self, artifact: &AgentArtifactRecord) -> Result<(), String> {
        let connection = self.connection()?;
        connection
            .execute(
                r#"
INSERT INTO artifacts(
  id,
  chat_id,
  source_file_path,
  output_file_path,
  parent_artifact_id,
  created_at,
  prompt,
  status
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
ON CONFLICT(id) DO UPDATE SET
  chat_id = excluded.chat_id,
  source_file_path = excluded.source_file_path,
  output_file_path = excluded.output_file_path,
  parent_artifact_id = excluded.parent_artifact_id,
  created_at = excluded.created_at,
  prompt = excluded.prompt,
  status = excluded.status
                "#,
                params![
                    artifact.id,
                    artifact.chat_id,
                    artifact.source_file_path.as_deref(),
                    artifact.output_file_path,
                    artifact.parent_artifact_id.as_deref(),
                    artifact.created_at,
                    artifact.prompt,
                    artifact.status,
                ],
            )
            .map_err(|error| format!("SQLite artifactを保存できませんでした: {error}"))?;
        Ok(())
    }

    pub fn list_agent_artifacts(&self, chat_id: &str) -> Result<Vec<AgentArtifactRecord>, String> {
        let connection = self.connection()?;
        let mut statement = connection
            .prepare(
                r#"
SELECT id, chat_id, source_file_path, output_file_path, parent_artifact_id, created_at, prompt, status
FROM artifacts
WHERE chat_id = ?1 AND status = 'active'
ORDER BY created_at ASC, id ASC
                "#,
            )
            .map_err(|error| format!("SQLite artifactsクエリを準備できませんでした: {error}"))?;
        let rows = statement
            .query_map(params![chat_id], |row| {
                Ok(AgentArtifactRecord {
                    id: row.get(0)?,
                    chat_id: row.get(1)?,
                    source_file_path: row.get(2)?,
                    output_file_path: row.get(3)?,
                    parent_artifact_id: row.get(4)?,
                    created_at: row.get(5)?,
                    prompt: row.get(6)?,
                    status: row.get(7)?,
                })
            })
            .map_err(|error| format!("SQLite artifactsを読み込めませんでした: {error}"))?;

        rows.collect::<Result<Vec<_>, _>>()
            .map_err(|error| format!("SQLite artifacts行を変換できませんでした: {error}"))
    }

    pub fn discard_agent_artifact(&self, artifact_id: &str) -> Result<Option<String>, String> {
        let connection = self.connection()?;
        let output_file_path = connection
            .query_row(
                "SELECT output_file_path FROM artifacts WHERE id = ?1",
                params![artifact_id],
                |row| row.get::<_, String>(0),
            )
            .optional()
            .map_err(|error| format!("SQLite artifactを確認できませんでした: {error}"))?;

        connection
            .execute(
                "UPDATE artifacts SET status = 'discarded' WHERE id = ?1",
                params![artifact_id],
            )
            .map_err(|error| format!("SQLite artifactを破棄できませんでした: {error}"))?;

        Ok(output_file_path)
    }

}
