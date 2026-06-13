# Codex App Server AGENT Adapter Design

Date: 2026-06-12

## Goal

Sebastian の AGENT モードから、mock AI ではなくローカルの Codex App Server の stdio transport に一往復で問い合わせ、Codex の回答を既存の AGENT 回答欄へ表示できるようにする。

この実装は、授業プリント作成中の問い立て・変換・調査相談を支援する最小接続に絞る。Codex にリポジトリ編集やシェル実行をさせることは目的にしない。

## Current Context

既存実装では、以下の境界がすでにある。

- `src/features/ai/aiAdapter.ts`
  - `AiAdapter`
  - `createMockAiAdapter`
- `src/features/ai/codexAppServerAdapter.ts`
  - `createCodexAppServerAdapter` スタブ
- `src/features/agent/agentPrompt.ts`
  - `composeAgentPrompt`
  - `SEBASTIAN_AGENT_INSTRUCTIONS`
- `src/App.tsx`
  - 現状は `createMockAiAdapter()` 固定
- `src-tauri/src/lib.rs`
  - 画像フォルダ、画像コピー用の Tauri command のみ

手元の `codex` は `codex-cli 0.118.0`。`codex app-server generate-ts --experimental` で確認した最小会話フローは、`initialize`、`initialized`、`thread/start`、`turn/start`、`item/agentMessage/delta`、`turn/completed` を使う。

この Codex CLI では `codex app-server --stdio` という option は表示されず、stdio は `codex app-server` のデフォルト transport、または `--listen stdio://` で指定する形だった。実装は現在の CLI に合わせて、未対応の `--stdio` option には依存しない。

## Selected Approach

案Bとして、環境変数で adapter を切り替える。

```ts
const aiAdapter =
  import.meta.env.VITE_AGENT_ADAPTER === "codex"
    ? createCodexAppServerAdapter()
    : createMockAiAdapter();
```

デフォルトは mock のままにする。これにより、Codex CLI 未インストール環境や未ログイン環境でも従来の開発・テストが壊れない。実接続を試すときだけ `VITE_AGENT_ADAPTER=codex` を指定する。

Rust 側は最初の実装として 1 command 方式にする。

```rust
#[tauri::command]
async fn codex_agent_turn(prompt: String) -> Result<String, String>
```

この command の内部で、Codex App Server の起動、初期化、thread 作成、turn 実行、回答取得、プロセス終了までを扱う。将来の thread 再利用やストリーミング表示に備え、JSON-RPC transport、会話フロー、通知集約、エラー変換は関数に分ける。

## Protocol Flow

stdio は newline-delimited JSON として扱う。

1. `codex app-server` を stdio transport で起動する。
2. `initialize` request を送る。
3. `initialized` notification を送る。
4. `thread/start` request を送る。
5. `turn/start` request を送る。
6. stdout を行単位で読み続ける。
7. `id` がある JSON-RPC message は request response として扱う。
8. `method` があり `id` がない message は notification として扱う。
9. `item/agentMessage/delta` の `params.delta` を蓄積する。
10. `turn/completed` を受け取ったら、turn status を確認して最終回答を返す。
11. stderr、プロセス終了、JSON parse 失敗、timeout はエラーとして扱う。

`turn/start` の input は、確認済みスキーマに合わせて以下の形を使う。

```json
{
  "threadId": "...",
  "input": [
    {
      "type": "text",
      "text": "...",
      "text_elements": []
    }
  ]
}
```

## Safety Settings

可能な範囲で、Codex App Server 側にも安全寄りの設定を渡す。

- `thread/start.ephemeral: true`
- `thread/start.cwd`: リポジトリ直下ではなく、一時作業ディレクトリ
- `thread/start.approvalPolicy: "never"`
- `thread/start.sandbox: "read-only"`
- `thread/start.config.web_search: "disabled"`
- `thread/start.config.tools.view_image: false`
- `turn/start.approvalPolicy: "never"`
- `turn/start.sandboxPolicy`: read-only、network disabled

`thread/start.baseInstructions` または `developerInstructions` には、Sebastian の用途に加えて「ファイル編集・シェルコマンド実行は行わず、質問への回答だけを行う」という安全指示を含める。

