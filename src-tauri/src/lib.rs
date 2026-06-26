use arboard::{Clipboard, ImageData};
use image::{DynamicImage, ImageReader, Rgba, RgbaImage};
use serde::{Deserialize, Serialize};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::{
    borrow::Cow,
    collections::hash_map::DefaultHasher,
    fs,
    hash::{Hash, Hasher},
    io::{Read, Write},
    path::{Path, PathBuf},
    process::{Command, ExitStatus, Stdio},
    thread,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager, PhysicalPosition, State};

mod codex_app_server;
mod document_text;
mod sqlite_repository;

use sqlite_repository::{
    AgentArtifactRecord, AgentThreadRecord, AssetKind, AssetRecord, CommentRecord, CommentSetRecord,
    DocumentTextRecord, MaterialSetRecord, PartRecord, SqliteRepository,
};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ImageAsset {
    id: String,
    file_name: String,
    file_path: String,
    parent_path: String,
    parent_folder_name: String,
    extension: String,
    modified_at: Option<u128>,
    size: Option<u64>,
    kind: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DocumentAsset {
    id: String,
    file_name: String,
    file_path: String,
    parent_path: String,
    parent_folder_name: String,
    extension: String,
    modified_at: Option<u128>,
    size: Option<u64>,
    kind: &'static str,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct DocxImageAsset {
    id: String,
    file_name: String,
    media_path: String,
    preview_file_path: String,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PartDto {
    id: String,
    kind: Option<String>,
    title: String,
    category: String,
    tags: Vec<String>,
    body: String,
    file_path: Option<String>,
    created_at: String,
    updated_at: String,
    last_used_at: Option<String>,
    use_count: Option<i64>,
    is_favorite: Option<bool>,
}

impl TryFrom<PartDto> for PartRecord {
    type Error = String;

    fn try_from(value: PartDto) -> Result<Self, Self::Error> {
        let tags_json = serde_json::to_string(&value.tags)
            .map_err(|error| format!("パーツのタグを保存用JSONへ変換できませんでした: {error}"))?;
        let kind = match value.kind.as_deref() {
            Some("docx") => "docx",
            _ => "text",
        }
        .to_string();

        Ok(Self {
            id: value.id,
            kind,
            title: value.title,
            category: value.category,
            tags_json,
            body: value.body,
            file_path: value.file_path,
            created_at: value.created_at,
            updated_at: value.updated_at,
            last_used_at: value.last_used_at,
            use_count: value.use_count.unwrap_or(0),
            is_favorite: value.is_favorite.unwrap_or(false),
        })
    }
}

impl From<PartRecord> for PartDto {
    fn from(value: PartRecord) -> Self {
        let tags = serde_json::from_str::<Vec<String>>(&value.tags_json).unwrap_or_else(|error| {
            eprintln!("Stored part tags are invalid JSON: {error}");
            Vec::new()
        });

        Self {
            id: value.id,
            kind: Some(value.kind),
            title: value.title,
            category: value.category,
            tags,
            body: value.body,
            file_path: value.file_path,
            created_at: value.created_at,
            updated_at: value.updated_at,
            last_used_at: value.last_used_at,
            use_count: Some(value.use_count),
            is_favorite: Some(value.is_favorite),
        }
    }
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct CommentDto {
    id: String,
    comment_set_id: String,
    title: String,
    body: String,
    category: String,
    tags: Vec<String>,
    is_favorite: bool,
    created_at: String,
    updated_at: String,
    last_used_at: Option<String>,
}

impl TryFrom<CommentDto> for CommentRecord {
    type Error = String;

    fn try_from(value: CommentDto) -> Result<Self, Self::Error> {
        let tags_json = serde_json::to_string(&value.tags).map_err(|error| {
            format!("コメントのタグを保存用JSONへ変換できませんでした: {error}")
        })?;

        Ok(Self {
            id: value.id,
            comment_set_id: value.comment_set_id,
            title: value.title,
            body: value.body,
            category: value.category,
            tags_json,
            is_favorite: value.is_favorite,
            created_at: value.created_at,
            updated_at: value.updated_at,
            last_used_at: value.last_used_at,
        })
    }
}

impl From<CommentRecord> for CommentDto {
    fn from(value: CommentRecord) -> Self {
        let tags = serde_json::from_str::<Vec<String>>(&value.tags_json).unwrap_or_else(|error| {
            eprintln!("Stored comment tags are invalid JSON: {error}");
            Vec::new()
        });

        Self {
            id: value.id,
            comment_set_id: value.comment_set_id,
            title: value.title,
            body: value.body,
            category: value.category,
            tags,
            is_favorite: value.is_favorite,
            created_at: value.created_at,
            updated_at: value.updated_at,
            last_used_at: value.last_used_at,
        }
    }
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct CommentSetDto {
    id: String,
    name: String,
    created_at: String,
    updated_at: String,
    last_used_at: Option<String>,
}

impl From<CommentSetRecord> for CommentSetDto {
    fn from(value: CommentSetRecord) -> Self {
        Self {
            id: value.id,
            name: value.name,
            created_at: value.created_at,
            updated_at: value.updated_at,
            last_used_at: value.last_used_at,
        }
    }
}

impl From<CommentSetDto> for CommentSetRecord {
    fn from(value: CommentSetDto) -> Self {
        Self {
            id: value.id,
            name: value.name,
            created_at: value.created_at,
            updated_at: value.updated_at,
            last_used_at: value.last_used_at,
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AssetInput {
    id: String,
    file_path: String,
    file_name: String,
    parent_path: String,
    parent_folder_name: String,
    extension: String,
    modified_at: Option<String>,
    size: Option<i64>,
}

impl AssetInput {
    fn into_record(self, indexed_at: &str) -> AssetRecord {
        AssetRecord {
            id: self.id,
            file_path: self.file_path,
            file_name: self.file_name,
            parent_path: self.parent_path,
            parent_folder_name: self.parent_folder_name,
            extension: self.extension,
            modified_at: self.modified_at,
            size: self.size,
            indexed_at: indexed_at.to_string(),
        }
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct AgentImageArtifactInput {
    id: String,
    chat_id: String,
    source_file_path: String,
    parent_artifact_id: Option<String>,
    prompt: String,
    created_at: String,
}

const IMAGE_EXTENSIONS: [&str; 6] = ["jpg", "jpeg", "png", "webp", "gif", "bmp"];
const DOCUMENT_EXTENSIONS: [&str; 2] = ["pdf", "docx"];

struct WorkAreaBounds {
    x: i32,
    y: i32,
    width: u32,
}

#[derive(Clone)]
struct AppDiagnosticsInput {
    app_version: String,
    product_name: String,
    identifier: String,
    app_data_dir: PathBuf,
    sqlite_database_path: PathBuf,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct AppDiagnostics {
    app_version: String,
    product_name: String,
    identifier: String,
    app_data_dir: String,
    sqlite_database_path: String,
    sqlite_database_exists: bool,
    app_meta_readable: bool,
    app_meta_error: Option<String>,
}

fn sqlite_database_path(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("sebastian.sqlite")
}

fn artifacts_images_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("artifacts").join("images")
}

fn office_parts_dir(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join("office-parts")
}

fn ensure_app_managed_directories(app_data_dir: &Path) -> Result<(), String> {
    for directory in [
        artifacts_images_dir(app_data_dir),
        office_parts_dir(app_data_dir),
        app_data_dir.join("workspace").join("tmp"),
        app_data_dir.join("logs"),
    ] {
        fs::create_dir_all(&directory)
            .map_err(|error| format!("アプリ管理フォルダを作成できませんでした: {error}"))?;
    }

    Ok(())
}

fn path_to_diagnostic_string(path: &Path) -> String {
    path.to_string_lossy().to_string()
}

fn build_app_diagnostics(
    repository: &SqliteRepository,
    input: AppDiagnosticsInput,
) -> AppDiagnostics {
    let sqlite_database_exists = input.sqlite_database_path.is_file();
    let app_meta_result = repository.get_app_meta("diagnostics_probe");
    let (app_meta_readable, app_meta_error) = match app_meta_result {
        Ok(_) => (true, None),
        Err(error) => {
            eprintln!("SQLite app_meta diagnostics failed: {error}");
            (false, Some(error))
        }
    };

    AppDiagnostics {
        app_version: input.app_version,
        product_name: input.product_name,
        identifier: input.identifier,
        app_data_dir: path_to_diagnostic_string(&input.app_data_dir),
        sqlite_database_path: path_to_diagnostic_string(&input.sqlite_database_path),
        sqlite_database_exists,
        app_meta_readable,
        app_meta_error,
    }
}

fn calculate_right_edge_position(work_area: WorkAreaBounds, window_width: u32) -> (i32, i32) {
    let x_offset = work_area.width.saturating_sub(window_width) as i32;
    (work_area.x + x_offset, work_area.y)
}

fn position_main_window_at_right_edge<R: tauri::Runtime>(
    app: &tauri::App<R>,
) -> Result<(), String> {
    let window = app
        .get_webview_window("main")
        .ok_or_else(|| "メインウィンドウが見つかりません。".to_string())?;
    let monitor = window
        .primary_monitor()
        .map_err(|error| format!("主モニター情報を取得できませんでした: {error}"))?
        .or_else(|| {
            window
                .available_monitors()
                .ok()
                .and_then(|monitors| monitors.into_iter().next())
        });
    let Some(monitor) = monitor else {
        return Ok(());
    };
    let work_area = monitor.work_area();
    let window_size = window
        .outer_size()
        .map_err(|error| format!("ウィンドウサイズを取得できませんでした: {error}"))?;
    let (x, y) = calculate_right_edge_position(
        WorkAreaBounds {
            x: work_area.position.x,
            y: work_area.position.y,
            width: work_area.size.width,
        },
        window_size.width,
    );

    window
        .set_position(PhysicalPosition::new(x, y))
        .map_err(|error| format!("ウィンドウ位置を設定できませんでした: {error}"))
}

#[tauri::command]
fn select_image_folder() -> Result<Option<String>, String> {
    let output = select_folder_with_os_dialog("画像フォルダを選択")?;
    let folder_path = output.trim();

    if folder_path.is_empty() {
        return Ok(None);
    }

    Ok(Some(folder_path.to_string()))
}

#[tauri::command]
fn select_document_folder() -> Result<Option<String>, String> {
    let output = select_folder_with_os_dialog("文書フォルダを選択")?;
    let folder_path = output.trim();

    if folder_path.is_empty() {
        return Ok(None);
    }

    Ok(Some(folder_path.to_string()))
}

#[tauri::command]
fn scan_image_folder(folder_path: String) -> Result<Vec<ImageAsset>, String> {
    let root = PathBuf::from(folder_path);

    if !root.is_dir() {
        return Err("画像フォルダが見つかりません。".to_string());
    }

    let mut images = Vec::new();
    collect_images(&root, &mut images)?;
    images.sort_by(|left, right| right.modified_at.cmp(&left.modified_at));
    Ok(images)
}

#[tauri::command]
fn scan_document_folder(folder_path: String) -> Result<Vec<DocumentAsset>, String> {
    let root = PathBuf::from(folder_path);

    if !root.is_dir() {
        return Err("文書フォルダが見つかりません。".to_string());
    }

    let mut documents = Vec::new();
    collect_documents(&root, &mut documents)?;
    documents.sort_by(|left, right| right.modified_at.cmp(&left.modified_at));
    Ok(documents)
}

#[tauri::command]
async fn copy_image_to_clipboard(file_path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || copy_image_to_clipboard_blocking(file_path))
        .await
        .map_err(|error| format!("画像コピー処理が中断されました: {error}"))?
}

#[tauri::command]
async fn list_docx_images(file_path: String) -> Result<Vec<DocxImageAsset>, String> {
    tauri::async_runtime::spawn_blocking(move || list_docx_images_blocking(file_path))
        .await
        .map_err(|error| format!("docx内画像一覧処理が中断されました: {error}"))?
}

#[tauri::command]
async fn copy_docx_image_to_clipboard(file_path: String, media_path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        copy_docx_image_to_clipboard_blocking(file_path, media_path)
    })
    .await
    .map_err(|error| format!("docx内画像コピー処理が中断されました: {error}"))?
}

#[tauri::command]
async fn open_document_file(file_path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || open_document_file_blocking(file_path))
        .await
        .map_err(|error| format!("文書起動処理が中断されました: {error}"))?
}

#[tauri::command]
fn create_office_part_file(app: AppHandle, part_id: String) -> Result<String, String> {
    if !part_id
        .chars()
        .all(|character| character.is_ascii_alphanumeric() || character == '-' || character == '_')
    {
        return Err("パーツIDに使用できない文字が含まれています。".to_string());
    }

    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("アプリデータディレクトリを取得できませんでした: {error}"))?;
    let office_parts_dir = office_parts_dir(&app_data_dir);
    fs::create_dir_all(&office_parts_dir)
        .map_err(|error| format!("Officeパーツ保存先を作成できませんでした: {error}"))?;
    let file_path = office_parts_dir.join(format!("{part_id}.docx"));

    create_empty_docx_file(&file_path)?;

    Ok(file_path.to_string_lossy().to_string())
}

#[tauri::command]
async fn open_office_part_file(file_path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || open_office_part_file_blocking(file_path))
        .await
        .map_err(|error| format!("Officeパーツ起動処理が中断されました: {error}"))?
}

#[tauri::command]
async fn copy_office_part_content(file_path: String) -> Result<(), String> {
    // Experimental Word COM copy implementation. The normal v0.2.0 UI does not call this command.
    tauri::async_runtime::spawn_blocking(move || copy_office_part_content_blocking(file_path))
        .await
        .map_err(|error| format!("Officeパーツコピー処理が中断されました: {error}"))?
}

#[tauri::command]
async fn extract_office_part_text(file_path: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || extract_office_part_text_blocking(file_path))
        .await
        .map_err(|error| format!("Officeパーツ本文抽出処理が中断されました: {error}"))?
}

#[tauri::command]
fn delete_office_part_file(file_path: String) -> Result<(), String> {
    let path = PathBuf::from(file_path);

    if !path.exists() {
        return Ok(());
    }

    if !path.is_file() {
        return Err("Wordパーツファイルではありません。".to_string());
    }

    if !is_docx_file(&path) {
        return Err("削除できるOfficeパーツはdocxのみです。".to_string());
    }

    fs::remove_file(&path).map_err(|error| format!("Wordパーツファイルを削除できませんでした: {error}"))
}

#[tauri::command]
async fn codex_agent_turn(prompt: String, effort: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        codex_app_server::run_codex_agent_turn(prompt, effort, std::time::Duration::from_secs(60))
            .map_err(|error| {
                eprintln!("Codex App Server AGENT failed: {error}");
                error.user_message().to_string()
            })
    })
    .await
    .map_err(|error| format!("Codex App Server処理が中断されました: {error}"))?
}

#[tauri::command]
async fn codex_agent_diagnostics() -> String {
    tauri::async_runtime::spawn_blocking(codex_app_server::run_codex_agent_diagnostics)
        .await
        .unwrap_or_else(|error| {
            eprintln!("Codex App Server diagnostics failed: {error}");
            "Codex接続診断に失敗しました。".to_string()
        })
}

#[tauri::command]
fn get_app_diagnostics(
    app: AppHandle,
    repository: State<'_, SqliteRepository>,
) -> Result<AppDiagnostics, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("アプリデータディレクトリを取得できませんでした: {error}"))?;
    let product_name = app
        .config()
        .product_name
        .clone()
        .unwrap_or_else(|| app.package_info().name.clone());

    Ok(build_app_diagnostics(
        &repository,
        AppDiagnosticsInput {
            app_version: app.package_info().version.to_string(),
            product_name,
            identifier: app.config().identifier.clone(),
            sqlite_database_path: sqlite_database_path(&app_data_dir),
            app_data_dir,
        },
    ))
}

#[tauri::command]
fn open_app_data_dir(app: AppHandle) -> Result<(), String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("アプリデータディレクトリを取得できませんでした: {error}"))?;

    if !app_data_dir.is_dir() {
        return Err("アプリデータディレクトリが見つかりません。".to_string());
    }

    open_path_with_default_app(&app_data_dir)
        .map_err(|error| format!("データ保存先フォルダを開けませんでした: {error}"))
}

