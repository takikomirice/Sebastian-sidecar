use serde_json::{json, Value};
#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;
use std::{
    collections::HashSet,
    env,
    ffi::OsString,
    fmt, fs,
    io::{BufRead, BufReader, ErrorKind, Write},
    path::{Path, PathBuf},
    process::{Child, Command, Stdio},
    sync::mpsc::{self, Receiver},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const USER_CODEX_ERROR: &str =
    "Codex App Serverに接続できませんでした。\ncodex CLIがインストール済みか、ログイン済みかを確認してください。\n診断ボタンで検出状況を確認できます。";
const USER_CODEX_NOT_FOUND_ERROR: &str =
    "Codex App Serverに接続できませんでした。\nCodex CLIが見つかりません。npm / pnpm のグローバルインストール先を確認してください。\n診断ボタンで検出状況を確認できます。";
const CODEX_CLI_NOT_FOUND_MESSAGE: &str =
    "Codex CLIが見つかりません。\nnpm / pnpm のグローバルインストール先を確認してください。\nCodex CLIのインストール後、codexにログインしてから再診断してください。";
const CODEX_CLI_UNAVAILABLE_MESSAGE: &str =
    "Codex CLIを実行できませんでした。インストールとcodexログイン状態を確認してください。";
const CODEX_APP_SERVER_UNAVAILABLE_MESSAGE: &str =
    "codex は見つかりましたが app-server を確認できませんでした。Codex CLIのバージョンとログイン状態を確認してください。";
const CODEX_READY_MESSAGE: &str = "Codex接続の準備ができています。";
#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum DiagnosticCommandStatus {
    Success,
    Failed,
    NotFound,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum TurnSignal {
    Continue,
    Completed,
}

#[derive(Debug)]
pub struct CodexAgentError {
    user_message: String,
    detail: String,
}

impl CodexAgentError {
    fn new(detail: impl Into<String>) -> Self {
        Self {
            user_message: USER_CODEX_ERROR.to_string(),
            detail: detail.into(),
        }
    }

    fn codex_not_found(detail: impl Into<String>) -> Self {
        Self {
            user_message: USER_CODEX_NOT_FOUND_ERROR.to_string(),
            detail: detail.into(),
        }
    }

    pub fn user_message(&self) -> &str {
        &self.user_message
    }
}

impl fmt::Display for CodexAgentError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(formatter, "{} ({})", self.user_message, self.detail)
    }
}

pub fn build_request(id: u64, method: &str, params: Value) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "method": method,
        "params": params
    })
}

pub fn build_notification(method: &str) -> Value {
    json!({
        "jsonrpc": "2.0",
        "method": method
    })
}

pub fn extract_response_result(message: &Value) -> Result<Value, CodexAgentError> {
    if let Some(error) = message.get("error") {
        return Err(CodexAgentError::new(format!(
            "JSON-RPC error response: {error}"
        )));
    }

    message
        .get("result")
        .cloned()
        .ok_or_else(|| CodexAgentError::new(format!("JSON-RPC response has no result: {message}")))
}

pub struct TurnCollector {
    thread_id: String,
    answer: String,
}

struct ResponseWaitResult {
    completed: bool,
}

impl TurnCollector {
    pub fn new(thread_id: String) -> Self {
        Self {
            thread_id,
            answer: String::new(),
        }
    }

    pub fn answer(&self) -> &str {
        &self.answer
    }

    pub fn handle_notification(&mut self, message: &Value) -> Result<TurnSignal, CodexAgentError> {
        let method = message.get("method").and_then(Value::as_str).unwrap_or("");
        let params = message.get("params").unwrap_or(&Value::Null);
        let thread_id = params.get("threadId").and_then(Value::as_str);

        if thread_id.is_some_and(|value| value != self.thread_id) {
            return Ok(TurnSignal::Continue);
        }

        match method {
            "item/agentMessage/delta" => {
                if let Some(delta) = params.get("delta").and_then(Value::as_str) {
                    self.answer.push_str(delta);
                    Ok(TurnSignal::Continue)
                } else {
                    Err(CodexAgentError::new(format!(
                        "agent delta notification missing delta: {message}"
                    )))
                }
            }
            "turn/completed" => {
                let status = params
                    .get("turn")
                    .and_then(|turn| turn.get("status"))
                    .and_then(Value::as_str)
                    .unwrap_or("");

                if status == "completed" {
                    Ok(TurnSignal::Completed)
                } else {
                    Err(CodexAgentError::new(format!(
                        "turn completed with non-completed status: {message}"
                    )))
                }
            }
            "error" => Err(CodexAgentError::new(format!(
                "server error notification: {message}"
            ))),
            _ => Ok(TurnSignal::Continue),
        }
    }
}

