use arboard::{Clipboard, ImageData};
use image::ImageReader;
use serde::{Deserialize, Serialize};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::{
    borrow::Cow,
    fs,
    path::{Path, PathBuf},
    process::Command,
    time::UNIX_EPOCH,
};
use tauri::{Manager, PhysicalPosition, State};

mod codex_app_server;
mod sqlite_repository;

use sqlite_repository::{AssetKind, AssetRecord, MaterialSetRecord, PartRecord, SqliteRepository};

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

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct PartDto {
    id: String,
    title: String,
    category: String,
    tags: Vec<String>,
    body: String,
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

        Ok(Self {
            id: value.id,
            title: value.title,
            category: value.category,
            tags_json,
            body: value.body,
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
            title: value.title,
            category: value.category,
            tags,
            body: value.body,
            created_at: value.created_at,
            updated_at: value.updated_at,
            last_used_at: value.last_used_at,
            use_count: Some(value.use_count),
            is_favorite: Some(value.is_favorite),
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

const IMAGE_EXTENSIONS: [&str; 6] = ["jpg", "jpeg", "png", "webp", "gif", "bmp"];
const DOCUMENT_EXTENSIONS: [&str; 2] = ["pdf", "docx"];

struct WorkAreaBounds {
    x: i32,
    y: i32,
    width: u32,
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
async fn open_document_file(file_path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || open_document_file_blocking(file_path))
        .await
        .map_err(|error| format!("文書起動処理が中断されました: {error}"))?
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
    repository.replace_assets(kind, &records)
}

#[tauri::command]
fn sqlite_list_assets(
    repository: State<'_, SqliteRepository>,
    kind: AssetKind,
) -> Result<Vec<AssetRecord>, String> {
    repository.list_assets(kind)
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
            let sqlite_repository = SqliteRepository::new(app_data_dir.join("sebastian.sqlite"))?;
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
            open_document_file,
            codex_agent_turn,
            codex_agent_diagnostics,
            sqlite_get_app_meta,
            sqlite_set_app_meta,
            sqlite_get_setting,
            sqlite_set_setting,
            sqlite_list_asset_folders,
            sqlite_upsert_asset_folder,
            sqlite_replace_assets,
            sqlite_list_assets,
            sqlite_list_parts,
            sqlite_save_part,
            sqlite_delete_part,
            sqlite_list_material_sets,
            sqlite_save_material_set,
            sqlite_delete_material_set,
            sqlite_list_material_set_folders,
            sqlite_add_material_set_folder,
            sqlite_list_material_set_part_ids,
            sqlite_add_material_set_part
        ])
        .run(tauri::generate_context!())
        .expect("error while running Sebastian");
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgba, RgbaImage};
    use std::time::{SystemTime, UNIX_EPOCH};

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
    use super::sqlite_repository::{AssetKind, AssetRecord, PartRecord, SqliteRepository};
    use std::{
        fs,
        path::PathBuf,
        time::{SystemTime, UNIX_EPOCH},
    };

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

    fn sample_part(id: &str) -> PartRecord {
        PartRecord {
            id: id.to_string(),
            title: "導入の問い".to_string(),
            category: "問い".to_string(),
            tags_json: "[\"世界史\",\"導入\"]".to_string(),
            body: "この時代の人々は何を大切にしていたのだろうか。".to_string(),
            created_at: "2026-06-11T00:00:00.000Z".to_string(),
            updated_at: "2026-06-11T00:00:00.000Z".to_string(),
            last_used_at: None,
            use_count: 0,
            is_favorite: false,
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
}
