# Sebastian

Sebastian は、教員が Word などで授業プリントを作る横に置いて使う、授業プリント作成支援サイドカーアプリです。

Sebastian は Word 代替ではありません。プリント本体の編集、保存、体裁調整は Word などの主役アプリで行い、Sebastian は素材検索、内容確認、コピー、短い相談を支援します。

## v0.1.6

v0.1.6 は、Windowsインストーラ更新挙動の改善 / データ保存先診断のリリースです。

- Windowsの通常テスト用インストーラをNSIS `*-setup.exe` に整理
- NSISを一般ユーザー権限で扱える `currentUser` インストールとして明示
- MSIは通常テスト対象から外し、必要時だけ別途確認する方針に変更
- AGENTモードに「データ保存先」診断を追加
- アプリバージョン、SQLiteパス、DB存在有無をアプリ内で確認可能に変更
- データ保存先フォルダをOSのファイルエクスプローラで開く操作を追加

`identifier: "jp.local.sebastian"` は保存先や既存インストール判定に影響するため変更禁止です。`productName: "Sebastian"` も不用意に変更しないでください。

Tauri updater plugin による自動更新は v0.1.6 では実装していません。まずWindowsインストーラ自体の更新挙動と `app_data_dir/sebastian.sqlite` の保持確認を優先します。

## v0.1.5

v0.1.5 は、教材セット内ファイルブラウズのリリースです。

ローカル検索モードでは、検索語を入れなくても次のことができます。

- 選択中の教材セットに紐づく画像を一覧表示
- 選択中の教材セットに紐づくPDF / docx文書を一覧表示
- 「すべて」選択時は登録済み全体から画像 / 文書を一覧表示
- 画像 / 文書それぞれのフォルダ一覧を表示
- フォルダを選んで、そのフォルダ以下のファイルに絞り込み
- 検索語がある場合は、選択フォルダ内で既存の画像 / 文書検索
- 画像 / 文書 / docx本文 / パーツ / コメントの複数語AND検索
- 空検索時は初期100件まで表示し、「さらに表示」で100件ずつ追加表示
- ← / → で画像 / 文書のフォルダ切り替え
- Alt + ↑ / Alt + ↓ で検索対象切り替え、Alt + ← / Alt + → で表示モード切り替え

通常表示では登録フォルダを再scanせず、SQLiteに保存済みの索引データから表示します。ファイル本体をSQLiteに保存しない方針は維持しています。

PDF本文検索、OCRは未実装です。

## v0.1.4

v0.1.4 は、採点・フィードバック用の定型コメント倉庫として使う「コメント」モード追加リリースです。

コメントモードでは次のことができます。

- コメントモードを追加
- 採点・フィードバック用の定型コメントを保存
- コメント本文を検索
- コメント本文をワンクリックでコピー
- コメントのお気に入りを管理
- 教材セットとは独立したコメントセットを作成、選択、編集、削除
- 既存コメントは未分類コメントセットへ自動移行
- コメントセット削除時、その中のコメントは未分類へ移動
- コメントを別のコメントセットへ独立したコピーとして複製

既存のパーツ機能はそのまま残します。コメントは授業プリントの構造化パーツではなく、SQLite に保存する独立した定型コメントです。

生徒管理、点数管理、採点履歴管理は未実装です。

## v0.1.3

v0.1.3 は、docx内容確認 / docx内部検索 / 教材フォルダUI整理リリースです。

docx では次のことができます。

- docx本文抽出
- SQLite `document_texts` への本文索引保存
- docx本文検索
- 本文ヒット抜粋の表示
- docx内容確認パネルでの本文プレビュー
- docx本文コピー
- docx内画像一覧
- docx内画像コピー

docx本文プレビューは固定高さの枠内でスクロールできます。docx本文スクロールと docx内画像一覧スクロールは別です。

教材フォルダまわりでは、画像 / 文書で分かれていた教材フォルダ指定を統合しました。1回の教材フォルダ指定で画像と文書の両方を索引し、教材セット選択中なら画像 / 文書の両方をその教材セットへ紐づけます。