pub fn build_initialize_params() -> Value {
    json!({
        "clientInfo": {
            "name": "sebastian",
            "title": "Sebastian",
            "version": env!("CARGO_PKG_VERSION")
        },
        "capabilities": {
            "experimentalApi": true
        }
    })
}

pub fn build_thread_start_params(cwd: String) -> Value {
    let base_instructions = [
        "あなたは高校理科教員の授業準備を補助するAGENTです。",
        "Wordを置き換えるのではなく、教員がWordでプリントを作る横で、問い立て・変換・調査相談を支援します。",
        "説明文の代筆より、問いの候補出しを優先してください。",
        "最終判断は教員が行います。",
        "出力はコピーしやすく、短く、授業プリントに使いやすい形にしてください。",
        "ファイル編集やシェルコマンド実行は行わず、質問への回答だけを行ってください。",
    ]
    .join("\n");

    json!({
        "cwd": cwd,
        "approvalPolicy": "never",
        "sandbox": "read-only",
        "config": {
            "web_search": "disabled",
            "tools": {
                "view_image": false
            }
        },
        "baseInstructions": base_instructions,
        "ephemeral": true,
        "experimentalRawEvents": false,
        "persistExtendedHistory": false
    })
}

pub fn normalize_codex_reasoning_effort(value: &str) -> &'static str {
    match value {
        "low" => "low",
        "medium" => "medium",
        "high" => "high",
        "xhigh" => "xhigh",
        _ => "high",
    }
}

pub fn build_turn_start_params(thread_id: &str, prompt: &str, effort: &str) -> Value {
    json!({
        "threadId": thread_id,
        "input": [
            {
                "type": "text",
                "text": prompt,
                "text_elements": []
            }
        ],
        "effort": normalize_codex_reasoning_effort(effort),
        "approvalPolicy": "never",
        "sandboxPolicy": {
            "type": "readOnly",
            "networkAccess": false
        }
    })
}

pub fn run_codex_agent_turn(
    prompt: String,
    effort: String,
    timeout: Duration,
) -> Result<String, CodexAgentError> {
    let mut child = spawn_codex_app_server()?;
    let result = run_codex_agent_turn_with_child(&mut child, prompt, effort, timeout);
    let _ = child.kill();
    let _ = child.wait();
    result
}

pub fn run_codex_agent_diagnostics() -> String {
    let codex_path = match resolve_codex_command() {
        Ok(path) => path,
        Err(error) => {
            eprintln!("Codex CLI resolution failed: {error}");
            return diagnostics_message(
                DiagnosticCommandStatus::NotFound,
                DiagnosticCommandStatus::Failed,
                None,
            );
        }
    };

    let version_status = run_codex_diagnostic_command(&codex_path, &["--version"]);

    if version_status != DiagnosticCommandStatus::Success {
        return diagnostics_message(
            version_status,
            DiagnosticCommandStatus::Failed,
            Some(&codex_path),
        );
    }

    let app_server_status = run_codex_diagnostic_command(&codex_path, &["app-server", "--help"]);
    diagnostics_message(version_status, app_server_status, Some(&codex_path))
}

fn diagnostics_message(
    version_status: DiagnosticCommandStatus,
    app_server_status: DiagnosticCommandStatus,
    codex_path: Option<&Path>,
) -> String {
    if version_status == DiagnosticCommandStatus::NotFound {
        return CODEX_CLI_NOT_FOUND_MESSAGE.to_string();
    }

    if version_status != DiagnosticCommandStatus::Success {
        return diagnostics_message_with_path(CODEX_CLI_UNAVAILABLE_MESSAGE, codex_path);
    }

    if app_server_status != DiagnosticCommandStatus::Success {
        return diagnostics_message_with_path(CODEX_APP_SERVER_UNAVAILABLE_MESSAGE, codex_path);
    }

    diagnostics_message_with_path(CODEX_READY_MESSAGE, codex_path)
}