#[tauri::command]
fn sqlite_get_app_meta(
    repository: State<'_, SqliteRepository>,
    key: String,
) -> Result<Option<String>, String> {
    repository.get_app_meta(&key)
}

#[tauri::command]
fn sqlite_set_app_meta(
    repository: State<'_, SqliteRepository>,
    key: String,
    value: String,
) -> Result<(), String> {
    repository.set_app_meta(&key, &value)
}

#[tauri::command]
fn sqlite_get_setting(
    repository: State<'_, SqliteRepository>,
    key: String,
) -> Result<Option<String>, String> {
    repository.get_setting(&key)
}

#[tauri::command]
fn sqlite_set_setting(
    repository: State<'_, SqliteRepository>,
    key: String,
    value: String,
) -> Result<(), String> {
    repository.set_setting(&key, &value)
}

#[tauri::command]
fn sqlite_list_asset_folders(
    repository: State<'_, SqliteRepository>,
    kind: AssetKind,
) -> Result<Vec<sqlite_repository::AssetFolderRecord>, String> {
    repository.list_asset_folders(kind)
}

#[tauri::command]
fn sqlite_upsert_asset_folder(
    repository: State<'_, SqliteRepository>,
    kind: AssetKind,
    path: String,
    added_at: String,
    updated_at: String,
) -> Result<(), String> {
    repository.upsert_asset_folder(kind, &path, &added_at, &updated_at)
}

#[tauri::command]
fn sqlite_replace_assets(
    repository: State<'_, SqliteRepository>,
    kind: AssetKind,
    assets: Vec<AssetInput>,
    indexed_at: String,
) -> Result<(), String> {
    let records = assets
        .into_iter()
        .map(|asset| asset.into_record(&indexed_at))
        .collect::<Vec<_>>();
    repository.replace_assets(kind, &records)?;

    Ok(())
}

#[tauri::command]
fn sqlite_list_assets(
    repository: State<'_, SqliteRepository>,
    kind: AssetKind,
) -> Result<Vec<AssetRecord>, String> {
    repository.list_assets(kind)
}

#[tauri::command]
fn sqlite_get_document_text(
    repository: State<'_, SqliteRepository>,
    file_path: String,
) -> Result<Option<DocumentTextRecord>, String> {
    repository.get_document_text(&file_path)
}

#[tauri::command]
fn sqlite_list_document_texts(
    repository: State<'_, SqliteRepository>,
) -> Result<Vec<DocumentTextRecord>, String> {
    repository.list_document_texts()
}

#[tauri::command]
fn sqlite_refresh_document_texts(
    repository: State<'_, SqliteRepository>,
    assets: Vec<AssetInput>,
    extracted_at: String,
) -> Result<Vec<DocumentTextRecord>, String> {
    let records = assets
        .into_iter()
        .map(|asset| asset.into_record(&extracted_at))
        .collect::<Vec<_>>();
    repository.refresh_document_texts_all(&records, &extracted_at)
}

#[tauri::command]
fn sqlite_refresh_document_texts_for_folders(
    repository: State<'_, SqliteRepository>,
    folder_paths: Vec<String>,
    assets: Vec<AssetInput>,
    extracted_at: String,
) -> Result<Vec<DocumentTextRecord>, String> {
    let records = assets
        .into_iter()
        .map(|asset| asset.into_record(&extracted_at))
        .collect::<Vec<_>>();
    repository.refresh_document_texts_for_folders(&folder_paths, &records, &extracted_at)
}

#[tauri::command]
fn sqlite_extract_document_text(
    repository: State<'_, SqliteRepository>,
    asset: AssetInput,
    extracted_at: String,
) -> Result<DocumentTextRecord, String> {
    let record = asset.into_record(&extracted_at);
    repository.extract_document_text(&record, &extracted_at)
}

#[tauri::command]
fn sqlite_list_parts(repository: State<'_, SqliteRepository>) -> Result<Vec<PartDto>, String> {
    repository
        .list_parts()
        .map(|parts| parts.into_iter().map(PartDto::from).collect())
}

#[tauri::command]
fn sqlite_save_part(repository: State<'_, SqliteRepository>, part: PartDto) -> Result<(), String> {
    let record = PartRecord::try_from(part)?;
    repository.save_part(&record)
}

#[tauri::command]
fn sqlite_delete_part(repository: State<'_, SqliteRepository>, id: String) -> Result<(), String> {
    repository.delete_part(&id)
}

#[tauri::command]
fn sqlite_list_comments(
    repository: State<'_, SqliteRepository>,
) -> Result<Vec<CommentDto>, String> {
    repository
        .list_comments()
        .map(|comments| comments.into_iter().map(CommentDto::from).collect())
}

#[tauri::command]
fn sqlite_list_comment_sets(
    repository: State<'_, SqliteRepository>,
) -> Result<Vec<CommentSetDto>, String> {
    repository
        .list_comment_sets()
        .map(|comment_sets| comment_sets.into_iter().map(CommentSetDto::from).collect())
}

#[tauri::command]
fn sqlite_save_comment(
    repository: State<'_, SqliteRepository>,
    comment: CommentDto,
) -> Result<(), String> {
    let record = CommentRecord::try_from(comment)?;
    repository.save_comment(&record)
}

#[tauri::command]
fn sqlite_save_comment_set(
    repository: State<'_, SqliteRepository>,
    comment_set: CommentSetDto,
) -> Result<(), String> {
    repository.save_comment_set(&CommentSetRecord::from(comment_set))
}

#[tauri::command]
fn sqlite_delete_comment(
    repository: State<'_, SqliteRepository>,
    id: String,
) -> Result<(), String> {
    repository.delete_comment(&id)
}

#[tauri::command]
fn sqlite_delete_comment_set(
    repository: State<'_, SqliteRepository>,
    id: String,
) -> Result<(), String> {
    repository.delete_comment_set(&id)
}

#[tauri::command]
fn sqlite_update_comment_last_used_at(
    repository: State<'_, SqliteRepository>,
    id: String,
    last_used_at: String,
) -> Result<(), String> {
    repository.update_comment_last_used_at(&id, &last_used_at)
}

#[tauri::command]
fn sqlite_list_material_sets(
    repository: State<'_, SqliteRepository>,
) -> Result<Vec<MaterialSetRecord>, String> {
    repository.list_material_sets()
}

#[tauri::command]
fn sqlite_save_material_set(
    repository: State<'_, SqliteRepository>,
    material_set: MaterialSetRecord,
) -> Result<(), String> {
    repository.save_material_set(&material_set)
}

#[tauri::command]
fn sqlite_delete_material_set(
    repository: State<'_, SqliteRepository>,
    id: String,
) -> Result<(), String> {
    repository.delete_material_set(&id)
}

#[tauri::command]
fn sqlite_list_material_set_folders(
    repository: State<'_, SqliteRepository>,
    material_set_id: String,
) -> Result<Vec<sqlite_repository::AssetFolderRecord>, String> {
    repository.list_material_set_folders(&material_set_id)
}

#[tauri::command]
fn sqlite_add_material_set_folder(
    repository: State<'_, SqliteRepository>,
    material_set_id: String,
    folder_id: String,
) -> Result<(), String> {
    repository.add_material_set_folder(&material_set_id, &folder_id)
}

#[tauri::command]
fn sqlite_replace_material_set_folders(
    repository: State<'_, SqliteRepository>,
    material_set_id: String,
    folder_ids: Vec<String>,
) -> Result<(), String> {
    repository.replace_material_set_folders(&material_set_id, &folder_ids)
}

#[tauri::command]
fn sqlite_list_material_set_part_ids(
    repository: State<'_, SqliteRepository>,
    material_set_id: String,
) -> Result<Vec<String>, String> {
    repository.list_material_set_part_ids(&material_set_id)
}

#[tauri::command]
fn sqlite_add_material_set_part(
    repository: State<'_, SqliteRepository>,
    material_set_id: String,
    part_id: String,
) -> Result<(), String> {
    repository.add_material_set_part(&material_set_id, &part_id)
}

#[tauri::command]
fn sqlite_list_agent_threads(
    repository: State<'_, SqliteRepository>,
    material_set_id: String,
) -> Result<Vec<AgentThreadRecord>, String> {
    repository.list_agent_threads(&material_set_id)
}

#[tauri::command]
fn sqlite_save_agent_thread(
    repository: State<'_, SqliteRepository>,
    thread: AgentThreadRecord,
) -> Result<(), String> {
    repository.save_agent_thread(&thread)
}

#[tauri::command]
fn sqlite_delete_agent_thread(
    repository: State<'_, SqliteRepository>,
    id: String,
) -> Result<(), String> {
    repository.delete_agent_thread(&id)
}

#[tauri::command]
fn list_agent_artifacts(
    repository: State<'_, SqliteRepository>,
    chat_id: String,
) -> Result<Vec<AgentArtifactRecord>, String> {
    repository.list_agent_artifacts(&chat_id)
}

#[tauri::command]
fn create_agent_image_artifact(
    app: AppHandle,
    repository: State<'_, SqliteRepository>,
    input: AgentImageArtifactInput,
) -> Result<AgentArtifactRecord, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("アプリデータディレクトリを取得できませんでした: {error}"))?;
    let output_dir = artifacts_images_dir(&app_data_dir);
    fs::create_dir_all(&output_dir)
        .map_err(|error| format!("生成物保存フォルダを作成できませんでした: {error}"))?;

    let source_path = PathBuf::from(&input.source_file_path);

    if !source_path.is_file() {
        return Err("元画像が見つかりません。".to_string());
    }

    if !is_image_file(&source_path) {
        return Err("対応していない画像形式です。".to_string());
    }

    let output_file_path = output_dir.join(format!(
        "{}-{}.png",
        safe_file_stem(&source_path),
        short_hash(&format!("{}{}{}", input.id, input.prompt, input.created_at))
    ));
    create_local_image_artifact_file(&source_path, &output_file_path, &input.prompt)?;

    let artifact = AgentArtifactRecord {
        id: input.id,
        chat_id: input.chat_id,
        source_file_path: Some(input.source_file_path),
        output_file_path: output_file_path.to_string_lossy().to_string(),
        parent_artifact_id: input.parent_artifact_id,
        created_at: input.created_at,
        prompt: input.prompt,
        status: "active".to_string(),
    };
    repository.save_agent_artifact(&artifact)?;

    Ok(artifact)
}

#[tauri::command]
fn discard_agent_artifact(
    repository: State<'_, SqliteRepository>,
    artifact_id: String,
    delete_file: bool,
) -> Result<(), String> {
    let output_file_path = repository.discard_agent_artifact(&artifact_id)?;

    if delete_file {
        if let Some(output_file_path) = output_file_path {
            let path = PathBuf::from(output_file_path);

            if path.is_file() {
                fs::remove_file(&path)
                    .map_err(|error| format!("生成画像ファイルを削除できませんでした: {error}"))?;
            }
        }
    }

    Ok(())
}

#[tauri::command]
fn open_agent_artifact_folder(file_path: String) -> Result<(), String> {
    let path = PathBuf::from(file_path);
    let folder = if path.is_dir() {
        path
    } else {
        path.parent()
            .ok_or_else(|| "生成画像フォルダが見つかりません。".to_string())?
            .to_path_buf()
    };

    if !folder.is_dir() {
        return Err("生成画像フォルダが見つかりません。".to_string());
    }

    open_path_with_default_app(&folder)
}

#[tauri::command]
fn scan_agent_artifact_images(app: AppHandle) -> Result<Vec<ImageAsset>, String> {
    let app_data_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("アプリデータディレクトリを取得できませんでした: {error}"))?;
    let folder = artifacts_images_dir(&app_data_dir);

    if !folder.is_dir() {
        return Ok(Vec::new());
    }

    let mut images = Vec::new();
    collect_images(&folder, &mut images)?;

    for image in &mut images {
        image.parent_folder_name = "AGENT生成物".to_string();
    }

    images.sort_by(|left, right| right.modified_at.cmp(&left.modified_at));
    Ok(images)
}

fn copy_image_to_clipboard_blocking(file_path: String) -> Result<(), String> {
    let path = PathBuf::from(&file_path);

    if !path.is_file() {
        return Err("画像ファイルが見つかりません。".to_string());
    }

    if !is_image_file(&path) {
        return Err("対応していない画像形式です。".to_string());
    }

    let clipboard_image = image_data_from_path(&path)?;
    let mut clipboard =
        Clipboard::new().map_err(|error| format!("クリップボードを開けませんでした: {error}"))?;
    clipboard
        .set_image(clipboard_image)
        .map_err(|error| format!("画像をクリップボードへコピーできませんでした: {error}"))?;

    Ok(())
}

fn list_docx_images_blocking(file_path: String) -> Result<Vec<DocxImageAsset>, String> {
    let path = PathBuf::from(&file_path);

    if !path.is_file() {
        return Err("docxファイルが見つかりません。".to_string());
    }

    if !is_docx_file(&path) {
        return Err("対応していない文書形式です。".to_string());
    }

    extract_docx_images_for_preview(&path)
}

fn copy_docx_image_to_clipboard_blocking(
    file_path: String,
    media_path: String,
) -> Result<(), String> {
    let path = PathBuf::from(&file_path);

    if !path.is_file() {
        return Err("docxファイルが見つかりません。".to_string());
    }

    if !is_docx_file(&path) {
        return Err("対応していない文書形式です。".to_string());
    }

    let clipboard_image = image_data_from_docx_media(&path, &media_path)?;
    let mut clipboard =
        Clipboard::new().map_err(|error| format!("クリップボードを開けませんでした: {error}"))?;
    clipboard
        .set_image(clipboard_image)
        .map_err(|error| format!("画像をクリップボードへコピーできませんでした: {error}"))?;

    Ok(())
}

fn safe_file_stem(path: &Path) -> String {
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("image");
    let sanitized = stem
        .chars()
        .map(|character| {
            if character.is_ascii_alphanumeric() || character == '-' || character == '_' {
                character
            } else {
                '_'
            }
        })
        .collect::<String>();

    if sanitized.trim_matches('_').is_empty() {
        "image".to_string()
    } else {
        sanitized
    }
}

fn short_hash(value: &str) -> String {
    let mut hasher = DefaultHasher::new();
    value.hash(&mut hasher);
    format!("{:016x}", hasher.finish())
        .chars()
        .take(10)
        .collect()
}

fn prompt_contains_any(prompt: &str, keywords: &[&str]) -> bool {
    let normalized_prompt = prompt.to_lowercase();
    keywords
        .iter()
        .any(|keyword| normalized_prompt.contains(&keyword.to_lowercase()))
}

fn composite_on_white(image: DynamicImage) -> DynamicImage {
    let source = image.to_rgba8();
    let (width, height) = source.dimensions();
    let mut output = RgbaImage::new(width, height);

    for (x, y, pixel) in source.enumerate_pixels() {
        let alpha = f32::from(pixel[3]) / 255.0;
        let red = (f32::from(pixel[0]) * alpha + 255.0 * (1.0 - alpha)).round() as u8;
        let green = (f32::from(pixel[1]) * alpha + 255.0 * (1.0 - alpha)).round() as u8;
        let blue = (f32::from(pixel[2]) * alpha + 255.0 * (1.0 - alpha)).round() as u8;
        output.put_pixel(x, y, Rgba([red, green, blue, 255]));
    }

    DynamicImage::ImageRgba8(output)
}

fn simple_white_to_transparent(image: DynamicImage) -> DynamicImage {
    let mut output = image.to_rgba8();

    for pixel in output.pixels_mut() {
        if pixel[0] > 238 && pixel[1] > 238 && pixel[2] > 238 {
            pixel[3] = 0;
        }
    }

    DynamicImage::ImageRgba8(output)
}

fn is_near_white(pixel: &Rgba<u8>) -> bool {
    pixel[3] == 0 || (pixel[0] > 245 && pixel[1] > 245 && pixel[2] > 245)
}

