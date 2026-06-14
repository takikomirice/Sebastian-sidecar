# Sebastian

Sebastian は、公立高校教員が Word などで授業プリントを作るときに横へ置いて使う、授業プリント作成支援サイドカーアプリです。

Sebastian は Word などの主役ファイルを置き換えるプリント作成ソフトではありません。主役は Sebastian 外で作成中のファイルです。Sebastian は素材検索、コピー、短い相談を支援するサイドカーとして使います。

## Sebastian v0.1.2 の位置づけ

Sebastian v0.1.2 は、大量の教科書会社素材や授業用ファイルを、SQLite索引と教材セットで絞って扱えるようにする中核リリースです。通常ロード / 通常検索では登録フォルダを毎回スキャンせず、SQLite の `assets` テーブルに保存した索引を読みます。

Wordなどを母艦にした作業中に、今扱っている教材セットを選び、画像、PDF/docx、問題パーツの候補を自然に絞り、AGENTへ教材セット別の前提を渡して相談できることを優先しています。

教材セットは「科目」だけではなく、生物基礎、定期考査、実験プリント、共通テスト対策のような用途別のまとまりとして使えます。科目プリセット的に使うことも、単元別・用途別の作業セットとして使うこともできます。

ファイル本体はDBへ保存しません。画像、PDF、docx は元フォルダに置いたまま、Sebastian はファイルパス、ファイル名、親フォルダ、拡張子、更新日、サイズ、`indexedAt` などの索引と教材セットの紐づけを SQLite に保存します。

フォルダスキャンは、フォルダ追加時と明示的に再読込ボタンを押したときだけ行います。「すべて」選択中の再読込は登録済みの全画像 / 文書フォルダを対象にし、教材セット選択中の再読込は、その教材セットに紐づいた画像 / 文書フォルダだけを対象にします。

## GitHub公開準備

