# Sebastian

Sebastian は、公立高校教員が Word で授業プリントを作るときに横へ置いて使う、授業プリント作成支援サイドカーアプリです。

Word を置き換えるプリント作成ソフトではありません。Word を母艦として使い、候補の検索、プレビュー、コピー貼り付けを支援します。

## Sebastian v0.1.0 の位置づけ

Sebastian v0.1.0 は、Wordを母艦にした授業プリント作成中に、ローカル素材を検索し、画像・文書・パーツを呼び出し、Codex AGENTに問い立てを相談し、必要なものを素早くコピーまたは開いて使える最小実用版です。

完成版ではありません。授業準備中に過去素材を素早く見つけて、Wordでの作業へ戻れることを優先しています。

UI はパーツ専用画面ではなく、ローカル画像検索、文書検索、問題カード検索、AGENT へ広げられる候補検索パネルとして整理しています。

公開リポジトリ化、Windows インストーラー配布、PDF 保存、Google Drive 保存、Word 直接操作は後続フェーズで扱います。

## GitHub公開準備

このリポジトリは公開準備中です。v0.1.0 時点では GitHub Actions による `pnpm test` / `pnpm run build`、Dependabot、Issue template、Pull request template、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` を用意しています。

ライセンスは未決定です。公開前に配布方針を決め、`LICENSE` を追加してください。ライセンス未設定のまま公開した場合、明示的な利用許諾は付与されません。

## v0.1.0でできること

- ローカル画像検索
- 画像プレビュー
- 画像コピー
- PDF/docx文書検索
- 文書の外部アプリ起動
- パーツ検索
- パーツ本文コピー
- AGENTによる問い立て相談
- Codex App Server接続
- 推論強度選択
- AGENT応答待ち表示
- mockは開発・テスト用

## 実装内容の詳細

- Sebastian という Tauri v2 アプリの最小構成
- React + TypeScript + Vite のフロントエンド
- 小さめのサイドカー風 UI
- サイドカー幅に合わせた固定サイズの Tauri ウィンドウ
- 検索欄と候補一覧を統合した候補検索パネル
- 検索対象ドロップダウンと検索入力欄を分けたコンパクトな検索行
- プレビュー / 編集エリア
- パーツの追加、編集、削除、検索
- `画像 / 文書 / パーツ` の検索対象切り替え
- ローカル画像検索 v0.1
  - 画像フォルダ登録
  - 登録フォルダ内の画像候補検索
  - 画像プレビュー
  - 選択画像を OS クリップボードへ画像データとしてコピー
  - Tauri / Rust 側で画像ファイルを直接読み込む安定寄りの画像コピー
  - 画像モードでの `Ctrl+C` / `Command+C` による選択画像コピー
  - 検索結果変更時と上下キー移動時の選択候補追従
- ローカル文書検索 v0.1
  - 文書フォルダ登録
  - 登録フォルダ内の PDF/docx 候補検索
  - ファイル名、フォルダ名、拡張子、更新日による検索
  - 選択中文書のファイル名、フォルダ、更新日、拡張子表示
  - 選択中文書を OS 既定アプリで開く操作
  - 文書フォルダの一部が不正でも一覧全体を落とさない保護
- 本文をクリップボードへコピーする操作
- 本文コピー時の使用履歴記録
- 最近使ったパーツの優先表示
- 選択中パーツのお気に入り切り替え
- `Part` 型
  - `id`
  - `title`
  - `category`
  - `tags`
  - `body`
  - `createdAt`
  - `updatedAt`
  - `lastUsedAt`
  - `useCount`
  - `isFavorite`
- `PartsRepository` によるデータアクセス層
- v0.1 用の `localStorage` 永続化
- `localStorage` の JSON が壊れていてもアプリ全体を落とさない保護
- `DocumentRepository` による文書フォルダのデータアクセス層
- `partSearch` と `partsRepository` の基礎ロジックに対する Vitest テスト
- 使用履歴、お気に入り、`localStorage` 破損対策の回帰検出
- AGENT と将来の Codex App Server 連携に備えた `AiAdapter`
- 将来用の mock AI 実装
- v0.1.0 の `ローカル検索 / AGENT` 2モード構成
  - 上部タブでローカル検索と `AGENT` を切り替え
  - `Ctrl+Tab` によるモード往復
  - AGENTモード切替時の入力欄フォーカス
  - `Ctrl+Enter` によるAGENT入力送信
  - AGENT送信中の `考え中…` 表示、回答欄プレースホルダー、送信ボタン / `Ctrl+Enter` の二重送信防止
  - AGENT回答欄での選択コピー
  - 編集可能なAGENT回答欄、送信状態、エラー表示
  - AGENTチャットの作成、切り替え、インライン命名
  - 右クリックメニューによるチャット名変更とチャット削除
  - 入力文から問い立て、問いの変換、調査相談の意図を簡易推定
  - 固定指示、Butler / Agent profile、ユーザー入力を合成する prompt composer
  - 通常時は Codex App Server 接続を使うAGENT応答
  - 開発・テスト用の mock AGENT応答
  - AGENT 画面上部での現在接続先表示
    - `AGENT / codex`
  - `VITE_ENABLE_MOCK_AGENT=true` のときだけ表示される小さな `mock / codex` 接続先切り替え
  - 開発時の `sebastian.agent.adapterKind` による接続先設定の `localStorage` 保存
  - 開発時の `VITE_AGENT_ADAPTER` を localStorage 未設定時の初期値として使う接続先選択
  - AGENT送信時の推論強度 `low / mid / high / xhigh` 選択
    - `mid` は内部的に Codex App Server の `medium` として扱う
    - 初期値は `high`
  - 診断ボタンによる Codex CLI / App Server 準備状況の確認
  - Tauri / Rust 側での `codex app-server` 起動、JSON-RPC送受信、回答deltaの集約
  - Codex CLI未導入、未ログイン、起動失敗時の短いエラー表示
  - Codex接続失敗時に mock へ自動fallbackしない挙動
- 将来の OS 依存処理に備えた adapter 型
  - `ClipboardAdapter`
  - `ScreenshotAdapter`
  - `WordAdapter`
  - `PdfExportAdapter`
  - `DriveUploadAdapter`

## 未実装の範囲

- SQLite 永続化
- PDFの本格プレビュー
- docxの完全プレビュー
- 文書本文の高精度検索
- スクリーンショット校正
- Google Driveアップロード
- PDF保存
- Web検索
- 論文検索
- Codex thread永続化
- Codex App Server のストリーミング表示
- Windowsインストーラー
- Word ファイルの直接操作
- 外部アプリへ画像ファイルとして渡すネイティブドラッグ&ドロップ
- サムネイルキャッシュ
- 自然文検索 / AI タグ付け / OCR / EXIF 読み取り
- 問題検索
- 問題バンク
- 本格的な AI 生成機能

## AGENT モード

AGENT は完成プリントを自動生成する機能ではありません。教員が Word でプリントを作る横で、問い立て、問いの変換、調査相談を短く行い、回答欄で整えてからコピーして Word へ貼るためのモードです。

AGENTチャットはドロップダウンで切り替えます。先頭の `新チャットを作成` を選ぶと、その場でチャット名を編集できます。チャット選択を右クリックすると、名前の変更と削除を行えます。

AGENT モードは、通常時は Codex App Server 接続で動作します。AGENT 画面上部には現在の接続先として `AGENT / codex` が表示され、同じ行の診断ボタンから Codex CLI / App Server の準備状況を確認できます。Codex 接続に失敗しても mock へ自動fallbackせず、AGENT 欄に短いエラーを表示します。

mock adapter は開発・テスト用に残しています。`VITE_ENABLE_MOCK_AGENT=true` のときだけ、AGENT 画面に小さな接続先 select が表示され、`mock / codex` を切り替えられます。この開発モードのときだけ、接続先設定は `localStorage` の `sebastian.agent.adapterKind` に保存されます。不正な値が入っている場合は `mock` に戻します。開発モードでの初期値は `localStorage` の保存値、`VITE_AGENT_ADAPTER`、`mock` の順に決まります。通常時は `localStorage` に `mock` が残っていても codex 固定です。

AGENT送信時は、送信ボタン右側の select で推論強度 `low / mid / high / xhigh` を選べます。初期値は `high` です。UI上の `mid` は、内部的に Codex App Server の `medium` として扱います。選択値は `localStorage` の `sebastian.agent.reasoningEffort` に保存され、不正な値は `high` に戻します。

AGENT送信中は送信ボタンが `考え中…` 表示になり、回答欄には `Codexが応答を生成しています…` のプレースホルダーを出します。この間は送信ボタンと `Ctrl+Enter` の再送信を無効化し、応答完了時またはエラー時に通常状態へ戻ります。

実 Codex 接続を使う場合は、Codex CLI をインストールし、外部CLIでログインしてから Sebastian を起動します。アプリ内ログイン画面は未実装です。

開発時にmock選択を表示する Windows PowerShell 例:

```powershell
$env:VITE_ENABLE_MOCK_AGENT="true"
$env:VITE_AGENT_ADAPTER="mock"
pnpm tauri dev
```

診断ボタンは `codex --version` と `codex app-server --help` 相当を確認し、Codex CLI / App Server の準備状況を短い日本語メッセージで表示します。Codex CLI が未導入、未ログイン、または App Server 起動に失敗した場合でも、アプリ全体は落とさず AGENT 欄に短いエラーを表示します。

現時点では、Codex App Server との接続は1送信ごとに一時 thread を作る簡易実装です。ストリーミング表示、Codex thread 永続化、Web検索、論文検索は未実装です。

キーボード操作:

- `Ctrl+Tab`: `ローカル検索 / AGENT` を切り替え
- `Ctrl+Enter`: AGENT入力を送信
- `Ctrl+C`: AGENT回答欄で選択した文章をコピー

## ディレクトリ構成

```text
src/
  adapters/
  components/
  features/
    agent/
    ai/
    documents/
    images/
    parts/
    search/
  lib/
  test/
  types/
src-tauri/
README.md
```

## 開発環境での起動方法

依存関係をインストールします。

```bash
pnpm install
```

Web フロントエンドだけを起動します。

```bash
pnpm run dev
```

Tauri アプリとして起動します。

```bash
pnpm tauri dev
```

通常時のAGENT接続は codex 固定です。mock adapter を開発・テストで選びたい場合は、Codex CLI のインストールとログインの有無に関わらず以下を使います。

```powershell
$env:VITE_ENABLE_MOCK_AGENT="true"
$env:VITE_AGENT_ADAPTER="mock"
pnpm tauri dev
```

テストを実行します。

```bash
pnpm test
```

フロントエンドをビルドします。

```bash
pnpm run build
```

## 今後の予定

- SQLite への永続化移行
- ローカル画像検索の拡張
- スクショ校正
- 問題カード / 問題バンク
- AGENTの共通指示文設定
- AGENTチャットごとの追加指示文設定
- AGENTのCodex thread永続化
- AGENT回答のストリーミング表示
- テスト全体バランスチェック
- PDF 保存
- Google Drive アップロード
- Windows 向けインストーラー配布
- 将来的な macOS 対応