fn trim_white_margin(image: DynamicImage) -> DynamicImage {
    let rgba = image.to_rgba8();
    let (width, height) = rgba.dimensions();
    let mut min_x = width;
    let mut min_y = height;
    let mut max_x = 0;
    let mut max_y = 0;
    let mut found_content = false;

    for (x, y, pixel) in rgba.enumerate_pixels() {
        if !is_near_white(pixel) {
            found_content = true;
            min_x = min_x.min(x);
            min_y = min_y.min(y);
            max_x = max_x.max(x);
            max_y = max_y.max(y);
        }
    }

    if !found_content {
        return DynamicImage::ImageRgba8(rgba);
    }

    image.crop_imm(min_x, min_y, max_x - min_x + 1, max_y - min_y + 1)
}

fn create_local_image_artifact_file(
    source_path: &Path,
    output_path: &Path,
    prompt: &str,
) -> Result<(), String> {
    let mut image = ImageReader::open(source_path)
        .map_err(|error| format!("元画像を開けませんでした: {error}"))?
        .decode()
        .map_err(|error| format!("元画像を読み込めませんでした: {error}"))?;

    let mut applied = false;

    if prompt_contains_any(prompt, &["白黒", "モノクロ", "グレースケール"]) {
        image = image.grayscale();
        applied = true;
    }

    if prompt_contains_any(prompt, &["コントラスト", "色調"]) {
        image = image.adjust_contrast(25.0);
        applied = true;
    }

    if prompt_contains_any(prompt, &["輪郭", "はっきり", "鮮明"]) {
        image = image.unsharpen(1.2, 8);
        applied = true;
    }

    if prompt_contains_any(prompt, &["白背景"]) {
        image = composite_on_white(image);
        applied = true;
    }

    if prompt_contains_any(prompt, &["背景透明", "透明化"]) {
        image = simple_white_to_transparent(image);
        applied = true;
    }

    if prompt_contains_any(prompt, &["余白"]) {
        image = trim_white_margin(image);
        applied = true;
    }

    if prompt_contains_any(prompt, &["形式変換"]) {
        applied = true;
    }

    if prompt_contains_any(prompt, &["文字消し", "部分消去"]) {
        return Err("文字消しや部分消去は、背景が単純な場合だけ手動確認が必要です。Sebastianからは自動実行しません。".to_string());
    }

    if !applied {
        return Err("Sebastianで自動実行できるローカル画像処理を判定できませんでした。".to_string());
    }

    image
        .save(output_path)
        .map_err(|error| format!("生成画像を保存できませんでした: {error}"))?;
    Ok(())
}

fn collect_images(directory: &Path, images: &mut Vec<ImageAsset>) -> Result<(), String> {
    let entries = fs::read_dir(directory)
        .map_err(|error| format!("画像フォルダを読み込めませんでした: {error}"))?;

    for entry_result in entries {
        let entry = match entry_result {
            Ok(entry) => entry,
            Err(error) => {
                eprintln!("Failed to read image folder entry: {error}");
                continue;
            }
        };
        let path = entry.path();

        if path.is_dir() {
            if let Err(error) = collect_images(&path, images) {
                eprintln!(
                    "Failed to scan nested image folder {}: {error}",
                    path.display()
                );
            }
            continue;
        }

        if path.is_file() && is_image_file(&path) {
            images.push(image_asset_from_path(&path));
        }
    }

    Ok(())
}

fn collect_documents(directory: &Path, documents: &mut Vec<DocumentAsset>) -> Result<(), String> {
    let entries = fs::read_dir(directory)
        .map_err(|error| format!("文書フォルダを読み込めませんでした: {error}"))?;

    for entry_result in entries {
        let entry = match entry_result {
            Ok(entry) => entry,
            Err(error) => {
                eprintln!("Failed to read document folder entry: {error}");
                continue;
            }
        };
        let path = entry.path();

        if path.is_dir() {
            if let Err(error) = collect_documents(&path, documents) {
                eprintln!(
                    "Failed to scan nested document folder {}: {error}",
                    path.display()
                );
            }
            continue;
        }

        if path.is_file() && is_document_file(&path) {
            documents.push(document_asset_from_path(&path));
        }
    }

    Ok(())
}

fn image_asset_from_path(path: &Path) -> ImageAsset {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| format!(".{}", value.to_lowercase()))
        .unwrap_or_default();
    let parent_path = path.parent().unwrap_or_else(|| Path::new("")).to_path_buf();
    let parent_folder_name = parent_path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_string();
    let metadata = path.metadata().ok();
    let modified_at = metadata
        .as_ref()
        .and_then(|metadata| metadata.modified().ok())
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis());
    let size = metadata.as_ref().map(|metadata| metadata.len());
    let file_path = path.to_string_lossy().to_string();

    ImageAsset {
        id: file_path.clone(),
        file_name: path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_string(),
        file_path,
        parent_path: parent_path.to_string_lossy().to_string(),
        parent_folder_name,
        extension,
        modified_at,
        size,
        kind: "image",
    }
}

fn document_asset_from_path(path: &Path) -> DocumentAsset {
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .map(|value| format!(".{}", value.to_lowercase()))
        .unwrap_or_default();
    let parent_path = path.parent().unwrap_or_else(|| Path::new("")).to_path_buf();
    let parent_folder_name = parent_path
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_string();
    let metadata = path.metadata().ok();
    let modified_at = metadata
        .as_ref()
        .and_then(|metadata| metadata.modified().ok())
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis());
    let size = metadata.as_ref().map(|metadata| metadata.len());
    let file_path = path.to_string_lossy().to_string();

    DocumentAsset {
        id: file_path.clone(),
        file_name: path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_string(),
        file_path,
        parent_path: parent_path.to_string_lossy().to_string(),
        parent_folder_name,
        extension,
        modified_at,
        size,
        kind: "document",
    }
}

fn is_image_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|extension| IMAGE_EXTENSIONS.contains(&extension.to_lowercase().as_str()))
        .unwrap_or(false)
}

fn is_document_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|extension| DOCUMENT_EXTENSIONS.contains(&extension.to_lowercase().as_str()))
        .unwrap_or(false)
}

fn is_docx_file(path: &Path) -> bool {
    path.extension()
        .and_then(|value| value.to_str())
        .map(|extension| extension.eq_ignore_ascii_case("docx"))
        .unwrap_or(false)
}

fn normalize_docx_media_path(value: &str) -> String {
    value.replace('\\', "/")
}

fn is_supported_docx_media_path(value: &str) -> bool {
    let normalized = normalize_docx_media_path(value);

    if !normalized.starts_with("word/media/") || normalized.contains("../") {
        return false;
    }

    normalized
        .rsplit_once('.')
        .map(|(_, extension)| IMAGE_EXTENSIONS.contains(&extension.to_lowercase().as_str()))
        .unwrap_or(false)
}

fn docx_image_cache_dir(path: &Path) -> PathBuf {
    let mut hasher = DefaultHasher::new();
    path.to_string_lossy().hash(&mut hasher);

    if let Ok(metadata) = path.metadata() {
        metadata.len().hash(&mut hasher);

        if let Ok(modified) = metadata.modified() {
            if let Ok(duration) = modified.duration_since(UNIX_EPOCH) {
                duration.as_millis().hash(&mut hasher);
            }
        }
    }

    std::env::temp_dir()
        .join("sebastian-docx-media")
        .join(format!("{:016x}", hasher.finish()))
}

fn docx_media_file_name(media_path: &str) -> String {
    let normalized_media_path = normalize_docx_media_path(media_path);
    let raw_file_name = normalized_media_path
        .rsplit('/')
        .next()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or("image");
    let sanitized = raw_file_name
        .chars()
        .map(|character| match character {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => character,
        })
        .collect::<String>();

    sanitized
}

fn extract_docx_images_for_preview(path: &Path) -> Result<Vec<DocxImageAsset>, String> {
    let file =
        fs::File::open(path).map_err(|error| format!("docxファイルを開けませんでした: {error}"))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|error| format!("docx zipを読み込めませんでした: {error}"))?;
    let cache_dir = docx_image_cache_dir(path);

    if cache_dir.exists() {
        fs::remove_dir_all(&cache_dir)
            .map_err(|error| format!("docx画像一時ディレクトリを整理できませんでした: {error}"))?;
    }

    fs::create_dir_all(&cache_dir)
        .map_err(|error| format!("docx画像一時ディレクトリを作成できませんでした: {error}"))?;

    let mut images = Vec::new();

    for index in 0..archive.len() {
        let mut entry = archive
            .by_index(index)
            .map_err(|error| format!("docx内ファイルを読み込めませんでした: {error}"))?;
        let media_path = normalize_docx_media_path(entry.name());

        if entry.is_dir() || !is_supported_docx_media_path(&media_path) {
            continue;
        }

        let file_name = docx_media_file_name(&media_path);
        let preview_path = cache_dir.join(format!("{:03}-{file_name}", images.len() + 1));
        let mut preview_file = fs::File::create(&preview_path)
            .map_err(|error| format!("docx画像一時ファイルを作成できませんでした: {error}"))?;
        std::io::copy(&mut entry, &mut preview_file)
            .map_err(|error| format!("docx画像を一時ファイルへ展開できませんでした: {error}"))?;

        images.push(DocxImageAsset {
            id: media_path.clone(),
            file_name,
            media_path,
            preview_file_path: preview_path.to_string_lossy().to_string(),
        });
    }

    Ok(images)
}

fn image_data_from_docx_media(path: &Path, media_path: &str) -> Result<ImageData<'static>, String> {
    let normalized_media_path = normalize_docx_media_path(media_path);

    if !is_supported_docx_media_path(&normalized_media_path) {
        return Err("対応していないdocx内画像形式です。".to_string());
    }

    let file =
        fs::File::open(path).map_err(|error| format!("docxファイルを開けませんでした: {error}"))?;
    let mut archive = zip::ZipArchive::new(file)
        .map_err(|error| format!("docx zipを読み込めませんでした: {error}"))?;
    let mut entry = archive
        .by_name(&normalized_media_path)
        .map_err(|error| format!("docx内画像を読み込めませんでした: {error}"))?;
    let mut bytes = Vec::new();
    entry
        .read_to_end(&mut bytes)
        .map_err(|error| format!("docx内画像データを読み込めませんでした: {error}"))?;
    let image = image::load_from_memory(&bytes)
        .map_err(|error| format!("docx内画像をデコードできませんでした: {error}"))?
        .to_rgba8();
    let (width, height) = image.dimensions();

    Ok(ImageData {
        width: width as usize,
        height: height as usize,
        bytes: Cow::Owned(image.into_raw()),
    })
}

fn image_data_from_path(path: &Path) -> Result<ImageData<'static>, String> {
    let image = ImageReader::open(path)
        .map_err(|error| format!("画像ファイルを開けませんでした: {error}"))?
        .with_guessed_format()
        .map_err(|error| format!("画像形式を判定できませんでした: {error}"))?
        .decode()
        .map_err(|error| format!("画像ファイルを読み込めませんでした: {error}"))?
        .to_rgba8();
    let (width, height) = image.dimensions();

    Ok(ImageData {
        width: width as usize,
        height: height as usize,
        bytes: Cow::Owned(image.into_raw()),
    })
}

fn open_document_file_blocking(file_path: String) -> Result<(), String> {
    let path = PathBuf::from(&file_path);
    open_document_file_with_launcher(&path, open_path_with_default_app)
}

fn open_office_part_file_blocking(file_path: String) -> Result<(), String> {
    let path = PathBuf::from(&file_path);

    if !path.is_file() {
        return Err("Wordパーツファイルが見つかりません。".to_string());
    }

    if !is_docx_file(&path) {
        return Err("対応していないOfficeパーツ形式です。".to_string());
    }

    open_path_with_default_app(&path).map_err(|error| format!("Wordパーツを開けませんでした: {error}"))
}

fn copy_office_part_content_blocking(file_path: String) -> Result<(), String> {
    let path = PathBuf::from(&file_path);
    validate_office_part_copy_path(&path)?;
    copy_office_part_content_platform(&path)
}

fn validate_office_part_copy_path(path: &Path) -> Result<(), String> {
    if !path.is_file() {
        return Err("Wordパーツファイルが見つかりません。".to_string());
    }

    if !is_docx_file(path) {
        return Err("コピーできるOfficeパーツはdocxのみです。".to_string());
    }

    Ok(())
}

fn extract_office_part_text_blocking(file_path: String) -> Result<String, String> {
    let path = PathBuf::from(&file_path);
    validate_office_part_copy_path(&path)?;
    document_text::extract_docx_text(&path)
}

#[cfg(target_os = "windows")]
fn copy_office_part_content_platform(path: &Path) -> Result<(), String> {
    copy_office_part_content_with_runner(path, run_word_com_copy_script)
}

#[cfg(not(target_os = "windows"))]
fn copy_office_part_content_platform(_path: &Path) -> Result<(), String> {
    Err("この環境ではWord自動コピーに対応していません。".to_string())
}

#[cfg(target_os = "windows")]
fn copy_office_part_content_with_runner<F>(path: &Path, runner: F) -> Result<(), String>
where
    F: FnOnce(&str) -> Result<(), String>,
{
    validate_office_part_copy_path(path)?;
    let temp_path = create_temp_office_part_copy(path)?;
    let script = build_word_com_copy_script(&temp_path);
    let result = runner(&script);

    if let Err(error) = fs::remove_file(&temp_path) {
        eprintln!("Temporary Word part copy could not be deleted: {error}");
    }

    result
}

#[cfg(target_os = "windows")]
fn create_temp_office_part_copy(path: &Path) -> Result<PathBuf, String> {
    let suffix = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| format!("一時Wordパーツ名を作成できませんでした: {error}"))?
        .as_nanos();
    let temp_path = std::env::temp_dir().join(format!("sebastian-office-part-copy-{suffix}.docx"));

    fs::copy(path, &temp_path)
        .map_err(|error| format!("Wordパーツの一時コピーを作成できませんでした: {error}"))?;

    Ok(temp_path)
}

fn powershell_single_quoted_string(value: &str) -> String {
    format!("'{}'", value.replace('\'', "''"))
}

