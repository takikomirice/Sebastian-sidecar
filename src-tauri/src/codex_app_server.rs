use serde_json::{json, Value};
use std::{
    fmt, fs,
    io::{BufRead, BufReader, ErrorKind, Write},
    process::{Child, Command, Stdio},
    sync::mpsc::{self, Receiver},
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const USER_CODEX_ERROR: &str =
    "Codex App Serverに接続できませんでした。\ncodex CLIがインストール済みか、ログイン済みかを確認してください。";
const CODEX_CLI_NOT_FOUND_MESSAGE: &str =
    "Codex CLIが見つかりません。CLIをインストールし、ログイン後に再診断してください。";
const CODEX_APP_SERVER_UNAVAILABLE_MESSAGE: &str =
    "codex は見つかりましたが app-server を確認できませんでした。Codex CLIのバージョンを確認してください。";
const CODEX_READY_MESSAGE: &str = "Codex接続の準備ができています。";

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
    let version_status = run_codex_diagnostic_command(&["--version"]);

    if version_status != DiagnosticCommandStatus::Success {
        return diagnostics_message(version_status, DiagnosticCommandStatus::Failed).to_string();
    }

    let app_server_status = run_codex_diagnostic_command(&["app-server", "--help"]);
    diagnostics_message(version_status, app_server_status).to_string()
}

fn diagnostics_message(
    version_status: DiagnosticCommandStatus,
    app_server_status: DiagnosticCommandStatus,
) -> &'static str {
    if version_status != DiagnosticCommandStatus::Success {
        return CODEX_CLI_NOT_FOUND_MESSAGE;
    }

    if app_server_status != DiagnosticCommandStatus::Success {
        return CODEX_APP_SERVER_UNAVAILABLE_MESSAGE;
    }

    CODEX_READY_MESSAGE
}

fn run_codex_diagnostic_command(args: &[&str]) -> DiagnosticCommandStatus {
    match Command::new("codex")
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
            eprintln!("Codex diagnostic command failed: {error}");
            DiagnosticCommandStatus::Failed
        }
    }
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
    Command::new("codex")
        .args(["app-server", "--listen", "stdio://"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| CodexAgentError::new(format!("failed to start codex app-server: {error}")))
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
            diagnostics_message(DiagnosticCommandStatus::NotFound, DiagnosticCommandStatus::Success),
            "Codex CLIが見つかりません。CLIをインストールし、ログイン後に再診断してください。"
        );
    }

    #[test]
    fn diagnostics_reports_missing_app_server_support() {
        assert_eq!(
            diagnostics_message(DiagnosticCommandStatus::Success, DiagnosticCommandStatus::Failed),
            "codex は見つかりましたが app-server を確認できませんでした。Codex CLIのバージョンを確認してください。"
        );
    }

    #[test]
    fn diagnostics_reports_ready_when_cli_and_app_server_are_available() {
        assert_eq!(
            diagnostics_message(DiagnosticCommandStatus::Success, DiagnosticCommandStatus::Success),
            "Codex接続の準備ができています。"
        );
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