教材セット設定は、ローカル検索 / AGENT の両方で表示・編集できます。教材セットごとの AGENT 初期指示は prompt に反映されます。

通常ロード / 通常検索では登録フォルダを scan せず、SQLite の `assets` と `document_texts` を読みます。教材セット選択中の再読込は、その教材セットに紐づく対象フォルダだけを scan し、対象外の `assets` / `document_texts` は保持します。

ファイル本体は SQLite に保存しません。画像、PDF、docx は元フォルダに置いたまま、Sebastian はファイルパス、ファイル名、親フォルダ、拡張子、更新日、サイズ、索引日時、教材セット紐づけ、docx抽出本文などのメタデータを保存します。

## できること

- ローカル画像検索、画像プレビュー、画像コピー
- PDF/docx 文書検索、文書の外部アプリ起動
- 検索語なしでの画像 / 文書一覧ブラウズ
- フォルダ単位での画像 / 文書絞り込み
- 複数語AND検索
- docx本文検索、本文抜粋、本文コピー
- docx内画像一覧、docx内画像コピー
- パーツ検索、パーツ本文コピー、使用履歴、お気に入り
- コメント検索、保存、編集、削除、本文コピー、お気に入り
- コメントセットの作成、選択、編集、削除
- 教材セットの作成、選択、編集、削除
- 教材セットごとの教材フォルダ紐づけ
- 教材セットによる画像 / 文書 / パーツ検索の絞り込み
- 教材セットごとの AGENT 初期指示
- Codex App Server 接続による AGENT 相談
- SQLite による索引DBと初回 localStorage 移行

## 未実装

- Wordレイアウト再現
- docx編集 / 保存
- PDF本文検索
- OCR
- Word直接操作
- 生徒管理
- 点数管理
- 採点履歴管理
- AGENT添付
- スクショペースト
- Google Drive連携
- 自動アップデート
- 問題バンク
- AIタグ付け

PDF は外部アプリで開いて確認します。docx もレイアウトや編集が必要な場合は Word で確認します。

## 開発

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

テストとビルドを実行します。

```bash
pnpm test
pnpm run build
cd src-tauri
cargo test
```

## Windowsインストーラー

Windows では以下でインストーラーを生成できます。

```bash
pnpm install
pnpm tauri build
```

生成物は通常 `src-tauri/target/release/bundle/nsis/` に出力されます。v0.1.6 以降の通常テストではNSIS `Sebastian_<version>_x64-setup.exe` を使ってください。MSIは通常配布ターゲットから外しています。

`identifier: "jp.local.sebastian"` を変更すると別アプリ扱いになり、保存先や既存インストール検出が変わる可能性があります。Windows更新検証では identifier と productName を維持してください。

SQLiteデータはTauriの `app_data_dir` 配下の `sebastian.sqlite` に保存します。インストーラ更新ではアプリ本体のインストール先更新と、この `app_data_dir/sebastian.sqlite` の保持を分けて確認します。

既存版が入っている状態でNSIS `setup.exe` を実行し、`Already Installed` 画面が出た場合は、設定とSQLiteデータを保持するため `Keep data and update/reinstall` を選んでください。旧文言のインストーラでは `Do not uninstall` を選びます。`Uninstall first (may remove data)` または `Uninstall before installing` を選ぶと、設定やSQLiteデータが消える可能性があります。

GitHub Releases への自動公開、Tauri updater、コード署名、Windows SmartScreen 対策は未対応です。

Sebastian 本体に Codex CLI は同梱しません。AGENT を使う場合は、別途 Codex CLI をインストールし、ログイン済みで `codex` コマンドを実行できる状態にしてください。

## リポジトリ

GitHub Actions、Dependabot、Issue template、Pull request template、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` を用意しています。

ライセンスは未決定です。公開前に配布方針を決め、`LICENSE` を追加してください。