fn build_word_com_copy_script(path: &Path) -> String {
    let file_path = powershell_single_quoted_string(&path.to_string_lossy());

    let template = r#"
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$word = $null
$doc = $null
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

public static class ClipboardCloner
{
  private const uint GMEM_MOVEABLE = 0x0002;
  private const uint CF_BITMAP = 2;
  private const uint CF_DIB = 8;
  private const uint CF_UNICODETEXT = 13;
  private const uint CF_ENHMETAFILE = 14;
  private const uint CF_DIBV5 = 17;
  private const uint CF_OWNERDISPLAY = 0x0080;
  private static readonly IntPtr HWND_MESSAGE = new IntPtr(-3);

  private static readonly uint RichTextFormat = RegisterClipboardFormat("Rich Text Format");
  private static readonly uint HtmlFormat = RegisterClipboardFormat("HTML Format");
  private static readonly uint ObjectDescriptorFormat = RegisterClipboardFormat("Object Descriptor");
  private static readonly uint LinkSourceDescriptorFormat = RegisterClipboardFormat("Link Source Descriptor");
  private static readonly uint NativeFormat = RegisterClipboardFormat("Native");

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool OpenClipboard(IntPtr hWndNewOwner);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool CloseClipboard();

  [DllImport("user32.dll", SetLastError = true)]
  private static extern uint EnumClipboardFormats(uint format);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern IntPtr GetClipboardData(uint uFormat);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool EmptyClipboard();

  [DllImport("user32.dll", SetLastError = true)]
  private static extern IntPtr SetClipboardData(uint uFormat, IntPtr hMem);

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern int GetClipboardFormatName(uint format, StringBuilder lpszFormatName, int cchMaxCount);

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern uint RegisterClipboardFormat(string lpszFormat);

  [DllImport("ole32.dll", SetLastError = true)]
  private static extern IntPtr OleDuplicateData(IntPtr hSrc, uint cfFormat, uint uiFlags);

  [DllImport("gdi32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern IntPtr CopyEnhMetaFile(IntPtr hemfSrc, string lpszFile);

  [DllImport("gdi32.dll", SetLastError = true)]
  private static extern bool DeleteEnhMetaFile(IntPtr hemf);

  [DllImport("kernel32.dll", SetLastError = true)]
  private static extern IntPtr GlobalFree(IntPtr hMem);

  [DllImport("user32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
  private static extern IntPtr CreateWindowEx(
    int dwExStyle,
    string lpClassName,
    string lpWindowName,
    int dwStyle,
    int x,
    int y,
    int nWidth,
    int nHeight,
    IntPtr hWndParent,
    IntPtr hMenu,
    IntPtr hInstance,
    IntPtr lpParam);

  [DllImport("user32.dll", SetLastError = true)]
  private static extern bool DestroyWindow(IntPtr hWnd);

  public static void CloneCurrentClipboardToOwnedClipboard()
  {
    List<DuplicateData> duplicates = new List<DuplicateData>();
    using (ClipboardOwnerWindow owner = new ClipboardOwnerWindow())
    {
      if (owner.Handle == IntPtr.Zero)
      {
        throw new InvalidOperationException("Clipboard owner HWND could not be created.");
      }

      if (!OpenClipboard(owner.Handle))
      {
        ThrowWin32("OpenClipboard");
      }

      try
      {
        uint[] formats = EnumerateFormats();
        Console.WriteLine("ClipboardCloner enumerated formats: count={0}", formats.Length);

        for (int index = 0; index < formats.Length; index++)
        {
          uint format = formats[index];
          string name = GetFormatName(format);
          Console.WriteLine("Clipboard format: id={0}; name={1}", format, name);
          IntPtr sourceHandle = GetClipboardData(format);
          if (sourceHandle == IntPtr.Zero)
          {
            Console.WriteLine(
              "Clipboard format result: id={0}; name={1}; duplicate=skip; method=skip; reason=GetClipboardData returned null; lastError={2}",
              format,
              name,
              Marshal.GetLastWin32Error());
            continue;
          }

          DuplicateData duplicate = TryDuplicate(format, name, sourceHandle);
          if (duplicate != null)
          {
            duplicates.Add(duplicate);
          }
        }

        if (duplicates.Count == 0)
        {
          throw new InvalidOperationException("Clipboard clone failed: no duplicable clipboard formats were found.");
        }

        if (!EmptyClipboard())
        {
          ThrowWin32("EmptyClipboard");
        }

        int setCount = 0;
        bool hasSuccessCandidate = false;
        List<string> setFormats = new List<string>();
        for (int index = 0; index < duplicates.Count; index++)
        {
          DuplicateData duplicate = duplicates[index];
          uint format = duplicate.Format;
          if (SetClipboardData(format, duplicate.Handle) == IntPtr.Zero)
          {
            Console.WriteLine(
              "Clipboard set result: id={0}; name={1}; set=failed; method={2}; lastError={3}",
              format,
              duplicate.Name,
              duplicate.Method,
              Marshal.GetLastWin32Error());
            FreeDuplicate(duplicate);
            continue;
          }

          duplicate.Handle = IntPtr.Zero;
          setCount++;
          if (IsSuccessCandidate(format))
          {
            hasSuccessCandidate = true;
          }
          setFormats.Add(String.Format("{0}:{1}", format, duplicate.Name));
          Console.WriteLine(
            "Clipboard set result: id={0}; name={1}; set=success; method={2}",
            format,
            duplicate.Name,
            duplicate.Method);
        }

        bool success = setCount > 0 && hasSuccessCandidate;
        Console.WriteLine("ClipboardCloner set formats: {0}", String.Join(", ", setFormats.ToArray()));
        Console.WriteLine(
          "ClipboardCloner success={0}; setCount={1}; usefulFormat={2}",
          success,
          setCount,
          hasSuccessCandidate);

        if (setCount == 0)
        {
          throw new InvalidOperationException("Clipboard clone failed: SetClipboardData did not accept any duplicated format.");
        }

        if (!hasSuccessCandidate)
        {
          throw new InvalidOperationException("Clipboard clone failed: no Rich Text Format, HTML Format, CF_UNICODETEXT, or CF_ENHMETAFILE data was set.");
        }
      }
      finally
      {
        for (int index = 0; index < duplicates.Count; index++)
        {
          FreeDuplicate(duplicates[index]);
        }
        CloseClipboard();
      }
    }
  }

  private static uint[] EnumerateFormats()
  {
    List<uint> formats = new List<uint>();
    uint format = 0;
    while (true)
    {
      format = EnumClipboardFormats(format);
      if (format == 0)
      {
        int lastError = Marshal.GetLastWin32Error();
        if (lastError != 0)
        {
          Console.WriteLine("EnumClipboardFormats ended with lastError={0}", lastError);
        }
        break;
      }
      formats.Add(format);
    }
    return formats.ToArray();
  }

  private static DuplicateData TryDuplicate(uint format, string name, IntPtr sourceHandle)
  {
    if (format == CF_OWNERDISPLAY)
    {
      LogDuplicate(format, name, "skip", "skip", "CF_OWNERDISPLAY is owner-rendered");
      return null;
    }

    if (format == CF_BITMAP)
    {
      LogDuplicate(format, name, "skip", "skip", "CF_BITMAP is not duplicated in this proof of concept");
      return null;
    }

    if (format == CF_ENHMETAFILE)
    {
      IntPtr copiedMetafile = CopyEnhMetaFile(sourceHandle, null);
      if (copiedMetafile == IntPtr.Zero)
      {
        LogDuplicate(format, name, "failed", "CopyEnhMetaFile", "lastError=" + Marshal.GetLastWin32Error());
        return null;
      }

      LogDuplicate(format, name, "success", "CopyEnhMetaFile", "duplicated enhanced metafile");
      return new DuplicateData(format, name, copiedMetafile, "CopyEnhMetaFile", true);
    }

    IntPtr duplicatedHandle = OleDuplicateData(sourceHandle, format, GMEM_MOVEABLE);
    if (duplicatedHandle == IntPtr.Zero)
    {
      LogDuplicate(format, name, "failed", "OleDuplicateData", "lastError=" + Marshal.GetLastWin32Error());
      return null;
    }

    LogDuplicate(format, name, "success", "OleDuplicateData", "duplicated movable global handle");
    return new DuplicateData(format, name, duplicatedHandle, "OleDuplicateData", false);
  }

  private static bool IsSuccessCandidate(uint format)
  {
    return format == RichTextFormat ||
      format == HtmlFormat ||
      format == CF_UNICODETEXT ||
      format == CF_ENHMETAFILE;
  }

  private static string GetFormatName(uint format)
  {
    if (format == RichTextFormat)
    {
      return "Rich Text Format";
    }
    if (format == HtmlFormat)
    {
      return "HTML Format";
    }
    if (format == ObjectDescriptorFormat)
    {
      return "Object Descriptor";
    }
    if (format == LinkSourceDescriptorFormat)
    {
      return "Link Source Descriptor";
    }
    if (format == NativeFormat)
    {
      return "Native";
    }
    if (format == CF_BITMAP)
    {
      return "CF_BITMAP";
    }
    if (format == CF_DIB)
    {
      return "CF_DIB";
    }
    if (format == CF_UNICODETEXT)
    {
      return "CF_UNICODETEXT";
    }
    if (format == CF_ENHMETAFILE)
    {
      return "CF_ENHMETAFILE";
    }
    if (format == CF_DIBV5)
    {
      return "CF_DIBV5";
    }
    if (format == CF_OWNERDISPLAY)
    {
      return "CF_OWNERDISPLAY";
    }

    StringBuilder name = new StringBuilder(256);
    int length = GetClipboardFormatName(format, name, name.Capacity);
    if (length > 0)
    {
      return name.ToString();
    }

    return "format-" + format;
  }

  private static void LogDuplicate(uint format, string name, string result, string method, string reason)
  {
    Console.WriteLine(
      "Clipboard format result: id={0}; name={1}; duplicate={2}; method={3}; reason={4}",
      format,
      name,
      result,
      method,
      reason);
  }

  private static void FreeDuplicate(DuplicateData duplicate)
  {
    if (duplicate == null || duplicate.Handle == IntPtr.Zero)
    {
      return;
    }

    if (duplicate.IsEnhancedMetafile)
    {
      DeleteEnhMetaFile(duplicate.Handle);
    }
    else
    {
      GlobalFree(duplicate.Handle);
    }
    duplicate.Handle = IntPtr.Zero;
  }

  private static void ThrowWin32(string operation)
  {
    int lastError = Marshal.GetLastWin32Error();
    throw new InvalidOperationException(operation + " failed: " + new Win32Exception(lastError).Message + " (" + lastError + ")");
  }

  private sealed class DuplicateData
  {
    public readonly uint Format;
    public readonly string Name;
    public IntPtr Handle;
    public readonly string Method;
    public readonly bool IsEnhancedMetafile;

    public DuplicateData(uint format, string name, IntPtr handle, string method, bool isEnhancedMetafile)
    {
      Format = format;
      Name = name;
      Handle = handle;
      Method = method;
      IsEnhancedMetafile = isEnhancedMetafile;
    }
  }

  private sealed class ClipboardOwnerWindow : IDisposable
  {
    public IntPtr Handle { get; private set; }

    public ClipboardOwnerWindow()
    {
      Handle = CreateWindowEx(
        0,
        "STATIC",
        "Sebastian Clipboard Owner",
        0,
        0,
        0,
        0,
        0,
        HWND_MESSAGE,
        IntPtr.Zero,
        IntPtr.Zero,
        IntPtr.Zero);
      if (Handle == IntPtr.Zero)
      {
        ThrowWin32("CreateWindowEx");
      }
    }

    public void Dispose()
    {
      if (Handle != IntPtr.Zero)
      {
        DestroyWindow(Handle);
        Handle = IntPtr.Zero;
      }
    }
  }
}
"@
try {
  try {
    $word = New-Object -ComObject Word.Application
  } catch {
    throw ("Word COM作成失敗: {0}" -f $_.Exception.Message)
  }
  $word.Visible = $false
  try {
    $doc = $word.Documents.Open(__FILE_PATH__, $false, $true)
  } catch {
    throw ("Documents.Open失敗: {0}" -f $_.Exception.Message)
  }
  try {
    $doc.Activate()
    $word.Selection.WholeStory()
    $word.Selection.Copy()
    Write-Output "Word copy method: Selection.WholeStory/Selection.Copy"
  } catch {
    Write-Warning ("Selection.Copy failed; fallback to Content.Copy: {0}" -f $_.Exception.Message)
    try {
      $doc.Content.Copy()
    } catch {
      throw ("Content.Copy失敗: {0}" -f $_.Exception.Message)
    }
    Write-Output "Word copy method: Content.Copy fallback"
  }
  Start-Sleep -Milliseconds 200
  [ClipboardCloner]::CloneCurrentClipboardToOwnedClipboard()
} finally {
  if ($null -ne $doc) {
    try {
      $doc.Close($false)
    } catch {
    }
  }
  if ($null -ne $word) {
    try {
      $word.Quit()
    } catch {
    }
  }
}
"#;

    template.replace("__FILE_PATH__", &file_path)
}

#[cfg(target_os = "windows")]
fn word_com_powershell_args(script: &str) -> Vec<String> {
    [
        "-STA",
        "-NoProfile",
        "-NonInteractive",
        "-ExecutionPolicy",
        "Bypass",
        "-Command",
        script,
    ]
    .into_iter()
    .map(String::from)
    .collect()
}

#[cfg(target_os = "windows")]
fn run_word_com_copy_script(script: &str) -> Result<(), String> {
    let args = word_com_powershell_args(script);
    let mut command = windows_hidden_command("powershell");
    command.args(args);
    let output = run_command_with_timeout(command, word_com_copy_timeout())
        .map_err(|error| format!("Word自動コピー用PowerShellを起動できませんでした: {error}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();

    if !stdout.is_empty() {
        eprintln!("Word auto-copy stdout:\n{stdout}");
    }
    if !stderr.is_empty() {
        eprintln!("Word auto-copy stderr:\n{stderr}");
    }

    if !output.timed_out && output.status.is_some_and(|status| status.success()) {
        return Ok(());
    }

    let status_text = output.status.map(|status| format!("終了コード: {status}"));
    let detail =
        word_com_copy_failure_detail(output.timed_out, status_text.as_deref(), &stdout, &stderr);

    Err(format!("Word自動コピーに失敗しました: {detail}"))
}

#[cfg(target_os = "windows")]
fn word_com_copy_timeout() -> Duration {
    Duration::from_secs(20)
}

#[cfg(target_os = "windows")]
fn word_com_copy_failure_detail(
    timed_out: bool,
    status: Option<&str>,
    stdout: &str,
    stderr: &str,
) -> String {
    let mut details = Vec::new();

    if timed_out {
        details.push(format!(
            "PowerShell timed out after {} seconds",
            word_com_copy_timeout().as_secs()
        ));
    }

    if let Some(status) = status {
        if !status.trim().is_empty() {
            details.push(status.trim().to_string());
        }
    }

    if !stdout.trim().is_empty() {
        details.push(format!("stdout: {}", stdout.trim()));
    }

    if !stderr.trim().is_empty() {
        details.push(format!("stderr: {}", stderr.trim()));
    }

    if details.is_empty() {
        "PowerShell failed without stdout/stderr diagnostics".to_string()
    } else {
        details.join("\n")
    }
}

#[cfg(target_os = "windows")]
struct TimedCommandOutput {
    status: Option<ExitStatus>,
    stdout: Vec<u8>,
    stderr: Vec<u8>,
    timed_out: bool,
}

#[cfg(target_os = "windows")]
fn run_command_with_timeout(
    mut command: Command,
    timeout: Duration,
) -> Result<TimedCommandOutput, std::io::Error> {
    let mut child = command
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::Other, "missing child stdout"))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| std::io::Error::new(std::io::ErrorKind::Other, "missing child stderr"))?;
    let stdout_handle = read_child_pipe(stdout);
    let stderr_handle = read_child_pipe(stderr);
    let started_at = Instant::now();

    loop {
        if let Some(status) = child.try_wait()? {
            return Ok(TimedCommandOutput {
                status: Some(status),
                stdout: join_child_pipe(stdout_handle),
                stderr: join_child_pipe(stderr_handle),
                timed_out: false,
            });
        }

        if started_at.elapsed() >= timeout {
            let _ = child.kill();
            let status = child.wait().ok();

            return Ok(TimedCommandOutput {
                status,
                stdout: join_child_pipe(stdout_handle),
                stderr: join_child_pipe(stderr_handle),
                timed_out: true,
            });
        }

        thread::sleep(Duration::from_millis(50));
    }
}

#[cfg(target_os = "windows")]
fn read_child_pipe<R>(mut reader: R) -> thread::JoinHandle<Vec<u8>>
where
    R: Read + Send + 'static,
{
    thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = reader.read_to_end(&mut bytes);
        bytes
    })
}

#[cfg(target_os = "windows")]
fn join_child_pipe(handle: thread::JoinHandle<Vec<u8>>) -> Vec<u8> {
    handle.join().unwrap_or_default()
}

fn create_empty_docx_file(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|error| format!("Wordパーツ保存先を作成できませんでした: {error}"))?;
    }

    let file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|error| format!("Wordパーツファイルを作成できませんでした: {error}"))?;
    let mut archive = zip::ZipWriter::new(file);
    let options = zip::write::SimpleFileOptions::default();

    archive
        .start_file("[Content_Types].xml", options)
        .map_err(|error| format!("docx content typesを作成できませんでした: {error}"))?;
    archive
        .write_all(
            br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>"#,
        )
        .map_err(|error| format!("docx content typesを書き込めませんでした: {error}"))?;

    archive
        .add_directory("_rels/", options)
        .map_err(|error| format!("docx relsディレクトリを作成できませんでした: {error}"))?;
    archive
        .start_file("_rels/.rels", options)
        .map_err(|error| format!("docx relsを作成できませんでした: {error}"))?;
    archive
        .write_all(
            br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#,
        )
        .map_err(|error| format!("docx relsを書き込めませんでした: {error}"))?;

    archive
        .add_directory("word/", options)
        .map_err(|error| format!("docx wordディレクトリを作成できませんでした: {error}"))?;
    archive
        .start_file("word/document.xml", options)
        .map_err(|error| format!("docx document.xmlを作成できませんでした: {error}"))?;
    archive
        .write_all(
            br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p/>
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/>
    </w:sectPr>
  </w:body>
</w:document>"#,
        )
        .map_err(|error| format!("docx document.xmlを書き込めませんでした: {error}"))?;

    archive
        .add_directory("word/_rels/", options)
        .map_err(|error| format!("docx document relsディレクトリを作成できませんでした: {error}"))?;
    archive
        .start_file("word/_rels/document.xml.rels", options)
        .map_err(|error| format!("docx document relsを作成できませんでした: {error}"))?;
    archive
        .write_all(
            br#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>"#,
        )
        .map_err(|error| format!("docx document relsを書き込めませんでした: {error}"))?;

    archive
        .finish()
        .map_err(|error| format!("docxファイルを完了できませんでした: {error}"))?;

    Ok(())
}

