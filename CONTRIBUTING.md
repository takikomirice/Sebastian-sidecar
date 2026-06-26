# Contributing

Sebastian は、教員向けの授業プリント作成支援サイドカーアプリです。変更は再現性、型安全性、ローカルファイルを扱う安全性を優先します。

## 開発環境

- Node.js 22 系
- pnpm 10.25.0
- Rust stable
- Tauri v2 の前提ツール

## セットアップ

```bash
pnpm install
```

## よく使うコマンド

```bash
pnpm test
pnpm run build
pnpm tauri dev
```

## 変更時の確認

- 既存の命名規則、ディレクトリ構成、adapter / repository / feature の分離を確認してから変更する
- TypeScript では `any` を使わず、関数の引数と返り値に型を付ける
- 外部 I/O、Tauri command、ファイル操作、Codex App Server 接続にはエラーハンドリングを入れる
- 参照元を確認してから関数シグネチャやデータ構造を変更する
- 変更範囲に応じて `pnpm test`、`cargo test --manifest-path src-tauri/Cargo.toml`、`pnpm run build`、`pnpm tauri build` を実行する

## コミット

Conventional Commits を使います。

```text
feat: add document search
fix: handle invalid localStorage data
docs: document agent setup
test: cover image copy error handling
chore: update github templates
```

## セキュリティ

シークレット、API キー、個人情報、学校や生徒に関する情報を issue、PR、ログ、スクリーンショットに含めないでください。
