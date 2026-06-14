use arboard::{Clipboard, ImageData};
use image::ImageReader;
use serde::Serialize;
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::{
    borrow::Cow,
    fs,
    path::{Path, PathBuf},
    process::Command,
    time::UNIX_EPOCH,
};
use tauri::{Manager, PhysicalPosition};

mod codex_app_server;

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
    kind: &'static str,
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
    let modified_at = path
        .metadata()
        .and_then(|metadata| metadata.modified())
        .ok()
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis());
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
    let modified_at = path
        .metadata()
        .and_then(|metadata| metadata.modified())
        .ok()
        .and_then(|modified| modified.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis());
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
            codex_agent_diagnostics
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
