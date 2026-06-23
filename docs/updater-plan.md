# Tauri Updater Plugin 導入メモ

v0.1.6では `tauri-plugin-updater` による自動更新は実装しない。まずWindowsインストーラ自体の更新挙動と `app_data_dir/sebastian.sqlite` の保持確認を優先する。

## 導入に必要なもの

- Tauri updater plugin 用の署名鍵
- 更新メタデータ `latest.json`、または更新サーバー
- Windows向け成果物の公開場所
- アプリ側の更新確認UIまたは起動時チェック方針

## GitHub Releases案

GitHub Releasesに以下を配置する。

- NSISインストーラ
- updater用成果物
- `latest.json` などの更新メタデータ

## 鍵管理

秘密鍵を失うと、既存インストール済みアプリ向けの更新配信が難しくなる。秘密鍵はリポジトリへ入れず、バックアップとアクセス権限を明確にした場所で管理する。

## 導入時期

v0.1.6では入れない。v0.1.7以降の候補として、手動NSIS更新の挙動が安定してから検討する。