fn diagnostics_message_with_path(message: &str, codex_path: Option<&Path>) -> String {
    match codex_path {
        Some(path) => format!("{message}\n使用中: {}", path.display()),
        None => message.to_string(),
    }
}

fn run_codex_diagnostic_command(codex_path: &Path, args: &[&str]) -> DiagnosticCommandStatus {
    match codex_child_command(codex_path)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
    {
        Ok(status) if status.success() => DiagnosticCommandStatus::Success,
        Ok(_) => DiagnosticCommandStatus::Failed,
        Err(error) if error.kind() == ErrorKind::NotFound => DiagnosticCommandStatus::NotFound,
        Err(error) => {
            eprintln!(
                "Codex diagnostic command failed for {}: {error}",
                codex_path.display()
            );
            DiagnosticCommandStatus::Failed
        }
    }
}

fn resolve_codex_command() -> Result<PathBuf, CodexAgentError> {
    resolve_codex_command_with(|name| env::var_os(name), |path| path.is_file()).ok_or_else(|| {
        CodexAgentError::codex_not_found("codex executable was not found in PATH or fallback bins")
    })
}

fn resolve_codex_command_with<E, F>(env_value: E, is_file: F) -> Option<PathBuf>
where
    E: Fn(&str) -> Option<OsString>,
    F: Fn(&Path) -> bool,
{
    codex_path_candidate_paths(&env_value)
        .into_iter()
        .chain(codex_fallback_candidate_paths(&env_value))
        .find(|path| is_file(path))
}

fn codex_path_candidate_paths<E>(env_value: E) -> Vec<PathBuf>
where
    E: Fn(&str) -> Option<OsString>,
{
    let Some(path_value) = env_value("PATH") else {
        return Vec::new();
    };

    env::split_paths(&path_value)
        .flat_map(|directory| {
            codex_executable_names()
                .iter()
                .map(move |file_name| directory.join(file_name))
        })
        .collect()
}

fn codex_fallback_candidate_paths<E>(env_value: E) -> Vec<PathBuf>
where
    E: Fn(&str) -> Option<OsString>,
{
    #[cfg(target_os = "windows")]
    {
        let mut candidates = Vec::new();
        let mut seen = HashSet::new();

        if let Some(app_data) = env_value("APPDATA") {
            push_codex_candidate_dir(
                PathBuf::from(app_data).join("npm"),
                &mut candidates,
                &mut seen,
            );
        }

        if let Some(local_app_data) = env_value("LOCALAPPDATA") {
            push_codex_candidate_dir(
                PathBuf::from(local_app_data).join("pnpm"),
                &mut candidates,
                &mut seen,
            );
        }

        if let Some(pnpm_home) = env_value("PNPM_HOME") {
            push_codex_candidate_dir(PathBuf::from(pnpm_home), &mut candidates, &mut seen);
        }

        if let Some(user_profile) = env_value("USERPROFILE") {
            let user_profile = PathBuf::from(user_profile);
            push_codex_candidate_dir(
                user_profile.join("AppData").join("Roaming").join("npm"),
                &mut candidates,
                &mut seen,
            );
            push_codex_candidate_dir(
                user_profile.join("AppData").join("Local").join("pnpm"),
                &mut candidates,
                &mut seen,
            );
        }

        candidates
    }

    #[cfg(not(target_os = "windows"))]
    {
        let _ = env_value;
        Vec::new()
    }
}

fn push_codex_candidate_dir(
    directory: PathBuf,
    candidates: &mut Vec<PathBuf>,
    seen: &mut HashSet<PathBuf>,
) {
    for file_name in codex_executable_names() {
        let candidate = directory.join(file_name);
        if seen.insert(candidate.clone()) {
            candidates.push(candidate);
        }
    }
}

#[cfg(target_os = "windows")]
fn codex_executable_names() -> &'static [&'static str] {
    &["codex.cmd", "codex.exe", "codex"]
}

#[cfg(not(target_os = "windows"))]
fn codex_executable_names() -> &'static [&'static str] {
    &["codex"]
}

fn codex_child_command(codex_path: &Path) -> Command {
    let mut command = Command::new(codex_path);
    configure_codex_child_process(&mut command);
    command
}

#[cfg(target_os = "windows")]
fn configure_codex_child_process(command: &mut Command) {
    command.creation_flags(codex_child_process_creation_flags());
}

