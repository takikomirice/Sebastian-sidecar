# Security Policy

## Supported versions

| Version | Supported |
| --- | --- |
| 0.2.x | Yes |
| 0.1.6 - 0.1.9 | Best effort |
| 0.1.5 and earlier | No |

## Reporting a vulnerability

脆弱性の詳細、シークレット、個人情報、学校や生徒に関する情報を public issue へ投稿しないでください。

GitHub Security Advisories を使った非公開報告を優先してください。利用できない場合は、リポジトリ所有者へ非公開の連絡経路で報告してください。

## Scope

特に次の領域は慎重に扱います。

- ローカルファイル検索と外部アプリ起動
- クリップボード操作
- Codex App Server 起動と JSON-RPC 通信
- localStorage に保存する開発用設定
