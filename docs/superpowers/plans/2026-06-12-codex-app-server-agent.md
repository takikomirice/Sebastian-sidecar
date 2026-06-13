# Codex App Server AGENT Adapter Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a working Codex App Server stdio adapter for Sebastian AGENT mode while preserving the default mock adapter.

**Architecture:** Keep the frontend `AiAdapter` boundary intact. Add a small adapter selector and a Tauri-backed Codex adapter in TypeScript, then add a Rust Tauri command that starts Codex App Server, sends the minimal JSON-RPC flow, collects assistant deltas, and returns one final string. Rust JSON-RPC helpers remain pure and unit-tested; process startup is isolated behind one command.

**Tech Stack:** React, TypeScript, Vitest, Tauri v2, Rust std process/io/thread/channel, serde_json.

---

## File Structure

- Create `src/features/ai/aiAdapterFactory.ts`
  - Chooses mock or Codex adapter from `VITE_AGENT_ADAPTER`.
- Modify `src/features/ai/codexAppServerAdapter.ts`
  - Calls Tauri `codex_agent_turn`.
  - Converts command failures to short UI-facing errors.
- Create `src/features/ai/codexAppServerAdapter.test.ts`
  - Tests Tauri invoke usage and safe error behavior.
- Create `src/features/ai/aiAdapterFactory.test.ts`
  - Tests mock default and Codex opt-in selection.
- Modify `src/App.tsx`
  - Uses adapter factory instead of hard-coded mock.
- Create `src-tauri/src/codex_app_server.rs`
  - Owns JSON-RPC message builders, notification handling, process runner, timeout, and error mapping.
- Modify `src-tauri/src/lib.rs`
  - Registers `codex_agent_turn`.
- Modify `README.md`
  - Documents `VITE_AGENT_ADAPTER=codex`, prerequisites, limitations, and fallback.

---

### Task 1: Frontend Codex Adapter

**Files:**
- Modify: `src/features/ai/codexAppServerAdapter.ts`
- Create: `src/features/ai/codexAppServerAdapter.test.ts`

- [ ] **Step 1: Write failing tests for Tauri invocation and UI-safe errors**

```ts
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCodexAppServerAdapter } from "./codexAppServerAdapter";

const tauriCoreMock = vi.hoisted(() => ({
  invoke: vi.fn()
}));

vi.mock("@tauri-apps/api/core", () => tauriCoreMock);

describe("createCodexAppServerAdapter", () => {
  beforeEach(() => {
    tauriCoreMock.invoke.mockReset();
  });

  it("sends the composed AGENT prompt to the codex_agent_turn command", async () => {
    tauriCoreMock.invoke.mockResolvedValue("問い候補:\n- 光合成はなぜ起こるか。");
    const adapter = createCodexAppServerAdapter();

    await expect(
      adapter.createAgentResponse({
        mode: "question",
        prompt: "composeAgentPrompt output",
        userInput: "光合成の問いを作って"
      })
    ).resolves.toContain("光合成");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_turn", {
      prompt: "composeAgentPrompt output"
    });
  });

  it("builds a check-question prompt from memo text", async () => {
    tauriCoreMock.invoke.mockResolvedValue("確認問題: 光合成を説明しなさい。");
    const adapter = createCodexAppServerAdapter();

    await adapter.createCheckQuestion("光合成");

    expect(tauriCoreMock.invoke).toHaveBeenCalledWith("codex_agent_turn", {
      prompt: expect.stringContaining("光合成")
    });
  });

  it("throws a short user-facing message when the command fails", async () => {
    tauriCoreMock.invoke.mockRejectedValue(new Error("raw stderr details"));
    const adapter = createCodexAppServerAdapter();

    await expect(
      adapter.createAgentResponse({
        mode: "research",
        prompt: "prompt",
        userInput: "調査相談"
      })
    ).rejects.toThrow("Codex App Serverに接続できませんでした。");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/features/ai/codexAppServerAdapter.test.ts`

Expected: FAIL because `createCodexAppServerAdapter` still throws "not implemented yet" and does not call `invoke`.

- [ ] **Step 3: Implement the minimal adapter**

