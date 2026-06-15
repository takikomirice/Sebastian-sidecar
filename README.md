# Sebastian

Sebastian は、教員が Word などで授業プリントを作る横に置いて使う、授業プリント作成支援サイドカーアプリです。

Sebastian は Word 代替ではありません。プリント本体の編集、保存、体裁調整は Word などの主役アプリで行い、Sebastian は素材検索、内容確認、コピー、短い相談を支援します。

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
- docx本文検索、本文抜粋、本文コピー
- docx内画像一覧、docx内画像コピー
- パーツ検索、パーツ本文コピー、使用履歴、お気に入り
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

生成物は通常 `src-tauri/target/release/bundle/` に出力されます。GitHub Releases への自動公開、Tauri updater、コード署名、Windows SmartScreen 対策は未対応です。

Sebastian 本体に Codex CLI は同梱しません。AGENT を使う場合は、別途 Codex CLI をインストールし、ログイン済みで `codex` コマンドを実行できる状態にしてください。

## リポジトリ

GitHub Actions、Dependabot、Issue template、Pull request template、`CHANGELOG.md`、`CONTRIBUTING.md`、`SECURITY.md` を用意しています。

ライセンスは未決定です。公開前に配布方針を決め、`LICENSE` を追加してください。