fn open_document_file_with_launcher<F>(path: &Path, launcher: F) -> Result<(), String>
where
    F: FnOnce(&Path) -> Result<(), String>,
{
    if !path.is_file() {
        return Err("文書ファイルが見つかりません。".to_string());
    }

    if !is_document_file(path) {
        return Err("対応していない文書形式です。".to_string());
    }

    launcher(path).map_err(|error| format!("文書を開けませんでした: {error}"))
}

#[cfg(target_os = "windows")]
fn windows_child_process_creation_flags() -> u32 {
    CREATE_NO_WINDOW
}

#[cfg(target_os = "windows")]
fn windows_hidden_command(program: &str) -> Command {
    let mut command = Command::new(program);
    command.creation_flags(windows_child_process_creation_flags());
    command
}

#[cfg(target_os = "windows")]
fn open_path_with_default_app(path: &Path) -> Result<(), String> {
    windows_hidden_command("explorer")
        .arg(path)
        .spawn()
        .map_err(|error| format!("既定アプリを起動できませんでした: {error}"))?;

    Ok(())
}

#[cfg(target_os = "macos")]
fn open_path_with_default_app(path: &Path) -> Result<(), String> {
    Command::new("open")
        .arg(path)
        .spawn()
        .map_err(|error| format!("既定アプリを起動できませんでした: {error}"))?;

    Ok(())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn open_path_with_default_app(path: &Path) -> Result<(), String> {
    Command::new("xdg-open")
        .arg(path)
        .spawn()
        .map_err(|error| format!("既定アプリを起動できませんでした: {error}"))?;

    Ok(())
}

#[cfg(target_os = "windows")]
fn select_folder_with_os_dialog(description: &str) -> Result<String, String> {
    let escaped_description = description.replace('\'', "''");
    let script = format!(
        r#"
Add-Type -AssemblyName System.Windows.Forms
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = '{}'
$dialog.ShowNewFolderButton = $false
if ($dialog.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{
  Write-Output $dialog.SelectedPath
}}
        "#,
        escaped_description
    );
    let output = windows_hidden_command("powershell")
        .args([
            "-NoProfile",
            "-WindowStyle",
            "Hidden",
            "-Sta",
            "-Command",
            &script,
        ])
        .output()
        .map_err(|error| format!("フォルダ選択ダイアログを開けませんでした: {error}"))?;

    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).trim().to_string());
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