```ts
import { invoke } from "@tauri-apps/api/core";
import type { AiAdapter } from "./aiAdapter";

const CODEX_AGENT_ERROR =
  "Codex App Serverに接続できませんでした。\ncodex CLIがインストール済みか、ログイン済みかを確認してください。";

const createCheckQuestionPrompt = (memo: string): string => {
  const topic = memo.trim() || "今日の授業内容";

  return [
    "あなたは高校理科教員の授業準備を補助するAGENTです。",
    "ファイル編集やシェルコマンド実行は行わず、質問への回答だけを行ってください。",
    "出力は短くコピーしやすい形にしてください。",
    "",
    `次の内容について、授業プリントに貼りやすい確認問題を1つ作ってください: ${topic}`
  ].join("\n");
};

const requestCodexAgentTurn = async (prompt: string): Promise<string> => {
  try {
    return await invoke<string>("codex_agent_turn", { prompt });
  } catch (error) {
    console.error("Failed to request Codex App Server.", error);
    throw new Error(CODEX_AGENT_ERROR);
  }
};

export const createCodexAppServerAdapter = (): AiAdapter => ({
  async createCheckQuestion(memo) {
    return requestCodexAgentTurn(createCheckQuestionPrompt(memo));
  },
  async createAgentResponse({ prompt }) {
    return requestCodexAgentTurn(prompt);
  }
});
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm vitest run src/features/ai/codexAppServerAdapter.test.ts`

Expected: PASS.

---

### Task 2: Frontend Adapter Selection

**Files:**
- Create: `src/features/ai/aiAdapterFactory.ts`
- Create: `src/features/ai/aiAdapterFactory.test.ts`
- Modify: `src/App.tsx`

- [ ] **Step 1: Write failing tests for adapter selection**

```ts
import { describe, expect, it, vi } from "vitest";
import { createAiAdapter } from "./aiAdapterFactory";

vi.mock("./codexAppServerAdapter", () => ({
  createCodexAppServerAdapter: () => ({
    createCheckQuestion: vi.fn().mockResolvedValue("codex check"),
    createAgentResponse: vi.fn().mockResolvedValue("codex response")
  })
}));

describe("createAiAdapter", () => {
  it("uses the mock adapter by default", async () => {
    const adapter = createAiAdapter({});

    await expect(
      adapter.createAgentResponse({
        mode: "question",
        prompt: "prompt",
        userInput: "光合成"
      })
    ).resolves.toContain("問い候補:");
  });

  it("uses the Codex adapter when VITE_AGENT_ADAPTER is codex", async () => {
    const adapter = createAiAdapter({ VITE_AGENT_ADAPTER: "codex" });

    await expect(
      adapter.createAgentResponse({
        mode: "question",
        prompt: "prompt",
        userInput: "光合成"
      })
    ).resolves.toBe("codex response");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm vitest run src/features/ai/aiAdapterFactory.test.ts`

Expected: FAIL because `aiAdapterFactory.ts` does not exist.

- [ ] **Step 3: Implement the adapter factory**

```ts
import type { AiAdapter } from "./aiAdapter";
import { createMockAiAdapter } from "./aiAdapter";
import { createCodexAppServerAdapter } from "./codexAppServerAdapter";

export type AgentAdapterEnv = {
  VITE_AGENT_ADAPTER?: string;
};

export const createAiAdapter = (env: AgentAdapterEnv): AiAdapter =>
  env.VITE_AGENT_ADAPTER === "codex" ? createCodexAppServerAdapter() : createMockAiAdapter();
```

- [ ] **Step 4: Wire `App.tsx` to the factory**

Replace the current mock import and adapter construction:

```ts
import { createAiAdapter } from "./features/ai/aiAdapterFactory";

const aiAdapter = createAiAdapter(import.meta.env);
```

- [ ] **Step 5: Run selection tests**

Run: `pnpm vitest run src/features/ai/aiAdapterFactory.test.ts src/features/ai/codexAppServerAdapter.test.ts`

Expected: PASS.

---

### Task 3: Rust JSON-RPC Helpers

**Files:**
- Create: `src-tauri/src/codex_app_server.rs`

- [ ] **Step 1: Write failing Rust unit tests for pure protocol behavior**

Add tests in `src-tauri/src/codex_app_server.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn request_builder_adds_jsonrpc_method_id_and_params() {
        let request = build_request(7, "initialize", json!({"clientInfo": {"name": "Sebastian"}}));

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

        assert_eq!(collector.handle_notification(&message).unwrap(), TurnSignal::Continue);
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

        assert_eq!(collector.handle_notification(&message).unwrap(), TurnSignal::Completed);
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

        let error = collector.handle_notification(&message).expect_err("failed turn should error");
        assert!(error.user_message().contains("Codex App Serverに接続できませんでした"));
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
        assert!(error.user_message().contains("Codex App Serverに接続できませんでした"));
    }
}
```