#[cfg(not(target_os = "windows"))]
fn configure_codex_child_process(_command: &mut Command) {}

#[cfg(target_os = "windows")]
fn codex_child_process_creation_flags() -> u32 {
    CREATE_NO_WINDOW
}

fn run_codex_agent_turn_with_child(
    child: &mut Child,
    prompt: String,
    effort: String,
    timeout: Duration,
) -> Result<String, CodexAgentError> {
    let cwd = create_safe_work_dir()?;
    let mut stdin = child
        .stdin
        .take()
        .ok_or_else(|| CodexAgentError::new("missing child stdin"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| CodexAgentError::new("missing child stdout"))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| CodexAgentError::new("missing child stderr"))?;

    let _stderr_handle = thread::spawn(move || {
        let reader = BufReader::new(stderr);
        for line_result in reader.lines() {
            match line_result {
                Ok(line) => eprintln!("Codex App Server stderr: {line}"),
                Err(error) => {
                    eprintln!("Codex App Server stderr read failed: {error}");
                    break;
                }
            }
        }
    });

    let (line_sender, line_receiver) = mpsc::channel::<Result<String, CodexAgentError>>();
    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line_result in reader.lines() {
            let send_result = line_sender.send(
                line_result
                    .map_err(|error| CodexAgentError::new(format!("stdout read failed: {error}"))),
            );

            if send_result.is_err() {
                break;
            }
        }
    });

    let mut next_id = 1;
    send_json_line(
        &mut stdin,
        &build_request(next_id, "initialize", build_initialize_params()),
    )?;
    wait_for_response(&line_receiver, next_id, timeout)?;
    next_id += 1;

    send_json_line(&mut stdin, &build_notification("initialized"))?;

    send_json_line(
        &mut stdin,
        &build_request(next_id, "thread/start", build_thread_start_params(cwd)),
    )?;
    let thread_start = wait_for_response(&line_receiver, next_id, timeout)?;
    let thread_id = thread_start
        .get("thread")
        .and_then(|thread| thread.get("id"))
        .and_then(Value::as_str)
        .ok_or_else(|| {
            CodexAgentError::new(format!(
                "thread/start response missing thread id: {thread_start}"
            ))
        })?
        .to_string();
    next_id += 1;

    let mut collector = TurnCollector::new(thread_id);
    send_json_line(
        &mut stdin,
        &build_request(
            next_id,
            "turn/start",
            build_turn_start_params(&collector.thread_id, &prompt, &effort),
        ),
    )?;
    let wait_result =
        wait_for_response_collecting(&line_receiver, next_id, timeout, &mut collector)?;

    if !wait_result.completed {
        loop {
            let line = line_receiver.recv_timeout(timeout).map_err(|error| {
                CodexAgentError::new(format!("timeout waiting for turn completion: {error}"))
            })??;
            let message: Value = serde_json::from_str(&line).map_err(|error| {
                CodexAgentError::new(format!("invalid JSON-RPC message: {error}; line={line}"))
            })?;

            if message.get("method").is_some()
                && message.get("id").is_none()
                && collector.handle_notification(&message)? == TurnSignal::Completed
            {
                break;
            }
        }
    }

    if collector.answer().trim().is_empty() {
        return Err(CodexAgentError::new("empty assistant answer"));
    }

    Ok(collector.answer().to_string())
}