このリポジトリは公開利用に向けた基本ファイルを用意しています。GitHub Actions による `pnpm test` / `pnpm run build`、Dependabot、Issue template、Pull request template、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` を用意しています。

ライセンスは未決定です。公開前に配布方針を決め、`LICENSE` を追加してください。ライセンス未設定のまま公開した場合、明示的な利用許諾は付与されません。

## すでにできること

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
- Windowsインストーラー化
- release時のコンソール非表示
- SQLite索引DBの作成と初回localStorage移行
- SQLite assetsによる画像 / 文書候補の索引読み出し
- 教材セットの作成、選択、名前変更、削除
- 教材セットを科目プリセット的にも用途別セットとしても使える運用
- 教材セットごとの画像フォルダ / 文書フォルダ紐づけ
- 教材セット選択による画像 / 文書 / パーツ検索の絞り込み
- 教材セットごとのAGENT初期指示
- インストール版でのCodex CLI自動探索
- mockは開発・テスト用

## v0.1.2で整えたこと

- SQLiteに教材セット、教材セット別フォルダ紐づけ、教材セット別パーツ紐づけを追加
- 画像 / 文書の `assets` 索引をSQLiteに保存し、通常ロード / 通常検索ではフォルダを毎回スキャンせずSQLite assetsを読み出すように変更
- ファイル本体は元フォルダに置いたまま、SQLiteにはファイルパス、ファイル名、親フォルダ、拡張子、更新日、サイズ、`indexedAt` などの索引と紐づけだけを保存
- ローカル検索画面の検索欄付近に、サイドカー幅を崩さない教材セット選択UIを追加
- 教材セット選択中に追加した画像フォルダ / 文書フォルダを、その教材セットへ紐づけ
- 「すべて」選択時は従来に近い全体検索、教材セット選択時は紐づいた候補に絞り込み
- 再読込ボタンを押したときだけファイルシステムをスキャンし、「すべて」選択中は全登録フォルダ、教材セット選択中はその教材セットに紐づいたフォルダだけを再スキャン
- 最後に選んだ教材セットを保存し、次回起動時に復元
- 教材セットごとのAGENT初期指示を、固定指示へ追加して送信
- 検索結果0件時に、検索語短縮、教材セット切り替え、再読込へつながる文言を表示

## 今回まだやらないこと

- PDFの本格プレビュー
- docxの完全プレビュー
- PDF/docx本文検索
- OCR
- Google Drive連携
- Word直接操作
- 問題バンク
- AIタグ付け
- 大規模なUI刷新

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
  - 登録済み画像フォルダの再読込
  - 画像候補なし時の次アクション提示
- ローカル文書検索 v0.1
  - 文書フォルダ登録
  - 登録フォルダ内の PDF/docx 候補検索
  - ファイル名、フォルダ名、拡張子、更新日による検索
  - 選択中文書のファイル名、フォルダ、更新日、拡張子表示
  - 選択中文書を OS 既定アプリで開く操作
  - 文書フォルダの一部が不正でも一覧全体を落とさない保護
  - 登録済み文書フォルダの再読込
  - 文書候補なし時の次アクション提示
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
- SQLite 用の薄いデータアクセス層
- Tauri実行時はアプリデータディレクトリ配下の `sebastian.sqlite` に索引・設定・メタデータを保存
- 画像 / 文書候補はSQLiteの `assets` テーブルから読み出し、通常ロード / 通常検索では登録フォルダをスキャンしない
- `assets` にはファイルパス、ファイル名、親フォルダ、拡張子、更新日、サイズ、`indexedAt` などの索引だけを保存
- 画像 / PDF / docx 本体はDBへ格納せず、元フォルダ上のファイルを参照
- 再読込時はファイルシステムをスキャンして `assets` を更新する。「すべて」選択中は全登録フォルダ、教材セット選択中はその教材セットに紐づいた画像 / 文書フォルダだけを対象にする
- 初回起動時に既存 `localStorage` から画像フォルダ、文書フォルダ、パーツ、AGENT設定をSQLiteへ移行
- 移行済みフラグはDBの `app_meta` に保存し、`localStorage` の元データは削除しない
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
  - 開発時の `sebastian.agent.adapterKind` による接続先設定の `localStorage` 保存とSQLite settingsへの初回移行
  - 開発時の `VITE_AGENT_ADAPTER` を localStorage 未設定時の初期値として使う接続先選択
  - AGENT送信時の推論強度 `low / mid / high / xhigh` 選択
    - `mid` は内部的に Codex App Server の `medium` として扱う
    - 初期値は `high`
  - 診断ボタンによる Codex CLI / App Server 準備状況の確認
  - Tauri / Rust 側での `codex app-server` 起動、JSON-RPC送受信、回答deltaの集約
  - Codex CLI未導入、未ログイン、起動失敗時に次の確認事項が分かる短いエラー表示
  - Codex接続失敗時に mock へ自動fallbackしない挙動
- 将来の OS 依存処理に備えた adapter 型
  - `ClipboardAdapter`
  - `ScreenshotAdapter`
  - `WordAdapter`
  - `PdfExportAdapter`
  - `DriveUploadAdapter`

## 未実装の範囲

- PDFの本格プレビュー
- docxの完全プレビュー
- PDF/docx本文検索
- OCR
- Google Drive連携
- Word ファイルの直接操作
- 問題バンク
- AIタグ付け
- Codex thread永続化
- Codex App Server のストリーミング表示
- Web検索
- 論文検索
- スクリーンショット校正
- 外部アプリへ画像ファイルとして渡すネイティブドラッグ&ドロップ
- サムネイルキャッシュ
- 自然文検索 / EXIF 読み取り
- 本格的な AI 生成機能

## AGENT モード

AGENT は完成プリントを自動生成する機能ではありません。教員が Word でプリントを作る横で、問い立て、問いの変換、調査相談を短く行い、回答欄で整えてからコピーして Word へ貼るためのモードです。

AGENTチャットはドロップダウンで切り替えます。先頭の `新チャットを作成` を選ぶと、その場でチャット名を編集できます。チャット選択を右クリックすると、名前の変更と削除を行えます。

AGENT モードは、通常時は Codex App Server 接続で動作します。AGENT 画面上部には現在の接続先として `AGENT / codex` が表示され、同じ行の診断ボタンから Codex CLI / App Server の準備状況と検出された `codex` 実行ファイルのパスを確認できます。Codex 接続に失敗しても mock へ自動fallbackせず、AGENT 欄に Codex CLI のインストール、codex ログイン、診断ボタン確認へつながる短いエラーを表示します。

mock adapter は開発・テスト用に残しています。`VITE_ENABLE_MOCK_AGENT=true` のときだけ、AGENT 画面に小さな接続先 select が表示され、`mock / codex` を切り替えられます。この開発モードのときだけ、接続先設定は `localStorage` の `sebastian.agent.adapterKind` に保存され、Tauri実行時はSQLite settingsにも保存・初回移行されます。不正な値が入っている場合は `mock` に戻します。開発モードでの初期値は `localStorage` の保存値、`VITE_AGENT_ADAPTER`、`mock` の順に決まります。通常時は `localStorage` に `mock` が残っていても codex 固定です。

AGENT送信時は、送信ボタン右側の select で推論強度 `low / mid / high / xhigh` を選べます。初期値は `high` です。UI上の `mid` は、内部的に Codex App Server の `medium` として扱います。選択値は `localStorage` の `sebastian.agent.reasoningEffort` に保存され、Tauri実行時はSQLite settingsにも保存・初回移行されます。不正な値は `high` に戻します。

AGENT送信中は送信ボタンが `考え中…` 表示になり、回答欄には `Codexが応答を生成しています…` のプレースホルダーを出します。この間は送信ボタンと `Ctrl+Enter` の再送信を無効化し、応答完了時またはエラー時に通常状態へ戻ります。

実 Codex 接続を使う場合は、Codex CLI をインストールし、外部CLIでログインしてから Sebastian を起動します。アプリ内ログイン画面は未実装です。

インストール版を Explorer やスタートメニューから起動した場合、開発時に使っているターミナルの `PATH` と異なることがあります。そのため Sebastian は、まず `PATH` 上の `codex` を探し、見つからない場合は Windows の npm / pnpm グローバルインストール先としてよく使われる `%APPDATA%\npm`、`%LOCALAPPDATA%\pnpm`、`%PNPM_HOME%` などから `codex.cmd` / `codex.exe` を自動探索します。それでも見つからない場合は、Codex CLI をインストールし、ログイン後に `codex` コマンドへ `PATH` を通してから再診断してください。

開発時にmock選択を表示する Windows PowerShell 例:

```powershell
$env:VITE_ENABLE_MOCK_AGENT="true"
$env:VITE_AGENT_ADAPTER="mock"
pnpm tauri dev
```

診断ボタンは、自動検出した `codex` 実行ファイルで `codex --version` と `codex app-server --help` 相当を確認し、Codex CLI / App Server の準備状況を短い日本語メッセージで表示します。Codex CLI が見つかった場合は `使用中: ...\codex.cmd` のように検出パスも表示します。Codex CLI が未導入、未ログイン、または App Server 起動に失敗した場合でも、アプリ全体は落とさず AGENT 欄に短いエラーを表示します。Windows のインストール版では、AGENT送信時や診断時に起動する Codex CLI、画像/文書フォルダ選択、文書の外部アプリ起動などの OS 連携子プロセスにも余計なコンソールウィンドウを表示しない設定を適用しています。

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

## Windowsインストーラーの作成

Windows環境では、以下のコマンドで Windows インストーラーを生成できます。

```bash
pnpm install
pnpm tauri build
```

Tauri の Windows bundle は有効化済みで、NSIS形式の `setup.exe` と MSI を生成対象にしています。生成物は通常、以下に出力されます。

```text
src-tauri/target/release/bundle/
```

NSIS の `setup.exe` は `src-tauri/target/release/bundle/nsis/`、MSI は `src-tauri/target/release/bundle/msi/` を確認してください。インストーラーやビルド成果物は Git 管理対象にしません。

Windows の release build / インストール版では、Sebastian 本体の起動時に加えて、AGENT が起動する Codex CLI、画像/文書フォルダ選択、文書の外部アプリ起動などの OS 連携子プロセスでも、余計なコンソールウィンドウを表示しない設定にしています。開発時の debug build では、必要に応じてログ確認ができます。

Windowsインストーラー生成設定は対応済みです。GitHub Releases への自動公開、Tauri updater による自動アップデート、コード署名、Windows SmartScreen 対策はまだ未対応です。

Sebastian 本体のインストーラーには Codex CLI を同梱しません。AGENT機能を使うPCでは、別途 Codex CLI をインストールし、Codex CLI 側でログインし、`codex` コマンドが `PATH` から実行できる状態にしてください。アプリ内での Codex ログインは未実装です。

## 今後の予定

- SQLite assetsを使った画像・文書検索のDBベース化をさらに高速化
- 教材セットのテンプレート / 複製
- ローカル画像検索の拡張
- スクショ校正
- 問題カード / 問題バンク
- AGENTの共通指示文設定
- AGENTチャットごとの追加指示文設定
- AGENTのCodex thread永続化
- AGENT回答のストリーミング表示
- テスト全体バランスチェック
- Google Drive アップロード
- Tauri updater による自動アップデート
- コード署名
- Windows SmartScreen 対策
- 将来的な macOS 対応