- [ ] **Step 2: Run Rust test to verify it fails**

Run: `cd src-tauri; cargo test codex_app_server`

Expected: FAIL because module/helper types do not exist or are incomplete.

- [ ] **Step 3: Implement protocol helpers**

Implement:

```rust
use serde_json::{json, Value};
use std::fmt;

const USER_CODEX_ERROR: &str = "Codex App Serverに接続できませんでした。\ncodex CLIがインストール済みか、ログイン済みかを確認してください。";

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
        return Err(CodexAgentError::new(format!("JSON-RPC error response: {error}")));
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
                    Err(CodexAgentError::new(format!("agent delta notification missing delta: {message}")))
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
                    Err(CodexAgentError::new(format!("turn completed with non-completed status: {message}")))
                }
            }
            "error" => Err(CodexAgentError::new(format!("server error notification: {message}"))),
            _ => Ok(TurnSignal::Continue),
        }
    }
}
```

- [ ] **Step 4: Run Rust helper tests**

Run: `cd src-tauri; cargo test codex_app_server`

Expected: PASS.

---

### Task 4: Rust Tauri Command and Process Runner

**Files:**
- Modify: `src-tauri/src/codex_app_server.rs`
- Modify: `src-tauri/src/lib.rs`

- [ ] **Step 1: Add failing Rust tests for request payloads used by the runner**

Add tests:

```rust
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
    let params = build_turn_start_params("thread-1", "prompt body");

    assert_eq!(params["threadId"], "thread-1");
    assert_eq!(params["input"][0]["type"], "text");
    assert_eq!(params["input"][0]["text"], "prompt body");
    assert_eq!(params["input"][0]["text_elements"].as_array().unwrap().len(), 0);
    assert_eq!(params["approvalPolicy"], "never");
    assert_eq!(params["sandboxPolicy"]["type"], "readOnly");
    assert_eq!(params["sandboxPolicy"]["networkAccess"], false);
}
```

- [ ] **Step 2: Run Rust test to verify it fails**

Run: `cd src-tauri; cargo test codex_app_server`

Expected: FAIL because payload builder functions do not exist.

- [ ] **Step 3: Implement payload builders and runner**

Implement public command entry:

```rust
use serde_json::{json, Value};
use std::{
    fs,
    io::{BufRead, BufReader, Write},
    process::{Child, Command, Stdio},
    sync::mpsc,
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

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
        "baseInstructions": "あなたは高校理科教員の授業準備を補助するAGENTです。ファイル編集やシェルコマンド実行は行わず、質問への回答だけを行ってください。出力は短くコピーしやすい形にしてください。",
        "ephemeral": true,
        "experimentalRawEvents": false,
        "persistExtendedHistory": false
    })
}

pub fn build_turn_start_params(thread_id: &str, prompt: &str) -> Value {
    json!({
        "threadId": thread_id,
        "input": [
            {
                "type": "text",
                "text": prompt,
                "text_elements": []
            }
        ],
        "approvalPolicy": "never",
        "sandboxPolicy": {
            "type": "readOnly",
            "access": {
                "type": "restricted",
                "includePlatformDefaults": true,
                "readableRoots": []
            },
            "networkAccess": false
        }
    })
}
```

Implement runner behavior:

```rust
pub fn run_codex_agent_turn(prompt: String, timeout: Duration) -> Result<String, CodexAgentError> {
    let cwd = create_safe_work_dir()?;
    let mut child = spawn_codex_app_server()?;
    let mut stdin = child.stdin.take().ok_or_else(|| CodexAgentError::new("missing child stdin"))?;
    let stdout = child.stdout.take().ok_or_else(|| CodexAgentError::new("missing child stdout"))?;
    let stderr = child.stderr.take().ok_or_else(|| CodexAgentError::new("missing child stderr"))?;

    let stderr_handle = thread::spawn(move || {
        let mut reader = BufReader::new(stderr);
        let mut output = String::new();
        let _ = reader.read_to_string(&mut output);
        output
    });

    let (line_sender, line_receiver) = mpsc::channel::<Result<String, CodexAgentError>>();
    thread::spawn(move || {
        let reader = BufReader::new(stdout);
        for line_result in reader.lines() {
            let _ = line_sender.send(line_result.map_err(|error| CodexAgentError::new(format!("stdout read failed: {error}"))));
        }
    });

    let mut next_id = 1;
    send_json_line(&mut stdin, &build_request(next_id, "initialize", build_initialize_params()))?;
    wait_for_response(&line_receiver, next_id, timeout)?;
    next_id += 1;

    send_json_line(&mut stdin, &build_notification("initialized"))?;

    send_json_line(&mut stdin, &build_request(next_id, "thread/start", build_thread_start_params(cwd)))?;
    let thread_start = wait_for_response(&line_receiver, next_id, timeout)?;
    let thread_id = thread_start
        .get("thread")
        .and_then(|thread| thread.get("id"))
        .and_then(Value::as_str)
        .ok_or_else(|| CodexAgentError::new(format!("thread/start response missing thread id: {thread_start}")))?
        .to_string();
    next_id += 1;

    send_json_line(&mut stdin, &build_request(next_id, "turn/start", build_turn_start_params(&thread_id, &prompt)))?;
    wait_for_response(&line_receiver, next_id, timeout)?;

    let mut collector = TurnCollector::new(thread_id);
    loop {
        let line = line_receiver
            .recv_timeout(timeout)
            .map_err(|error| CodexAgentError::new(format!("timeout waiting for turn completion: {error}")))??;
        let message: Value = serde_json::from_str(&line)
            .map_err(|error| CodexAgentError::new(format!("invalid JSON-RPC message: {error}; line={line}")))?;

        if message.get("method").is_some()
            && message.get("id").is_none()
            && collector.handle_notification(&message)? == TurnSignal::Completed
        {
            break;
        }
    }

    let _ = child.kill();
    let _ = child.wait();
    let stderr_output = stderr_handle.join().unwrap_or_default();
    if collector.answer().trim().is_empty() {
        return Err(CodexAgentError::new(format!("empty assistant answer; stderr={stderr_output}")));
    }

    Ok(collector.answer().to_string())
}
```

Keep helper functions small: `spawn_codex_app_server`, `send_json_line`, `wait_for_response`, `create_safe_work_dir`.

- [ ] **Step 4: Register the Tauri command**

In `src-tauri/src/lib.rs`:

```rust
mod codex_app_server;

#[tauri::command]
async fn codex_agent_turn(prompt: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        codex_app_server::run_codex_agent_turn(prompt, std::time::Duration::from_secs(60))
            .map_err(|error| {
                eprintln!("Codex App Server AGENT failed: {error}");
                error.user_message().to_string()
            })
    })
    .await
    .map_err(|error| format!("Codex App Server処理が中断されました: {error}"))?
}
```

Add `codex_agent_turn` to `tauri::generate_handler!`.

- [ ] **Step 5: Run Rust tests**

Run: `cd src-tauri; cargo test codex_app_server`

Expected: PASS.

---

### Task 5: README Documentation

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update README**

Edit the AGENT section to say:

```md
AGENT モードは、デフォルトでは mock AI で動作します。実 Codex 接続を使う場合は、Codex CLI をインストールしてログインしたうえで、開発起動時に `VITE_AGENT_ADAPTER=codex` を指定します。
```

Add Windows PowerShell example:

```powershell
$env:VITE_AGENT_ADAPTER="codex"
pnpm tauri dev
```

Add current limitations:

```md
現時点では、Codex App Server との接続は1送信ごとに一時 thread を作る簡易実装です。ストリーミング表示、Codex thread 永続化、Web検索、論文検索は未実装です。失敗する場合は環境変数を外すと mock に戻せます。
```

- [ ] **Step 2: Verify README mentions required flags and limitations**

Run: `rg "VITE_AGENT_ADAPTER|Codex CLI|ストリーミング|Web検索|論文検索" README.md`

Expected: all terms are present.

---

### Task 6: Full Verification

**Files:**
- No new files.

- [ ] **Step 1: Run frontend tests**

Run: `pnpm test`

Expected: PASS.

- [ ] **Step 2: Run frontend build**

Run: `pnpm run build`

Expected: PASS.

- [ ] **Step 3: Run Rust tests**

Run: `cd src-tauri; cargo test`

Expected: PASS.

- [ ] **Step 4: Optional manual Codex smoke test**

If local authentication and app startup permit:

```powershell
$env:VITE_AGENT_ADAPTER="codex"
pnpm tauri dev
```

Expected: AGENT prompt returns a Codex answer. If this is not run, report it explicitly.

- [ ] **Step 5: Commit implementation**

Run:

```bash
git add src README.md src-tauri docs/superpowers/plans/2026-06-12-codex-app-server-agent.md
git commit -m "feat: connect AGENT mode to Codex App Server"
```