fn spawn_codex_app_server() -> Result<Child, CodexAgentError> {
    let codex_path = resolve_codex_command()?;
    eprintln!("Starting Codex App Server: {}", codex_path.display());

    codex_child_command(&codex_path)
        .args(["app-server", "--listen", "stdio://"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| {
            CodexAgentError::new(format!(
                "failed to start codex app-server with {}: {error}",
                codex_path.display()
            ))
        })
}

fn send_json_line(stdin: &mut impl Write, message: &Value) -> Result<(), CodexAgentError> {
    serde_json::to_writer(&mut *stdin, message)
        .map_err(|error| CodexAgentError::new(format!("failed to serialize request: {error}")))?;
    stdin.write_all(b"\n").map_err(|error| {
        CodexAgentError::new(format!("failed to write request newline: {error}"))
    })?;
    stdin
        .flush()
        .map_err(|error| CodexAgentError::new(format!("failed to flush request: {error}")))?;
    Ok(())
}

fn wait_for_response(
    line_receiver: &Receiver<Result<String, CodexAgentError>>,
    request_id: u64,
    timeout: Duration,
) -> Result<Value, CodexAgentError> {
    loop {
        let line = line_receiver.recv_timeout(timeout).map_err(|error| {
            CodexAgentError::new(format!(
                "timeout waiting for JSON-RPC response {request_id}: {error}"
            ))
        })??;
        let message: Value = serde_json::from_str(&line).map_err(|error| {
            CodexAgentError::new(format!("invalid JSON-RPC message: {error}; line={line}"))
        })?;

        if message.get("method").and_then(Value::as_str) == Some("error") {
            return Err(CodexAgentError::new(format!(
                "server error notification while waiting for response: {message}"
            )));
        }

        if message.get("id").and_then(Value::as_u64) != Some(request_id) {
            continue;
        }

        if message.get("method").is_some() {
            return Err(CodexAgentError::new(format!(
                "unexpected server request while waiting for response: {message}"
            )));
        }

        return extract_response_result(&message);
    }
}

fn wait_for_response_collecting(
    line_receiver: &Receiver<Result<String, CodexAgentError>>,
    request_id: u64,
    timeout: Duration,
    collector: &mut TurnCollector,
) -> Result<ResponseWaitResult, CodexAgentError> {
    let mut completed = false;

    loop {
        let line = line_receiver.recv_timeout(timeout).map_err(|error| {
            CodexAgentError::new(format!(
                "timeout waiting for JSON-RPC response {request_id}: {error}"
            ))
        })??;
        let message: Value = serde_json::from_str(&line).map_err(|error| {
            CodexAgentError::new(format!("invalid JSON-RPC message: {error}; line={line}"))
        })?;

        if message.get("method").is_some() && message.get("id").is_none() {
            if collector.handle_notification(&message)? == TurnSignal::Completed {
                completed = true;
            }
            continue;
        }

        if message.get("id").and_then(Value::as_u64) != Some(request_id) {
            continue;
        }

        if message.get("method").is_some() {
            return Err(CodexAgentError::new(format!(
                "unexpected server request while waiting for response: {message}"
            )));
        }

        extract_response_result(&message)?;
        return Ok(ResponseWaitResult { completed });
    }
}

fn create_safe_work_dir() -> Result<String, CodexAgentError> {
    let suffix = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|error| CodexAgentError::new(format!("system clock before UNIX epoch: {error}")))?
        .as_millis();
    let path = std::env::temp_dir().join(format!("sebastian-codex-agent-{suffix}"));
    fs::create_dir_all(&path)
        .map_err(|error| CodexAgentError::new(format!("failed to create safe cwd: {error}")))?;
    Ok(path.to_string_lossy().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::{
        ffi::OsString,
        path::{Path, PathBuf},
    };

    #[test]
    fn request_builder_adds_jsonrpc_method_id_and_params() {
        let request = build_request(
            7,
            "initialize",
            json!({"clientInfo": {"name": "Sebastian"}}),
        );

        assert_eq!(request["jsonrpc"], "2.0");
        assert_eq!(request["id"], 7);
        assert_eq!(request["method"], "initialize");
        assert_eq!(request["params"]["clientInfo"]["name"], "Sebastian");
    }

    #[test]
    fn turn_collector_appends_agent_message_delta_for_matching_thread() {
        let mut collector = TurnCollector::new("thread-1".to_string());
        let message = json!({
            "method": "item/agentMessage/delta",
            "params": {
                "threadId": "thread-1",
                "turnId": "turn-1",
                "itemId": "item-1",
                "delta": "問い候補"
            }
        });

        assert_eq!(
            collector.handle_notification(&message).unwrap(),
            TurnSignal::Continue
        );
        assert_eq!(collector.answer(), "問い候補");
    }

    #[test]
    fn turn_collector_detects_completed_turn() {
        let mut collector = TurnCollector::new("thread-1".to_string());
        let message = json!({
            "method": "turn/completed",
            "params": {
                "threadId": "thread-1",
                "turn": {
                    "id": "turn-1",
                    "items": [],
                    "status": "completed",
                    "error": null
                }
            }
        });

        assert_eq!(
            collector.handle_notification(&message).unwrap(),
            TurnSignal::Completed
        );
    }

    #[test]
    fn turn_collector_returns_safe_error_for_failed_turn() {
        let mut collector = TurnCollector::new("thread-1".to_string());
        let message = json!({
            "method": "turn/completed",
            "params": {
                "threadId": "thread-1",
                "turn": {
                    "id": "turn-1",
                    "items": [],
                    "status": "failed",
                    "error": {
                        "message": "Unauthorized",
                        "codexErrorInfo": "unauthorized",
                        "additionalDetails": "token expired"
                    }
                }
            }
        });

        let error = collector
            .handle_notification(&message)
            .expect_err("failed turn should error");
        assert!(error
            .user_message()
            .contains("Codex App Serverに接続できませんでした"));
    }

    #[test]
    fn response_error_is_reported_safely() {
        let message = json!({
            "jsonrpc": "2.0",
            "id": 1,
            "error": {
                "code": -32601,
                "message": "Method not found"
            }
        });

        let error = extract_response_result(&message).expect_err("error response should fail");
        assert!(error
            .user_message()
            .contains("Codex App Serverに接続できませんでした"));
    }

    #[test]
    fn diagnostics_reports_missing_codex_cli() {
        assert_eq!(
            diagnostics_message(
                DiagnosticCommandStatus::NotFound,
                DiagnosticCommandStatus::Success,
                None
            ),
            "Codex CLIが見つかりません。\nnpm / pnpm のグローバルインストール先を確認してください。\nCodex CLIのインストール後、codexにログインしてから再診断してください。"
        );
    }

    #[test]
    fn diagnostics_reports_missing_app_server_support() {
        assert_eq!(
            diagnostics_message(
                DiagnosticCommandStatus::Success,
                DiagnosticCommandStatus::Failed,
                Some(Path::new(r"C:\Users\teacher\AppData\Roaming\npm\codex.cmd"))
            ),
            "codex は見つかりましたが app-server を確認できませんでした。Codex CLIのバージョンとログイン状態を確認してください。\n使用中: C:\\Users\\teacher\\AppData\\Roaming\\npm\\codex.cmd"
        );
    }

    #[test]
    fn diagnostics_reports_ready_when_cli_and_app_server_are_available() {
        assert_eq!(
            diagnostics_message(
                DiagnosticCommandStatus::Success,
                DiagnosticCommandStatus::Success,
                Some(Path::new(r"C:\Users\teacher\AppData\Roaming\npm\codex.cmd"))
            ),
            "Codex接続の準備ができています。\n使用中: C:\\Users\\teacher\\AppData\\Roaming\\npm\\codex.cmd"
        );
    }

    fn fake_env_value(name: &str) -> Option<OsString> {
        match name {
            "APPDATA" => Some(OsString::from(r"C:\Users\teacher\AppData\Roaming")),
            "LOCALAPPDATA" => Some(OsString::from(r"C:\Users\teacher\AppData\Local")),
            "PNPM_HOME" => Some(OsString::from(r"C:\Users\teacher\.pnpm")),
            "USERPROFILE" => Some(OsString::from(r"C:\Users\teacher")),
            _ => None,
        }
    }

    #[test]
    fn codex_candidate_paths_include_npm_global_bin() {
        let candidates = codex_fallback_candidate_paths(fake_env_value);

        assert!(candidates.contains(&PathBuf::from(
            r"C:\Users\teacher\AppData\Roaming\npm\codex.cmd"
        )));
        assert!(candidates.contains(&PathBuf::from(
            r"C:\Users\teacher\AppData\Roaming\npm\codex.exe"
        )));
    }

    #[test]
    fn codex_candidate_paths_include_pnpm_global_bin() {
        let candidates = codex_fallback_candidate_paths(fake_env_value);

        assert!(candidates.contains(&PathBuf::from(
            r"C:\Users\teacher\AppData\Local\pnpm\codex.cmd"
        )));
        assert!(candidates.contains(&PathBuf::from(
            r"C:\Users\teacher\AppData\Local\pnpm\codex.exe"
        )));
        assert!(candidates.contains(&PathBuf::from(r"C:\Users\teacher\.pnpm\codex.cmd")));
    }

    #[test]
    fn resolve_codex_command_uses_fallback_candidates_after_path_miss() {
        let expected = PathBuf::from(r"C:\Users\teacher\AppData\Roaming\npm\codex.cmd");
        let resolved = resolve_codex_command_with(
            |name| match name {
                "PATH" => Some(OsString::from(r"C:\missing-bin")),
                _ => fake_env_value(name),
            },
            |path| path == expected,
        )
        .expect("fallback codex path should be resolved");

        assert_eq!(resolved, expected);
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn codex_child_process_creation_flags_hide_windows_console() {
        assert_eq!(codex_child_process_creation_flags(), 0x08000000);
    }

    #[test]
    fn initialize_params_match_current_app_server_schema() {
        let params = build_initialize_params();

        assert_eq!(params["clientInfo"]["name"], "sebastian");
        assert_eq!(params["clientInfo"]["title"], "Sebastian");
        assert_eq!(params["capabilities"]["experimentalApi"], true);
    }

    #[test]
    fn thread_start_params_are_ephemeral_and_safe() {
        let params = build_thread_start_params("C:\\Temp\\sebastian".to_string());

        assert_eq!(params["ephemeral"], true);
        assert_eq!(params["cwd"], "C:\\Temp\\sebastian");
        assert_eq!(params["approvalPolicy"], "never");
        assert_eq!(params["sandbox"], "read-only");
        assert_eq!(params["config"]["web_search"], "disabled");
        assert_eq!(params["config"]["tools"]["view_image"], false);
    }

    #[test]
    fn turn_start_params_include_prompt_and_safe_overrides() {
        let params = build_turn_start_params("thread-1", "prompt body", "medium");

        assert_eq!(params["threadId"], "thread-1");
        assert_eq!(params["input"][0]["type"], "text");
        assert_eq!(params["input"][0]["text"], "prompt body");
        assert_eq!(
            params["input"][0]["text_elements"]
                .as_array()
                .unwrap()
                .len(),
            0
        );
        assert_eq!(params["effort"], "medium");
        assert_eq!(params["approvalPolicy"], "never");
        assert_eq!(params["sandboxPolicy"]["type"], "readOnly");
        assert_eq!(params["sandboxPolicy"]["networkAccess"], false);
        assert!(params["sandboxPolicy"].get("access").is_none());
    }

    #[test]
    fn reasoning_effort_normalization_accepts_current_ui_values() {
        assert_eq!(normalize_codex_reasoning_effort("low"), "low");
        assert_eq!(normalize_codex_reasoning_effort("medium"), "medium");
        assert_eq!(normalize_codex_reasoning_effort("high"), "high");
        assert_eq!(normalize_codex_reasoning_effort("xhigh"), "xhigh");
    }

    #[test]
    fn reasoning_effort_normalization_falls_back_to_high() {
        assert_eq!(normalize_codex_reasoning_effort("mid"), "high");
        assert_eq!(normalize_codex_reasoning_effort("unexpected"), "high");
        assert_eq!(normalize_codex_reasoning_effort(""), "high");
    }

    #[test]
    fn turn_start_params_include_allowed_reasoning_efforts() {
        for effort in ["low", "medium", "high", "xhigh"] {
            let params = build_turn_start_params("thread-1", "prompt body", effort);

            assert_eq!(params["effort"], effort);
        }
    }

    #[test]
    fn turn_start_params_fall_back_to_high_for_invalid_reasoning_effort() {
        let params = build_turn_start_params("thread-1", "prompt body", "maximum");

        assert_eq!(params["effort"], "high");
    }

    #[test]
    fn wait_for_response_collects_delta_notifications_before_matching_response() {
        let (sender, receiver) = mpsc::channel();
        sender
            .send(Ok(json!({
                "method": "item/agentMessage/delta",
                "params": {
                    "threadId": "thread-1",
                    "turnId": "turn-1",
                    "itemId": "item-1",
                    "delta": "先行delta"
                }
            })
            .to_string()))
            .unwrap();
        sender
            .send(Ok(json!({
                "jsonrpc": "2.0",
                "id": 9,
                "result": {
                    "turn": {
                        "id": "turn-1",
                        "items": [],
                        "status": "inProgress",
                        "error": null
                    }
                }
            })
            .to_string()))
            .unwrap();
        let mut collector = TurnCollector::new("thread-1".to_string());

        let result =
            wait_for_response_collecting(&receiver, 9, Duration::from_secs(1), &mut collector)
                .expect("turn/start response should be returned");

        assert_eq!(result.completed, false);
        assert_eq!(collector.answer(), "先行delta");
    }
}