#[cfg(target_os = "macos")]
fn select_folder_with_os_dialog(description: &str) -> Result<String, String> {
    let prompt = format!(
        "POSIX path of (choose folder with prompt \"{}\")",
        description
    );
    let output = Command::new("osascript")
        .args(["-e", &prompt])
        .output()
        .map_err(|error| format!("フォルダ選択ダイアログを開けませんでした: {error}"))?;

    if !output.status.success() {
        return Ok(String::new());
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

#[cfg(all(unix, not(target_os = "macos")))]
fn select_folder_with_os_dialog(description: &str) -> Result<String, String> {
    let title = format!("--title={description}");
    let output = Command::new("zenity")
        .args(["--file-selection", "--directory", &title])
        .output()
        .map_err(|error| format!("フォルダ選択ダイアログを開けませんでした: {error}"))?;

    if !output.status.success() {
        return Ok(String::new());
    }

    Ok(String::from_utf8_lossy(&output.stdout).to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            let app_data_dir = app.path().app_data_dir().map_err(|error| {
                format!("アプリデータディレクトリを取得できませんでした: {error}")
            })?;
            ensure_app_managed_directories(&app_data_dir)?;
            let sqlite_repository = SqliteRepository::new(sqlite_database_path(&app_data_dir))?;
            app.manage(sqlite_repository);

            if let Err(error) = position_main_window_at_right_edge(app) {
                eprintln!("Failed to position Sebastian window: {error}");
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            select_image_folder,
            select_document_folder,
            scan_image_folder,
            scan_document_folder,
            copy_image_to_clipboard,
            list_docx_images,
            copy_docx_image_to_clipboard,
            open_document_file,
            create_office_part_file,
            open_office_part_file,
            copy_office_part_content,
            extract_office_part_text,
            delete_office_part_file,
            codex_agent_turn,
            codex_agent_diagnostics,
            get_app_diagnostics,
            open_app_data_dir,
            sqlite_get_app_meta,
            sqlite_set_app_meta,
            sqlite_get_setting,
            sqlite_set_setting,
            sqlite_list_asset_folders,
            sqlite_upsert_asset_folder,
            sqlite_replace_assets,
            sqlite_list_assets,
            sqlite_get_document_text,
            sqlite_list_document_texts,
            sqlite_refresh_document_texts,
            sqlite_refresh_document_texts_for_folders,
            sqlite_extract_document_text,
            sqlite_list_parts,
            sqlite_save_part,
            sqlite_delete_part,
            sqlite_list_comments,
            sqlite_list_comment_sets,
            sqlite_save_comment,
            sqlite_save_comment_set,
            sqlite_delete_comment,
            sqlite_delete_comment_set,
            sqlite_update_comment_last_used_at,
            sqlite_list_material_sets,
            sqlite_save_material_set,
            sqlite_delete_material_set,
            sqlite_list_material_set_folders,
            sqlite_add_material_set_folder,
            sqlite_replace_material_set_folders,
            sqlite_list_material_set_part_ids,
            sqlite_add_material_set_part,
            sqlite_list_agent_threads,
            sqlite_save_agent_thread,
            sqlite_delete_agent_thread,
            list_agent_artifacts,
            create_agent_image_artifact,
            discard_agent_artifact,
            open_agent_artifact_folder,
            scan_agent_artifact_images
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sebastian");
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};
    use std::{
        io::Write,
        time::{SystemTime, UNIX_EPOCH},
    };
    use zip::{write::SimpleFileOptions, ZipWriter};

    fn test_image_path(extension: &str) -> PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time should be after UNIX epoch")
            .as_nanos();
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join(format!("sebastian-copy-image-{suffix}.{extension}"))
    }

    fn test_document_path(extension: &str) -> PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time should be after UNIX epoch")
            .as_nanos();
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join(format!("sebastian-document-{suffix}.{extension}"))
    }

    fn test_png_bytes() -> Vec<u8> {
        let path = test_image_path("png");
        let image = RgbaImage::from_pixel(1, 1, Rgba([42, 64, 128, 255]));
        image.save(&path).expect("test png should be saved");
        let bytes = fs::read(&path).expect("test png should be read");
        let _ = fs::remove_file(path);
        bytes
    }

    fn write_test_docx_entries(path: &Path, entries: &[(&str, &[u8])]) {
        let file = fs::File::create(path).expect("test docx should be created");
        let mut archive = ZipWriter::new(file);

        for (name, bytes) in entries {
            archive
                .start_file(*name, SimpleFileOptions::default())
                .expect("docx entry should start");
            archive
                .write_all(bytes)
                .expect("docx entry should be written");
        }

        archive.finish().expect("test docx should finish");
    }

    #[test]
    fn image_data_from_path_reads_rgba_pixels() {
        let path = test_image_path("png");
        let image = RgbaImage::from_pixel(1, 1, Rgba([10, 20, 30, 255]));
        image.save(&path).expect("test image should be saved");

        let data = image_data_from_path(&path).expect("test image should decode");
        let _ = fs::remove_file(&path);

        assert_eq!(data.width, 1);
        assert_eq!(data.height, 1);
        assert_eq!(data.bytes.as_ref(), &[10, 20, 30, 255]);
    }

    #[test]
    fn image_data_from_path_reports_invalid_image_data() {
        let path = test_image_path("jpg");
        fs::write(&path, b"not an image").expect("invalid test image should be saved");

        let error = image_data_from_path(&path).expect_err("invalid image should not decode");
        let _ = fs::remove_file(&path);

        assert!(error.contains("画像ファイルを読み込めませんでした"));
    }

    #[test]
    fn extract_docx_images_for_preview_lists_supported_word_media_images() {
        let path = test_document_path("docx");
        let png = test_png_bytes();
        write_test_docx_entries(
            &path,
            &[
                ("word/document.xml", b"<w:document />"),
                ("word/media/image1.png", &png),
                ("word/media/notes.txt", b"not an image"),
            ],
        );

        let images = extract_docx_images_for_preview(&path).expect("docx images should extract");
        let cache_dir = docx_image_cache_dir(&path);
        let _ = fs::remove_file(&path);

        assert_eq!(images.len(), 1);
        assert_eq!(images[0].file_name, "image1.png");
        assert_eq!(images[0].media_path, "word/media/image1.png");
        assert!(Path::new(&images[0].preview_file_path).is_file());

        let _ = fs::remove_dir_all(cache_dir);
    }

    #[test]
    fn image_data_from_docx_media_reads_rgba_pixels() {
        let path = test_document_path("docx");
        let png = test_png_bytes();
        write_test_docx_entries(&path, &[("word/media/image1.png", &png)]);

        let data = image_data_from_docx_media(&path, "word/media/image1.png")
            .expect("docx image should decode");
        let _ = fs::remove_file(&path);

        assert_eq!(data.width, 1);
        assert_eq!(data.height, 1);
        assert_eq!(data.bytes.as_ref(), &[42, 64, 128, 255]);
    }

    #[test]
    fn create_empty_docx_file_writes_minimal_word_document_entries() {
        let path = test_document_path("docx");

        create_empty_docx_file(&path).expect("empty docx should be created");

        let file = fs::File::open(&path).expect("empty docx should be readable");
        let mut archive = zip::ZipArchive::new(file).expect("empty docx should be a zip");
        let names = (0..archive.len())
            .map(|index| archive.by_index(index).expect("entry should exist").name().to_string())
            .collect::<Vec<_>>();

        assert!(names.contains(&"[Content_Types].xml".to_string()));
        assert!(names.contains(&"_rels/.rels".to_string()));
        assert!(names.contains(&"word/document.xml".to_string()));
        assert!(names.contains(&"word/_rels/document.xml.rels".to_string()));

        let _ = fs::remove_file(path);
    }

    #[test]
    fn delete_office_part_file_treats_missing_docx_as_already_deleted() {
        let path = test_document_path("docx");

        delete_office_part_file(path.to_string_lossy().to_string())
            .expect("missing docx should be treated as already deleted");
    }

    #[test]
    fn delete_office_part_file_rejects_existing_non_docx_file() {
        let path = test_document_path("txt");
        fs::write(&path, b"plain text").expect("unsupported office part should be saved");

        let error = delete_office_part_file(path.to_string_lossy().to_string())
            .expect_err("existing non-docx should not delete");
        let still_exists = path.is_file();
        let _ = fs::remove_file(&path);

        assert!(error.contains("削除できるOfficeパーツはdocxのみです"));
        assert!(still_exists);
    }

    #[test]
    fn document_extension_detection_accepts_pdf_and_docx_only() {
        assert!(is_document_file(Path::new("lesson.pdf")));
        assert!(is_document_file(Path::new("lesson.DOCX")));
        assert!(!is_document_file(Path::new("lesson.doc")));
        assert!(!is_document_file(Path::new("lesson.txt")));
    }

    #[test]
    fn open_document_file_reports_missing_file() {
        let path = test_document_path("pdf");

        let error = open_document_file_with_launcher(&path, |_| Ok(()))
            .expect_err("missing document should not open");

        assert!(error.contains("文書ファイルが見つかりません"));
    }

    #[test]
    fn open_document_file_reports_unsupported_extension() {
        let path = test_document_path("txt");
        fs::write(&path, b"plain text").expect("unsupported test document should be saved");

        let error = open_document_file_with_launcher(&path, |_| Ok(()))
            .expect_err("unsupported document should not open");
        let _ = fs::remove_file(&path);

        assert!(error.contains("対応していない文書形式です"));
    }

    #[test]
    fn open_document_file_reports_launcher_failure() {
        let path = test_document_path("pdf");
        fs::write(&path, b"%PDF-1.4").expect("test pdf should be saved");

        let error = open_document_file_with_launcher(&path, |_| Err("blocked".to_string()))
            .expect_err("launcher failure should be returned");
        let _ = fs::remove_file(&path);

        assert!(error.contains("文書を開けませんでした"));
        assert!(error.contains("blocked"));
    }

    #[test]
    fn validate_office_part_copy_path_reports_missing_file() {
        let path = test_document_path("docx");

        let error =
            validate_office_part_copy_path(&path).expect_err("missing Word part should not copy");

        assert!(error.contains("Wordパーツファイルが見つかりません"));
    }

    #[test]
    fn validate_office_part_copy_path_reports_non_docx_file() {
        let path = test_document_path("txt");
        fs::write(&path, b"plain text").expect("test non-docx part should be saved");

        let error =
            validate_office_part_copy_path(&path).expect_err("non-docx Word part should not copy");
        let _ = fs::remove_file(&path);

        assert!(error.contains("コピーできるOfficeパーツはdocxのみです"));
    }

    #[test]
    fn word_com_copy_script_escapes_single_quotes_in_file_path() {
        let path = Path::new("C:\\Sebastian\\office-parts\\teacher's-copy.docx");

        let script = build_word_com_copy_script(path);

        assert!(script.contains("$word = New-Object -ComObject Word.Application"));
        assert!(script.contains("$word.Visible = $false"));
        assert!(script.contains("$doc = $word.Documents.Open('C:\\Sebastian\\office-parts\\teacher''s-copy.docx', $false, $true)"));
        assert!(script.contains("Add-Type -TypeDefinition @\""));
        assert!(script.contains("public static class ClipboardCloner"));
        assert!(script.contains("private sealed class ClipboardOwnerWindow : IDisposable"));
        assert!(script.contains("CreateWindowEx("));
        assert!(script.contains("DestroyWindow(Handle)"));
        assert!(script.contains("$doc.Activate()"));
        assert!(script.contains("$word.Selection.WholeStory()"));
        assert!(script.contains("$word.Selection.Copy()"));
        assert!(script.contains("Selection.Copy failed; fallback to Content.Copy"));
        assert!(script.contains("$doc.Content.Copy()"));
        assert!(script.contains("[ClipboardCloner]::CloneCurrentClipboardToOwnedClipboard()"));
        assert!(script.contains("Word COM作成失敗"));
        assert!(script.contains("Documents.Open失敗"));
        assert!(script.contains("Content.Copy失敗"));
        assert!(script.contains("$doc.Close($false)"));
        assert!(script.contains("$word.Quit()"));
        assert!(!script.contains("$word.DisplayAlerts"));
        assert!(!script.contains("System.Windows.Forms.Clipboard"));
        assert!(!script.contains("GetDataObject"));
        assert!(!script.contains("SetDataObject"));
        assert!(!script.contains("OleFlushClipboard"));
    }

    #[test]
    fn word_com_copy_script_clones_clipboard_before_closing_word() {
        let path = Path::new("C:\\Sebastian\\office-parts\\copy.docx");

        let script = build_word_com_copy_script(path);

        let word_create_index = script
            .find("$word = New-Object -ComObject Word.Application")
            .expect("script should create Word COM");
        let selection_copy_index = script
            .find("$word.Selection.Copy()")
            .expect("script should copy through Word selection");
        let clone_index = script
            .find("[ClipboardCloner]::CloneCurrentClipboardToOwnedClipboard()")
            .expect("script should clone clipboard data before Word closes");
        let close_index = script
            .find("$doc.Close($false)")
            .expect("script should close the document");
        let quit_index = script
            .find("$word.Quit()")
            .expect("script should quit Word");

        assert!(word_create_index < selection_copy_index);
        assert!(selection_copy_index < clone_index);
        assert!(clone_index < close_index);
        assert!(clone_index < quit_index);
        assert!(script.contains("Start-Sleep -Milliseconds 200"));
        assert!(script.contains("HWND_MESSAGE"));
        assert!(script.contains("\"STATIC\""));
        assert!(script.contains("OpenClipboard(owner.Handle)"));
        assert!(script.contains("EnumClipboardFormats"));
        assert!(script.contains("GetClipboardData(format)"));
        assert!(script.contains("OleDuplicateData(sourceHandle, format, GMEM_MOVEABLE)"));
        assert!(script.contains("CopyEnhMetaFile(sourceHandle, null)"));
        assert!(script.contains("EmptyClipboard()"));
        assert!(script.contains("SetClipboardData(format, duplicate.Handle)"));
        assert!(script.contains("RegisterClipboardFormat(\"Rich Text Format\")"));
        assert!(script.contains("RegisterClipboardFormat(\"HTML Format\")"));
        assert!(script.contains("CF_UNICODETEXT"));
        assert!(script.contains("CF_ENHMETAFILE"));
        assert!(script.contains("Clipboard format: id="));
        assert!(script.contains("duplicate={2}; method={3}; reason={4}"));
        assert!(script.contains("\"success\", \"OleDuplicateData\""));
        assert!(script.contains("\"success\", \"CopyEnhMetaFile\""));
        assert!(script.contains("set=success"));
        assert!(script.contains("ClipboardCloner success={0}; setCount={1}; usefulFormat={2}"));
        assert!(!script.contains("System.Windows.Forms.Clipboard"));
        assert!(!script.contains("OleFlushClipboard"));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn word_com_copy_uses_sta_powershell_for_clipboard_api() {
        let args = word_com_powershell_args("Write-Output 'copy'");

        assert!(args.iter().any(|arg| arg == "-STA"));
        assert_eq!(args.last().map(String::as_str), Some("Write-Output 'copy'"));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn word_com_copy_timeout_is_short_enough_for_ui_fallback() {
        assert_eq!(word_com_copy_timeout(), std::time::Duration::from_secs(20));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn word_com_copy_failure_detail_includes_stdout_and_stderr() {
        let detail = word_com_copy_failure_detail(
            false,
            Some("終了コード: exit code: 1"),
            "stdout clipboard diagnostics",
            "stderr clipboard diagnostics",
        );

        assert!(detail.contains("終了コード: exit code: 1"));
        assert!(detail.contains("stdout: stdout clipboard diagnostics"));
        assert!(detail.contains("stderr: stderr clipboard diagnostics"));
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn word_com_copy_failure_detail_reports_timeout() {
        let detail = word_com_copy_failure_detail(true, None, "", "");

        assert!(detail.contains("PowerShell timed out after 20 seconds"));
    }

    #[test]
    fn extract_office_part_text_reads_docx_body_text() {
        let path = test_document_path("docx");
        write_test_docx_entries(
            &path,
            &[(
                "word/document.xml",
                r#"<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>Wordパーツ本文</w:t></w:r></w:p>
    <w:p><w:r><w:t>表の文字</w:t></w:r></w:p>
  </w:body>
</w:document>"#
                    .as_bytes(),
            )],
        );

        let text = extract_office_part_text_blocking(path.to_string_lossy().to_string())
            .expect("Word part text should extract");
        let _ = fs::remove_file(path);

        assert_eq!(text, "Wordパーツ本文\n表の文字");
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn copy_office_part_content_with_runner_invokes_word_com_script_runner() {
        let path = test_document_path("docx");
        create_empty_docx_file(&path).expect("test Word part should be created");
        let mut captured_script = String::new();

        copy_office_part_content_with_runner(&path, |script| {
            captured_script = script.to_string();
            Ok(())
        })
        .expect("Word part copy runner should be invoked");
        let _ = fs::remove_file(&path);

        assert!(captured_script.contains("$word.Selection.Copy()"));
        assert!(
            captured_script.contains("[ClipboardCloner]::CloneCurrentClipboardToOwnedClipboard()")
        );
        assert!(captured_script.contains("sebastian-office-part-copy-"));
        assert!(
            !captured_script.contains(&powershell_single_quoted_string(&path.to_string_lossy()))
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn windows_child_process_creation_flags_hide_console() {
        assert_eq!(windows_child_process_creation_flags(), 0x08000000);
    }

    #[test]
    fn right_edge_position_aligns_window_to_work_area_right_edge() {
        let position = calculate_right_edge_position(
            WorkAreaBounds {
                x: 0,
                y: 32,
                width: 1920,
            },
            420,
        );

        assert_eq!(position, (1500, 32));
    }

    #[test]
    fn right_edge_position_handles_left_side_monitors() {
        let position = calculate_right_edge_position(
            WorkAreaBounds {
                x: -1280,
                y: 0,
                width: 1280,
            },
            420,
        );

        assert_eq!(position, (-420, 0));
    }

    #[test]
    fn right_edge_position_keeps_oversized_windows_inside_the_work_area_left_edge() {
        let position = calculate_right_edge_position(
            WorkAreaBounds {
                x: 0,
                y: 0,
                width: 360,
            },
            420,
        );

        assert_eq!(position, (0, 0));
    }
}

#[cfg(test)]
mod sqlite_repository_tests {
    use super::sqlite_repository::{
        AgentMessageRecord, AgentThreadRecord, AssetKind, AssetRecord, CommentSetRecord,
        DocumentTextStatus, PartRecord, SqliteRepository,
    };
    use super::{build_app_diagnostics, sqlite_database_path, AppDiagnosticsInput};
    use rusqlite::Connection;
    use std::{
        fs,
        io::Write,
        path::{Path, PathBuf},
        time::{SystemTime, UNIX_EPOCH},
    };
    use zip::{write::SimpleFileOptions, ZipWriter};

    fn test_database_path(name: &str) -> PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time should be after UNIX epoch")
            .as_nanos();
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join(format!("sebastian-{name}-{suffix}.sqlite"))
    }

    fn open_repository(name: &str) -> (SqliteRepository, PathBuf) {
        let path = test_database_path(name);
        let repository = SqliteRepository::new(path.clone()).expect("repository should initialize");
        (repository, path)
    }

    fn sample_asset(file_path: &str) -> AssetRecord {
        AssetRecord {
            id: file_path.to_string(),
            file_path: file_path.to_string(),
            file_name: "edo-map.jpg".to_string(),
            parent_path: "C:\\Materials\\Maps".to_string(),
            parent_folder_name: "Maps".to_string(),
            extension: ".jpg".to_string(),
            modified_at: Some("2026-06-10T00:00:00.000Z".to_string()),
            size: Some(128),
            indexed_at: "2026-06-14T00:00:00.000Z".to_string(),
        }
    }

    fn sample_document_asset(path: &Path) -> AssetRecord {
        let file_path = path.to_string_lossy().to_string();

        AssetRecord {
            id: file_path.clone(),
            file_path,
            file_name: path
                .file_name()
                .and_then(|value| value.to_str())
                .unwrap_or("lesson.docx")
                .to_string(),
            parent_path: path
                .parent()
                .unwrap_or_else(|| Path::new(""))
                .to_string_lossy()
                .to_string(),
            parent_folder_name: "target".to_string(),
            extension: path
                .extension()
                .and_then(|value| value.to_str())
                .map(|value| format!(".{value}"))
                .unwrap_or_default(),
            modified_at: Some("2026-06-14T00:00:00.000Z".to_string()),
            size: Some(128),
            indexed_at: "2026-06-14T00:00:00.000Z".to_string(),
        }
    }

    fn write_test_docx(path: &Path, paragraph: &str) {
        let file = fs::File::create(path).expect("test docx should be created");
        let mut archive = ZipWriter::new(file);
        archive
            .start_file("word/document.xml", SimpleFileOptions::default())
            .expect("document.xml should start");
        write!(
            archive,
            r#"<?xml version="1.0" encoding="UTF-8"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p><w:r><w:t>{paragraph}</w:t></w:r></w:p>
  </w:body>
</w:document>"#
        )
        .expect("document.xml should be written");
        archive.finish().expect("test docx should finish");
    }

    fn test_document_folder(name: &str) -> PathBuf {
        let suffix = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("system time should be after UNIX epoch")
            .as_nanos();
        let folder = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join(format!("sebastian-{name}-{suffix}"));
        fs::create_dir_all(&folder).expect("test document folder should be created");
        folder
    }

    fn sample_part(id: &str) -> PartRecord {
        PartRecord {
            id: id.to_string(),
            kind: "text".to_string(),
            title: "導入の問い".to_string(),
            category: "問い".to_string(),
            tags_json: "[\"世界史\",\"導入\"]".to_string(),
            body: "この時代の人々は何を大切にしていたのだろうか。".to_string(),
            file_path: None,
            created_at: "2026-06-11T00:00:00.000Z".to_string(),
            updated_at: "2026-06-11T00:00:00.000Z".to_string(),
            last_used_at: None,
            use_count: 0,
            is_favorite: false,
        }
    }

    fn sample_comment(id: &str) -> super::sqlite_repository::CommentRecord {
        super::sqlite_repository::CommentRecord {
            id: id.to_string(),
            comment_set_id: "comment-set-uncategorized".to_string(),
            title: "根拠が明確".to_string(),
            body: "資料から読み取った根拠を使って説明できています。".to_string(),
            category: "フィードバック".to_string(),
            tags_json: "[\"資料読解\",\"根拠\"]".to_string(),
            is_favorite: false,
            created_at: "2026-06-15T00:00:00.000Z".to_string(),
            updated_at: "2026-06-15T00:00:00.000Z".to_string(),
            last_used_at: None,
        }
    }

    fn sample_comment_set(id: &str) -> CommentSetRecord {
        CommentSetRecord {
            id: id.to_string(),
            name: "レポート採点".to_string(),
            created_at: "2026-06-15T00:00:00.000Z".to_string(),
            updated_at: "2026-06-15T00:00:00.000Z".to_string(),
            last_used_at: Some("2026-06-15T00:00:00.000Z".to_string()),
        }
    }

    fn sample_agent_thread(id: &str, material_set_id: &str) -> AgentThreadRecord {
        AgentThreadRecord {
            id: id.to_string(),
            material_set_id: material_set_id.to_string(),
            title: "生物の相談".to_string(),
            messages: vec![AgentMessageRecord {
                id: format!("{id}-message-1"),
                role: "user".to_string(),
                content: "問いを作って".to_string(),
                created_at: "2026-06-16T00:00:00.000Z".to_string(),
            }],
            answer_draft: "問い候補".to_string(),
            instructions: "".to_string(),
            created_at: "2026-06-16T00:00:00.000Z".to_string(),
            updated_at: "2026-06-16T00:01:00.000Z".to_string(),
        }
    }

    #[test]
    fn sqlite_repository_initializes_schema_and_app_meta() {
        let (repository, path) = open_repository("init");

        assert!(path.exists());
        repository
            .set_app_meta("schema_test", "ok")
            .expect("app meta should save");
        assert_eq!(
            repository
                .get_app_meta("schema_test")
                .expect("app meta should load"),
            Some("ok".to_string())
        );

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_migrates_legacy_parts_with_text_kind_and_file_path_column() {
        let path = test_database_path("parts-migration");
        {
            let connection = Connection::open(&path).expect("legacy database should open");
            connection
                .execute_batch(
                    r#"
CREATE TABLE parts (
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
INSERT INTO parts(id, title, category, tags_json, body, created_at, updated_at, last_used_at, use_count, is_favorite)
VALUES ('legacy-part', '既存パーツ', '', '[]', '既存本文', '2026-06-11T00:00:00.000Z', '2026-06-11T00:00:00.000Z', NULL, 0, 0);
                    "#,
                )
                .expect("legacy parts table should be created");
        }

        let repository = SqliteRepository::new(path.clone()).expect("repository should migrate");
        let connection = Connection::open(&path).expect("migrated database should open");
        let columns = connection
            .prepare("PRAGMA table_info(parts)")
            .expect("parts pragma should prepare")
            .query_map([], |row| row.get::<_, String>(1))
            .expect("parts pragma should query")
            .collect::<Result<Vec<_>, _>>()
            .expect("parts columns should load");
        let parts = repository.list_parts().expect("parts should load");

        assert!(columns.contains(&"kind".to_string()));
        assert!(columns.contains(&"file_path".to_string()));
        assert_eq!(parts[0].id, "legacy-part");
        assert_eq!(parts[0].kind, "text");
        assert_eq!(parts[0].file_path, None);

        repository
            .save_part(&PartRecord {
                title: "更新済み既存パーツ".to_string(),
                body: "更新済み本文".to_string(),
                updated_at: "2026-06-12T00:00:00.000Z".to_string(),
                ..parts[0].clone()
            })
            .expect("migrated text part should update");
        repository
            .save_part(&PartRecord {
                id: "word-part".to_string(),
                kind: "docx".to_string(),
                title: "Wordパーツ".to_string(),
                category: "教材".to_string(),
                tags_json: "[]".to_string(),
                body: "".to_string(),
                file_path: Some("C:\\Sebastian\\office-parts\\word-part.docx".to_string()),
                created_at: "2026-06-12T00:00:00.000Z".to_string(),
                updated_at: "2026-06-12T00:00:00.000Z".to_string(),
                last_used_at: None,
                use_count: 0,
                is_favorite: false,
            })
            .expect("word part should save after migration");

        let updated_parts = repository
            .list_parts()
            .expect("parts should load after migration saves");
        let migrated_part = updated_parts
            .iter()
            .find(|part| part.id == "legacy-part")
            .expect("migrated text part should remain");
        let word_part = updated_parts
            .iter()
            .find(|part| part.id == "word-part")
            .expect("word part should exist");

        assert_eq!(migrated_part.kind, "text");
        assert_eq!(migrated_part.title, "更新済み既存パーツ");
        assert_eq!(migrated_part.file_path, None);
        assert_eq!(word_part.kind, "docx");
        assert_eq!(
            word_part.file_path.as_deref(),
            Some("C:\\Sebastian\\office-parts\\word-part.docx")
        );

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_database_path_uses_app_data_dir() {
        let app_data_dir =
            PathBuf::from("C:\\Users\\teacher\\AppData\\Roaming\\jp.local.sebastian");

        assert_eq!(
            sqlite_database_path(&app_data_dir),
            app_data_dir.join("sebastian.sqlite")
        );
    }

    #[test]
    fn build_app_diagnostics_reports_existing_sqlite_and_readable_app_meta() {
        let (repository, path) = open_repository("diagnostics-existing");
        let app_data_dir = path
            .parent()
            .expect("test database should have parent")
            .to_path_buf();
        repository
            .set_app_meta("diagnostics_test", "ok")
            .expect("app meta should save");

        let diagnostics = build_app_diagnostics(
            &repository,
            AppDiagnosticsInput {
                app_version: "0.1.7".to_string(),
                product_name: "Sebastian".to_string(),
                identifier: "jp.local.sebastian".to_string(),
                app_data_dir: app_data_dir.clone(),
                sqlite_database_path: path.clone(),
            },
        );

        assert_eq!(diagnostics.app_version, "0.1.7");
        assert_eq!(diagnostics.product_name, "Sebastian");
        assert_eq!(diagnostics.identifier, "jp.local.sebastian");
        assert_eq!(diagnostics.app_data_dir, app_data_dir.to_string_lossy());
        assert_eq!(diagnostics.sqlite_database_path, path.to_string_lossy());
        assert!(diagnostics.sqlite_database_exists);
        assert!(diagnostics.app_meta_readable);
        assert_eq!(diagnostics.app_meta_error, None);

        let _ = fs::remove_file(path);
    }

    #[test]
    fn build_app_diagnostics_reports_missing_sqlite_and_app_meta_error() {
        let (repository, path) = open_repository("diagnostics-missing");
        let app_data_dir = path
            .parent()
            .expect("test database should have parent")
            .to_path_buf();
        fs::remove_file(&path).expect("test database should be removed");

        let diagnostics = build_app_diagnostics(
            &repository,
            AppDiagnosticsInput {
                app_version: "0.1.7".to_string(),
                product_name: "Sebastian".to_string(),
                identifier: "jp.local.sebastian".to_string(),
                app_data_dir,
                sqlite_database_path: path,
            },
        );

        assert!(!diagnostics.sqlite_database_exists);
        assert!(!diagnostics.app_meta_readable);
        assert!(diagnostics
            .app_meta_error
            .as_deref()
            .unwrap_or("")
            .contains("app_meta"));
    }

    #[test]
    fn sqlite_repository_upserts_asset_folders_by_kind_and_path() {
        let (repository, path) = open_repository("folders");

        repository
            .upsert_asset_folder(
                AssetKind::Image,
                "C:\\Materials",
                "2026-06-12T00:00:00.000Z",
                "2026-06-13T00:00:00.000Z",
            )
            .expect("image folder should save");
        repository
            .upsert_asset_folder(
                AssetKind::Image,
                "C:\\Materials",
                "2026-06-12T00:00:00.000Z",
                "2026-06-14T00:00:00.000Z",
            )
            .expect("image folder should update");
        repository
            .upsert_asset_folder(
                AssetKind::Document,
                "C:\\Materials",
                "2026-06-12T00:00:00.000Z",
                "2026-06-14T00:00:00.000Z",
            )
            .expect("document folder should save separately");

        let image_folders = repository
            .list_asset_folders(AssetKind::Image)
            .expect("image folders should load");
        let document_folders = repository
            .list_asset_folders(AssetKind::Document)
            .expect("document folders should load");

        assert_eq!(image_folders.len(), 1);
        assert_eq!(image_folders[0].path, "C:\\Materials");
        assert_eq!(image_folders[0].updated_at, "2026-06-14T00:00:00.000Z");
        assert_eq!(document_folders.len(), 1);

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_replaces_assets_for_one_kind() {
        let (repository, path) = open_repository("assets");

        repository
            .replace_assets(
                AssetKind::Image,
                &[sample_asset("C:\\Materials\\Maps\\edo-map.jpg")],
            )
            .expect("image assets should save");
        repository
            .replace_assets(
                AssetKind::Document,
                &[AssetRecord {
                    id: "C:\\Materials\\Docs\\lesson.pdf".to_string(),
                    file_path: "C:\\Materials\\Docs\\lesson.pdf".to_string(),
                    file_name: "lesson.pdf".to_string(),
                    parent_path: "C:\\Materials\\Docs".to_string(),
                    parent_folder_name: "Docs".to_string(),
                    extension: ".pdf".to_string(),
                    modified_at: Some("2026-06-12T00:00:00.000Z".to_string()),
                    size: Some(256),
                    indexed_at: "2026-06-14T00:00:00.000Z".to_string(),
                }],
            )
            .expect("document assets should save");
        repository
            .replace_assets(
                AssetKind::Image,
                &[sample_asset("C:\\Materials\\Maps\\new-map.jpg")],
            )
            .expect("image assets should replace");

        let image_assets = repository
            .list_assets(AssetKind::Image)
            .expect("image assets should load");
        let document_assets = repository
            .list_assets(AssetKind::Document)
            .expect("document assets should load");

        assert_eq!(image_assets.len(), 1);
        assert_eq!(
            image_assets[0].file_path,
            "C:\\Materials\\Maps\\new-map.jpg"
        );
        assert_eq!(document_assets.len(), 1);
        assert_eq!(
            document_assets[0].file_path,
            "C:\\Materials\\Docs\\lesson.pdf"
        );

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_saves_docx_text_extraction_result() {
        let (repository, database_path) = open_repository("document-text");
        let docx_path = test_database_path("document-text-source").with_extension("docx");
        write_test_docx(&docx_path, "SQLiteへ保存する本文");
        let asset = sample_document_asset(&docx_path);

        repository
            .replace_assets(AssetKind::Document, &[asset.clone()])
            .expect("document asset should save");
        repository
            .refresh_document_texts_all(&[asset.clone()], "2026-06-14T01:00:00.000Z")
            .expect("document text should refresh");

        let stored = repository
            .get_document_text(&asset.file_path)
            .expect("document text should load")
            .expect("document text should exist");

        assert_eq!(stored.asset_id, asset.id);
        assert_eq!(stored.file_path, asset.file_path);
        assert_eq!(stored.status, DocumentTextStatus::Ready);
        assert_eq!(stored.extracted_text, "SQLiteへ保存する本文");
        assert_eq!(stored.source_modified_at, asset.modified_at);
        assert_eq!(stored.source_size, asset.size);

        let _ = fs::remove_file(docx_path);
        let _ = fs::remove_file(database_path);
    }

    #[test]
    fn sqlite_repository_skips_docx_reextraction_when_source_metadata_is_unchanged() {
        let (repository, database_path) = open_repository("document-text-skip");
        let docx_path = test_database_path("document-text-skip-source").with_extension("docx");
        write_test_docx(&docx_path, "初回の本文");
        let asset = sample_document_asset(&docx_path);

        repository
            .replace_assets(AssetKind::Document, &[asset.clone()])
            .expect("document asset should save");
        repository
            .refresh_document_texts_all(&[asset.clone()], "2026-06-14T01:00:00.000Z")
            .expect("initial document text should refresh");
        fs::write(&docx_path, b"broken but metadata record is unchanged")
            .expect("docx source should be overwritten");

        repository
            .refresh_document_texts_all(&[asset.clone()], "2026-06-14T02:00:00.000Z")
            .expect("unchanged metadata should reuse existing text");

        let stored = repository
            .get_document_text(&asset.file_path)
            .expect("document text should load")
            .expect("document text should exist");

        assert_eq!(stored.status, DocumentTextStatus::Ready);
        assert_eq!(stored.extracted_text, "初回の本文");
        assert_eq!(stored.extracted_at, "2026-06-14T01:00:00.000Z");

        let _ = fs::remove_file(docx_path);
        let _ = fs::remove_file(database_path);
    }

    #[test]
    fn sqlite_repository_refreshes_document_texts_all_for_every_current_document_asset() {
        let (repository, database_path) = open_repository("document-text-all");
        let folder = test_document_folder("document-text-all-source");
        let docx_path = folder.join("lesson.docx");
        let pdf_path = folder.join("lesson.pdf");
        write_test_docx(&docx_path, "全体更新の本文");
        fs::write(&pdf_path, b"%PDF-1.4").expect("test pdf should be saved");
        let docx_asset = sample_document_asset(&docx_path);
        let pdf_asset = sample_document_asset(&pdf_path);

        repository
            .replace_assets(
                AssetKind::Document,
                &[docx_asset.clone(), pdf_asset.clone()],
            )
            .expect("document assets should save");
        repository
            .refresh_document_texts_all(
                &[docx_asset.clone(), pdf_asset.clone()],
                "2026-06-14T01:00:00.000Z",
            )
            .expect("all document texts should refresh");

        let texts = repository
            .list_document_texts()
            .expect("document texts should load");
        let docx_text = texts
            .iter()
            .find(|record| record.file_path == docx_asset.file_path)
            .expect("docx text should exist");
        let pdf_text = texts
            .iter()
            .find(|record| record.file_path == pdf_asset.file_path)
            .expect("pdf text should exist");

        assert_eq!(texts.len(), 2);
        assert_eq!(docx_text.status, DocumentTextStatus::Ready);
        assert_eq!(docx_text.extracted_text, "全体更新の本文");
        assert_eq!(pdf_text.status, DocumentTextStatus::Unsupported);

        let _ = fs::remove_dir_all(folder);
        let _ = fs::remove_file(database_path);
    }

    #[test]
    fn sqlite_repository_refreshes_document_texts_for_target_folders_only() {
        let (repository, database_path) = open_repository("document-text-partial");
        let bio_folder = test_document_folder("document-text-bio");
        let common_folder = test_document_folder("document-text-common");
        let bio_path = bio_folder.join("bio.docx");
        let common_path = common_folder.join("common.docx");
        write_test_docx(&bio_path, "古い生物本文");
        write_test_docx(&common_path, "共通本文");
        let bio_asset = sample_document_asset(&bio_path);
        let common_asset = sample_document_asset(&common_path);
        repository
            .replace_assets(
                AssetKind::Document,
                &[bio_asset.clone(), common_asset.clone()],
            )
            .expect("document assets should save");
        repository
            .refresh_document_texts_all(
                &[bio_asset.clone(), common_asset.clone()],
                "2026-06-14T01:00:00.000Z",
            )
            .expect("initial document texts should refresh");
        write_test_docx(&bio_path, "新しい生物本文");
        fs::write(&common_path, b"broken outside target folder")
            .expect("outside docx should be overwritten");
        let bio_asset_changed = AssetRecord {
            modified_at: Some("2026-06-15T00:00:00.000Z".to_string()),
            size: Some(256),
            ..bio_asset.clone()
        };
        let common_asset_changed = AssetRecord {
            modified_at: Some("2026-06-15T00:00:00.000Z".to_string()),
            size: Some(256),
            ..common_asset.clone()
        };

        repository
            .replace_assets(
                AssetKind::Document,
                &[bio_asset_changed.clone(), common_asset_changed],
            )
            .expect("document assets should save");
        repository
            .refresh_document_texts_for_folders(
                &[bio_folder.to_string_lossy().to_string()],
                &[bio_asset_changed.clone()],
                "2026-06-14T02:00:00.000Z",
            )
            .expect("target document texts should refresh");

        let bio_text = repository
            .get_document_text(&bio_asset.file_path)
            .expect("bio text should load")
            .expect("bio text should exist");
        let common_text = repository
            .get_document_text(&common_asset.file_path)
            .expect("common text should load")
            .expect("common text should exist");

        assert_eq!(bio_text.status, DocumentTextStatus::Ready);
        assert_eq!(bio_text.extracted_text, "新しい生物本文");
        assert_eq!(bio_text.extracted_at, "2026-06-14T02:00:00.000Z");
        assert_eq!(common_text.status, DocumentTextStatus::Ready);
        assert_eq!(common_text.extracted_text, "共通本文");
        assert_eq!(common_text.extracted_at, "2026-06-14T01:00:00.000Z");

        let _ = fs::remove_dir_all(bio_folder);
        let _ = fs::remove_dir_all(common_folder);
        let _ = fs::remove_file(database_path);
    }

    #[test]
    fn sqlite_repository_partial_refresh_removes_only_stale_texts_inside_target_folders() {
        let (repository, database_path) = open_repository("document-text-stale");
        let bio_folder = test_document_folder("document-text-stale-bio");
        let common_folder = test_document_folder("document-text-stale-common");
        let removed_path = bio_folder.join("removed.docx");
        let kept_path = common_folder.join("kept.docx");
        write_test_docx(&removed_path, "削除予定本文");
        write_test_docx(&kept_path, "保持する本文");
        let removed_asset = sample_document_asset(&removed_path);
        let kept_asset = sample_document_asset(&kept_path);
        repository
            .replace_assets(
                AssetKind::Document,
                &[removed_asset.clone(), kept_asset.clone()],
            )
            .expect("document assets should save");
        repository
            .refresh_document_texts_all(
                &[removed_asset.clone(), kept_asset.clone()],
                "2026-06-14T01:00:00.000Z",
            )
            .expect("initial document texts should refresh");

        repository
            .replace_assets(AssetKind::Document, &[kept_asset.clone()])
            .expect("document assets should save");
        repository
            .refresh_document_texts_for_folders(
                &[bio_folder.to_string_lossy().to_string()],
                &[],
                "2026-06-14T02:00:00.000Z",
            )
            .expect("target folder text should be removed");

        assert!(repository
            .get_document_text(&removed_asset.file_path)
            .expect("removed text lookup should work")
            .is_none());
        assert!(repository
            .get_document_text(&kept_asset.file_path)
            .expect("kept text lookup should work")
            .is_some());

        let _ = fs::remove_dir_all(bio_folder);
        let _ = fs::remove_dir_all(common_folder);
        let _ = fs::remove_file(database_path);
    }

    #[test]
    fn sqlite_repository_partial_refresh_skips_unchanged_target_docx() {
        let (repository, database_path) = open_repository("document-text-partial-skip");
        let folder = test_document_folder("document-text-partial-skip-source");
        let docx_path = folder.join("lesson.docx");
        write_test_docx(&docx_path, "初回の本文");
        let asset = sample_document_asset(&docx_path);
        repository
            .replace_assets(AssetKind::Document, &[asset.clone()])
            .expect("document asset should save");
        repository
            .refresh_document_texts_all(&[asset.clone()], "2026-06-14T01:00:00.000Z")
            .expect("initial document text should refresh");
        fs::write(&docx_path, b"broken but metadata record is unchanged")
            .expect("docx source should be overwritten");

        repository
            .refresh_document_texts_for_folders(
                &[folder.to_string_lossy().to_string()],
                &[asset.clone()],
                "2026-06-14T02:00:00.000Z",
            )
            .expect("unchanged metadata should reuse existing text");

        let stored = repository
            .get_document_text(&asset.file_path)
            .expect("document text should load")
            .expect("document text should exist");

        assert_eq!(stored.status, DocumentTextStatus::Ready);
        assert_eq!(stored.extracted_text, "初回の本文");
        assert_eq!(stored.extracted_at, "2026-06-14T01:00:00.000Z");

        let _ = fs::remove_dir_all(folder);
        let _ = fs::remove_file(database_path);
    }

    #[test]
    fn sqlite_repository_partial_refresh_marks_broken_docx_failed_without_stopping_other_updates() {
        let (repository, database_path) = open_repository("document-text-partial-broken");
        let folder = test_document_folder("document-text-partial-broken-source");
        let good_path = folder.join("good.docx");
        let broken_path = folder.join("broken.docx");
        write_test_docx(&good_path, "正常な本文");
        fs::write(&broken_path, b"not a docx").expect("broken docx should be saved");
        let good_asset = sample_document_asset(&good_path);
        let broken_asset = sample_document_asset(&broken_path);
        repository
            .replace_assets(
                AssetKind::Document,
                &[good_asset.clone(), broken_asset.clone()],
            )
            .expect("document assets should save");

        repository
            .refresh_document_texts_for_folders(
                &[folder.to_string_lossy().to_string()],
                &[good_asset.clone(), broken_asset.clone()],
                "2026-06-14T01:00:00.000Z",
            )
            .expect("target document texts should refresh");

        let good_text = repository
            .get_document_text(&good_asset.file_path)
            .expect("good text should load")
            .expect("good text should exist");
        let broken_text = repository
            .get_document_text(&broken_asset.file_path)
            .expect("broken text should load")
            .expect("broken text should exist");

        assert_eq!(good_text.status, DocumentTextStatus::Ready);
        assert_eq!(good_text.extracted_text, "正常な本文");
        assert_eq!(broken_text.status, DocumentTextStatus::Failed);
        assert!(broken_text
            .error_message
            .as_deref()
            .unwrap_or("")
            .contains("docx"));

        let _ = fs::remove_dir_all(folder);
        let _ = fs::remove_file(database_path);
    }

    #[test]
    fn sqlite_repository_saves_lists_and_deletes_parts() {
        let (repository, path) = open_repository("parts");

        repository
            .save_part(&sample_part("part-1"))
            .expect("part should save");
        repository
            .save_part(&PartRecord {
                title: "更新した問い".to_string(),
                updated_at: "2026-06-12T00:00:00.000Z".to_string(),
                is_favorite: true,
                use_count: 2,
                last_used_at: Some("2026-06-13T00:00:00.000Z".to_string()),
                ..sample_part("part-1")
            })
            .expect("part should update");

        let parts = repository.list_parts().expect("parts should load");
        assert_eq!(parts.len(), 1);
        assert_eq!(parts[0].title, "更新した問い");
        assert!(parts[0].is_favorite);
        assert_eq!(parts[0].use_count, 2);

        repository
            .delete_part("part-1")
            .expect("part should delete");
        assert!(repository
            .list_parts()
            .expect("parts should load after delete")
            .is_empty());

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_saves_updates_copies_and_deletes_comments_without_touching_parts() {
        let (repository, path) = open_repository("comments");

        repository
            .save_material_set(&super::sqlite_repository::MaterialSetRecord {
                id: "set-1".to_string(),
                name: "生物基礎".to_string(),
                description: "".to_string(),
                agent_instructions: "".to_string(),
                created_at: "2026-06-15T00:00:00.000Z".to_string(),
                updated_at: "2026-06-15T00:00:00.000Z".to_string(),
                last_used_at: Some("2026-06-15T00:00:00.000Z".to_string()),
            })
            .expect("material set should save");
        repository
            .save_part(&sample_part("part-1"))
            .expect("part should save");
        repository
            .add_material_set_part("set-1", "part-1")
            .expect("part should link");

        repository
            .save_comment(&sample_comment("comment-1"))
            .expect("comment should save");
        repository
            .save_comment(&super::sqlite_repository::CommentRecord {
                title: "更新コメント".to_string(),
                is_favorite: true,
                updated_at: "2026-06-15T01:00:00.000Z".to_string(),
                ..sample_comment("comment-1")
            })
            .expect("comment should update");
        repository
            .update_comment_last_used_at("comment-1", "2026-06-15T02:00:00.000Z")
            .expect("last used should update");

        let comments = repository.list_comments().expect("comments should load");
        let part_ids = repository
            .list_material_set_part_ids("set-1")
            .expect("part links should load");

        assert_eq!(comments.len(), 1);
        assert_eq!(comments[0].title, "更新コメント");
        assert!(comments[0].is_favorite);
        assert_eq!(
            comments[0].last_used_at,
            Some("2026-06-15T02:00:00.000Z".to_string())
        );
        assert_eq!(part_ids, vec!["part-1".to_string()]);

        repository
            .delete_comment("comment-1")
            .expect("comment should delete");

        assert!(repository
            .list_comments()
            .expect("comments should load after delete")
            .is_empty());
        assert_eq!(
            repository
                .list_material_set_part_ids("set-1")
                .expect("part links should remain"),
            vec!["part-1".to_string()]
        );

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_saves_updates_and_deletes_comment_sets_without_deleting_comments() {
        let (repository, path) = open_repository("comment-sets");

        repository
            .save_comment_set(&sample_comment_set("comment-set-report"))
            .expect("comment set should save");
        repository
            .save_comment_set(&CommentSetRecord {
                name: "ノートチェック".to_string(),
                updated_at: "2026-06-15T01:00:00.000Z".to_string(),
                ..sample_comment_set("comment-set-report")
            })
            .expect("comment set should update");
        repository
            .save_comment(&super::sqlite_repository::CommentRecord {
                id: "comment-in-set".to_string(),
                comment_set_id: "comment-set-report".to_string(),
                body: "考察が具体的です。".to_string(),
                ..sample_comment("comment-in-set")
            })
            .expect("comment should save in comment set");

        let comment_sets = repository
            .list_comment_sets()
            .expect("comment sets should load");
        assert_eq!(comment_sets[0].id, "comment-set-uncategorized");
        assert!(comment_sets.iter().any(|comment_set| {
            comment_set.id == "comment-set-report" && comment_set.name == "ノートチェック"
        }));
        assert_eq!(
            repository
                .list_comments()
                .expect("comments should load before deleting set")
                .len(),
            1
        );

        repository
            .delete_comment_set("comment-set-uncategorized")
            .expect("default comment set delete should be ignored");
        assert!(repository
            .list_comment_sets()
            .expect("comment sets should load after default delete")
            .iter()
            .any(|comment_set| comment_set.id == "comment-set-uncategorized"));

        repository
            .delete_comment_set("comment-set-report")
            .expect("comment set should delete");
        let comment_sets_after_delete = repository
            .list_comment_sets()
            .expect("comment sets should load after delete");
        let comments_after_delete = repository
            .list_comments()
            .expect("comments should load after deleting set");
        assert!(!comment_sets_after_delete
            .iter()
            .any(|comment_set| comment_set.id == "comment-set-report"));
        assert_eq!(comments_after_delete.len(), 1);
        assert_eq!(
            comments_after_delete[0].comment_set_id,
            "comment-set-uncategorized"
        );

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_migrates_existing_comments_into_the_default_comment_set() {
        let path = test_database_path("old-comments");
        {
            let connection = Connection::open(&path).expect("old database should open");
            connection
                .execute_batch(
                    r#"
CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL,
  tags_json TEXT NOT NULL,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_used_at TEXT
);

INSERT INTO comments(
  id,
  title,
  body,
  category,
  tags_json,
  is_favorite,
  created_at,
  updated_at,
  last_used_at
)
VALUES (
  'old-comment',
  '旧コメント',
  '旧データのコメント本文',
  '',
  '[]',
  0,
  '2026-06-15T00:00:00.000Z',
  '2026-06-15T00:00:00.000Z',
  NULL
);
                    "#,
                )
                .expect("old comments schema should be created");
        }

        let repository =
            SqliteRepository::new(path.clone()).expect("repository should migrate old comments");
        let comment_sets = repository
            .list_comment_sets()
            .expect("comment sets should load after migration");
        let comments = repository
            .list_comments()
            .expect("comments should load after migration");

        assert!(comment_sets.iter().any(|comment_set| {
            comment_set.id == "comment-set-uncategorized" && comment_set.name == "未分類"
        }));
        assert_eq!(comments.len(), 1);
        assert_eq!(comments[0].id, "old-comment");
        assert_eq!(comments[0].comment_set_id, "comment-set-uncategorized");

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_saves_lists_and_deletes_agent_threads_by_material_set() {
        let (repository, path) = open_repository("agent-threads");

        repository
            .save_agent_thread(&sample_agent_thread("thread-bio", "set-bio"))
            .expect("bio chat should save");
        repository
            .save_agent_thread(&sample_agent_thread("thread-chem", "set-chem"))
            .expect("chem chat should save");
        repository
            .save_agent_thread(&AgentThreadRecord {
                title: "更新した生物チャット".to_string(),
                answer_draft: "更新回答".to_string(),
                messages: vec![
                    AgentMessageRecord {
                        id: "thread-bio-message-2".to_string(),
                        role: "user".to_string(),
                        content: "別の問い".to_string(),
                        created_at: "2026-06-16T00:02:00.000Z".to_string(),
                    },
                    AgentMessageRecord {
                        id: "thread-bio-message-3".to_string(),
                        role: "assistant".to_string(),
                        content: "回答".to_string(),
                        created_at: "2026-06-16T00:03:00.000Z".to_string(),
                    },
                ],
                updated_at: "2026-06-16T00:03:00.000Z".to_string(),
                ..sample_agent_thread("thread-bio", "set-bio")
            })
            .expect("bio chat should update");

        let bio_threads = repository
            .list_agent_threads("set-bio")
            .expect("bio chats should load");
        let chem_threads = repository
            .list_agent_threads("set-chem")
            .expect("chem chats should load");

        assert_eq!(bio_threads.len(), 1);
        assert_eq!(bio_threads[0].id, "thread-bio");
        assert_eq!(bio_threads[0].title, "更新した生物チャット");
        assert_eq!(bio_threads[0].answer_draft, "更新回答");
        assert_eq!(bio_threads[0].messages.len(), 2);
        assert_eq!(chem_threads.len(), 1);
        assert_eq!(chem_threads[0].id, "thread-chem");

        repository
            .delete_agent_thread("thread-bio")
            .expect("bio chat should delete");

        assert!(repository
            .list_agent_threads("set-bio")
            .expect("bio chats should load after delete")
            .is_empty());
        assert_eq!(
            repository
                .list_agent_threads("set-chem")
                .expect("chem chats should remain")
                .len(),
            1
        );

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_saves_lists_and_discards_agent_artifacts() {
        let (repository, path) = open_repository("agent-artifacts");

        repository
            .save_agent_thread(&sample_agent_thread("thread-bio", "set-bio"))
            .expect("chat should save");
        repository
            .save_agent_artifact(&super::sqlite_repository::AgentArtifactRecord {
                id: "artifact-1".to_string(),
                chat_id: "thread-bio".to_string(),
                source_file_path: Some("C:\\Materials\\cell.png".to_string()),
                output_file_path: "C:\\App\\artifacts\\images\\cell-output.png".to_string(),
                parent_artifact_id: None,
                created_at: "2026-06-24T00:00:00.000Z".to_string(),
                prompt: "輪郭をはっきり".to_string(),
                status: "active".to_string(),
            })
            .expect("artifact should save");
        repository
            .save_agent_artifact(&super::sqlite_repository::AgentArtifactRecord {
                id: "artifact-2".to_string(),
                chat_id: "thread-bio".to_string(),
                source_file_path: Some("C:\\App\\artifacts\\images\\cell-output.png".to_string()),
                output_file_path: "C:\\App\\artifacts\\images\\cell-output-2.png".to_string(),
                parent_artifact_id: Some("artifact-1".to_string()),
                created_at: "2026-06-24T00:01:00.000Z".to_string(),
                prompt: "白黒化".to_string(),
                status: "active".to_string(),
            })
            .expect("child artifact should save");

        let artifacts = repository
            .list_agent_artifacts("thread-bio")
            .expect("artifacts should load");
        assert_eq!(artifacts.len(), 2);
        assert_eq!(artifacts[1].parent_artifact_id, Some("artifact-1".to_string()));

        let discarded_path = repository
            .discard_agent_artifact("artifact-1")
            .expect("artifact should discard");
        assert_eq!(
            discarded_path,
            Some("C:\\App\\artifacts\\images\\cell-output.png".to_string())
        );
        let active_artifacts = repository
            .list_agent_artifacts("thread-bio")
            .expect("active artifacts should load");
        assert_eq!(active_artifacts.len(), 1);
        assert_eq!(active_artifacts[0].id, "artifact-2");

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_migrates_existing_agent_chats_to_all_material_sets() {
        let path = test_database_path("old-agent-chats");
        {
            let connection = Connection::open(&path).expect("old database should open");
            connection
                .execute_batch(
                    r#"
CREATE TABLE chats (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  chat_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL
);

INSERT INTO chats(id, title, created_at, updated_at)
VALUES ('old-chat', '旧チャット', '2026-06-16T00:00:00.000Z', '2026-06-16T00:00:00.000Z');

INSERT INTO messages(id, chat_id, role, content, created_at)
VALUES ('old-message', 'old-chat', 'user', '旧ログ', '2026-06-16T00:00:00.000Z');
                    "#,
                )
                .expect("old chats schema should be created");
        }

        let repository =
            SqliteRepository::new(path.clone()).expect("repository should migrate old chats");
        let threads = repository
            .list_agent_threads("__all__")
            .expect("old chats should load under all material sets");

        assert_eq!(threads.len(), 1);
        assert_eq!(threads[0].id, "old-chat");
        assert_eq!(threads[0].material_set_id, "__all__");
        assert_eq!(threads[0].messages[0].content, "旧ログ");

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_saves_material_sets_and_links_assets() {
        let (repository, path) = open_repository("material-sets");

        repository
            .save_material_set(&super::sqlite_repository::MaterialSetRecord {
                id: "set-1".to_string(),
                name: "生物基礎".to_string(),
                description: "高校1年向け".to_string(),
                agent_instructions: "用語は生物基礎範囲に抑える。".to_string(),
                created_at: "2026-06-14T00:00:00.000Z".to_string(),
                updated_at: "2026-06-14T00:00:00.000Z".to_string(),
                last_used_at: Some("2026-06-14T00:00:00.000Z".to_string()),
            })
            .expect("material set should save");
        repository
            .upsert_asset_folder(
                AssetKind::Image,
                "C:\\Materials\\Biology",
                "2026-06-14T00:00:00.000Z",
                "2026-06-14T00:00:00.000Z",
            )
            .expect("image folder should save");
        repository
            .upsert_asset_folder(
                AssetKind::Document,
                "C:\\Materials\\Tests",
                "2026-06-14T00:00:00.000Z",
                "2026-06-14T00:00:00.000Z",
            )
            .expect("document folder should save");
        repository
            .add_material_set_folder("set-1", "image:C:\\Materials\\Biology")
            .expect("image folder should link");
        repository
            .add_material_set_folder("set-1", "document:C:\\Materials\\Tests")
            .expect("document folder should link");
        repository
            .save_part(&sample_part("part-1"))
            .expect("part should save");
        repository
            .add_material_set_part("set-1", "part-1")
            .expect("part should link");

        let material_sets = repository
            .list_material_sets()
            .expect("material sets should load");
        let folders = repository
            .list_material_set_folders("set-1")
            .expect("linked folders should load");
        let part_ids = repository
            .list_material_set_part_ids("set-1")
            .expect("linked part ids should load");

        assert_eq!(material_sets.len(), 1);
        assert_eq!(material_sets[0].name, "生物基礎");
        assert_eq!(folders.len(), 2);
        assert!(folders
            .iter()
            .any(|folder| folder.path == "C:\\Materials\\Biology"));
        assert!(folders
            .iter()
            .any(|folder| folder.path == "C:\\Materials\\Tests"));
        assert_eq!(part_ids, vec!["part-1".to_string()]);

        repository
            .delete_material_set("set-1")
            .expect("material set should delete");
        assert!(repository
            .list_material_sets()
            .expect("material sets should load after delete")
            .is_empty());
        assert!(repository
            .list_material_set_part_ids("set-1")
            .expect("part links should be deleted")
            .is_empty());

        let _ = fs::remove_file(path);
    }

    #[test]
    fn sqlite_repository_replaces_material_set_folders_without_deleting_parts_or_asset_folders() {
        let (repository, path) = open_repository("material-set-folder-replace");

        repository
            .save_material_set(&super::sqlite_repository::MaterialSetRecord {
                id: "set-1".to_string(),
                name: "生物基礎".to_string(),
                description: "".to_string(),
                agent_instructions: "用語は生物基礎範囲に抑える。".to_string(),
                created_at: "2026-06-14T00:00:00.000Z".to_string(),
                updated_at: "2026-06-14T00:00:00.000Z".to_string(),
                last_used_at: Some("2026-06-14T00:00:00.000Z".to_string()),
            })
            .expect("material set should save");
        for (kind, path) in [
            (AssetKind::Image, "C:\\Materials\\Biology"),
            (AssetKind::Document, "C:\\Materials\\Biology"),
            (AssetKind::Image, "C:\\Materials\\Chemistry"),
            (AssetKind::Document, "C:\\Materials\\Chemistry"),
        ] {
            repository
                .upsert_asset_folder(
                    kind,
                    path,
                    "2026-06-14T00:00:00.000Z",
                    "2026-06-14T00:00:00.000Z",
                )
                .expect("asset folder should save");
        }
        repository
            .add_material_set_folder("set-1", "image:C:\\Materials\\Biology")
            .expect("old image folder should link");
        repository
            .add_material_set_folder("set-1", "document:C:\\Materials\\Biology")
            .expect("old document folder should link");
        repository
            .save_part(&sample_part("part-1"))
            .expect("part should save");
        repository
            .add_material_set_part("set-1", "part-1")
            .expect("part should link");

        repository
            .replace_material_set_folders(
                "set-1",
                &[
                    "image:C:\\Materials\\Chemistry".to_string(),
                    "document:C:\\Materials\\Chemistry".to_string(),
                ],
            )
            .expect("folder links should replace");

        let folders = repository
            .list_material_set_folders("set-1")
            .expect("linked folders should load");
        let part_ids = repository
            .list_material_set_part_ids("set-1")
            .expect("part links should load");
        let image_folders = repository
            .list_asset_folders(AssetKind::Image)
            .expect("image asset folders should load");

        assert_eq!(folders.len(), 2);
        assert!(folders
            .iter()
            .all(|folder| folder.path == "C:\\Materials\\Chemistry"));
        assert!(folders.iter().any(|folder| folder.kind == AssetKind::Image));
        assert!(folders
            .iter()
            .any(|folder| folder.kind == AssetKind::Document));
        assert_eq!(part_ids, vec!["part-1".to_string()]);
        assert!(image_folders
            .iter()
            .any(|folder| folder.path == "C:\\Materials\\Biology"));
        assert!(image_folders
            .iter()
            .any(|folder| folder.path == "C:\\Materials\\Chemistry"));

        let _ = fs::remove_file(path);
    }
}
