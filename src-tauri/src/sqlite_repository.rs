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
    pub title: String,
    pub category: String,
    pub tags_json: String,
    pub body: String,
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

const DEFAULT_COMMENT_SET_ID: &str = "comment-set-uncategorized";
const DEFAULT_COMMENT_SET_NAME: &str = "未分類";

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
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  body TEXT NOT NULL,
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
                "#,
            )
            .map_err(|error| format!("SQLiteスキーマを初期化できませんでした: {error}"))?;
        self.ensure_comment_set_schema(&connection)?;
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
  title,
  category,
  tags_json,
  body,
  created_at,
  updated_at,
  last_used_at,
  use_count,
  is_favorite
)
VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
ON CONFLICT(id) DO UPDATE SET
  title = excluded.title,
  category = excluded.category,
  tags_json = excluded.tags_json,
  body = excluded.body,
  created_at = excluded.created_at,
  updated_at = excluded.updated_at,
  last_used_at = excluded.last_used_at,
  use_count = excluded.use_count,
  is_favorite = excluded.is_favorite
                "#,
                params![
                    part.id,
                    part.title,
                    part.category,
                    part.tags_json,
                    part.body,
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
SELECT id, title, category, tags_json, body, created_at, updated_at, last_used_at, use_count, is_favorite
FROM parts
ORDER BY updated_at DESC, id ASC
                "#,
            )
            .map_err(|error| format!("SQLite partsクエリを準備できませんでした: {error}"))?;
        let rows = statement
            .query_map([], |row| {
                let is_favorite: i64 = row.get(9)?;

                Ok(PartRecord {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    category: row.get(2)?,
                    tags_json: row.get(3)?,
                    body: row.get(4)?,
                    created_at: row.get(5)?,
                    updated_at: row.get(6)?,
                    last_used_at: row.get(7)?,
                    use_count: row.get(8)?,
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

}