スキーマ上確認できない設定は入れない。将来の Codex App Server スキーマでより適切な安全設定が見つかった場合は、設定名を確認してから追加する。

## Frontend Design

`src/features/ai/codexAppServerAdapter.ts` を本実装する。

- `createAgentResponse(input)` は `input.prompt` を Tauri command へ渡す。
- `createCheckQuestion(memo)` は既存の adapter 型を壊さないため、Sebastian 固定指示に沿った短い prompt を組み立てて同じ command を呼ぶ。
- Tauri command 失敗時は、UI向けに短い日本語エラーを投げる。
- 詳細は `console.error` で開発者向けに残す。

`src/App.tsx` は adapter 選択だけを変更し、AGENT UI の状態管理、送信処理、回答欄、チャット管理は既存実装を維持する。

## Rust Design

`src-tauri/src/lib.rs` に Codex App Server 用の内部型と関数を追加する。

主な責務:

- child process 起動
- stdin への JSONL request 書き込み
- stdout の line reader
- stderr のエラー収集
- request id 採番
- response と notification の仕分け
- assistant delta の蓄積
- turn 完了検出
- 60秒 timeout
- ユーザー向けエラーへの変換

大きくなりすぎる場合は、同じ crate 内で `codex_app_server` module へ分割する。ただし今回の変更では過剰な抽象化を避け、最小実装を優先する。

## Error Handling

UIには短く分かりやすい文言を返す。

代表例:

```text
Codex App Serverに接続できませんでした。
codex CLIがインストール済みか、ログイン済みかを確認してください。
```

Rust 側では、以下を区別してログまたは詳細メッセージに残す。

- `codex` コマンドが見つからない
- App Server 起動失敗
- `initialize` 失敗
- `thread/start` 失敗
- `turn/start` 失敗
- `turn/completed` の failed status
- unauthorized を含む未ログイン疑い
- timeout
- 予期しない JSON-RPC message
- stderr 出力を伴う異常終了

## Tests

TDD で進める。実際に `codex app-server` を起動する統合テストは環境差が大きいため必須にしない。

追加するテスト:

- TypeScript
  - `VITE_AGENT_ADAPTER=codex` のとき Codex adapter を選ぶ
  - デフォルトでは mock adapter を選ぶ
  - Codex adapter が Tauri command に `prompt` を渡す
  - command 失敗時に短いエラーを投げる
- Rust
  - JSON-RPC request の生成
  - `item/agentMessage/delta` の蓄積
  - `turn/completed` の検出
  - failed turn のエラー変換
  - JSON-RPC error response の安全な扱い

既存のローカル検索、画像コピー、パーツコピー、AGENT mock 動作のテストは維持する。

## README Updates

README には以下を追記または更新する。

- AGENT モードが Codex App Server 接続に対応したこと
- デフォルトは mock で、`VITE_AGENT_ADAPTER=codex` により切り替えること
- Codex 接続には Codex CLI のインストールとログインが必要なこと
- Web検索、論文検索、ストリーミング表示、Codex thread 永続化は未実装であること
- 失敗時は mock に戻せること

## Non-Goals

今回は以下を実装しない。

- Web検索
- 論文検索
- Google Drive 連携
- PDF保存
- Word直接操作
- スクショ校正
- AGENTS.md の本格運用
- `butler-profile.local.md` の本格読み込み
- Codex によるリポジトリ編集
- App Server の全API対応
- 複雑なストリーミングUI
- 複数 AGENT チャットと Codex thread の完全同期

## Completion Criteria

- `createCodexAppServerAdapter` が未実装 throw ではなくなる。
- `VITE_AGENT_ADAPTER=codex` で Codex 接続に切り替えられる。
- AGENT 入力から Codex App Server に問い合わせできる。
- Codex の回答が AGENT 回答欄に表示される。
- Codex 未導入、未ログイン、起動失敗時にアプリ全体が落ちず、AGENT 欄にエラーが出る。
- mock adapter でも従来通り動く。
- `pnpm test` が通る。
- `pnpm run build` が通る。
- 可能なら `pnpm tauri dev` で手動動作確認する。
- README が更新されている。
