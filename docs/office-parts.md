# Officeパーツ設計メモ

## 方向性

- 既存のテキストパーツは維持する。
- 新たに Officeパーツ、またはファイル型パーツを追加する。
- 最初のMVPは Wordパーツ、つまり `.docx` を優先する。
- Excel / PowerPoint は後続対応にする。

## 想定するパーツ種別

- `text`
- `docx`
- 将来的に `xlsx`
- 将来的に `pptx`

## WordパーツMVP案

1. Wordパーツ作成ボタンを押す。
2. アプリ管理フォルダ内に空の `.docx` を作成する。
3. 編集ボタンで、その `.docx` を外部アプリ、つまり Word で開く。
4. ユーザーは Word 上で表・図・画像・文章を直接編集する。
5. アプリ側では、そのファイルをパーツとして一覧表示する。
6. コピーについては、初期MVPでは「Wordで開いて手動コピー」でも可とする。
7. 可能なら後続で、Windows + Office 環境における全選択コピーの自動化を検証する。

## v0.2.0 WordパーツMVP実装メモ

- テキストパーツの既存仕様は維持する。
- `kind: "docx"` のパーツを追加し、テキストパーツは `kind: "text"` として扱う。
- 既存DBには非破壊のカラム追加で対応し、既存パーツは `text` として読み込む。
- Wordパーツ作成時はアプリ管理フォルダ配下に空の `.docx` を作成し、DBには表示名とファイルパスを保存する。
- Wordパーツの本文編集欄は表示せず、タイトル編集と外部アプリでのファイル編集を行う。
- Wordパーツのコピー操作は、Windows + Microsoft Word 環境では Word COM 自動コピーを試し、失敗時は `.docx` を開いて手動コピーを案内する。
- Wordパーツ削除時はDB上のパーツ削除に加えて、可能な範囲で対応する `.docx` ファイルも削除する。

## v0.2.0 Word COM自動コピー実験

- 対応環境は Windows + Microsoft Word のみ。
- Word COM 自動コピーは引き続き実験実装として通常UIから使用する。
- COMコピー時は元のWordパーツ本体ではなく一時 `.docx` コピーを開く。元ファイルがWordで開かれている場合のロックや編集中ファイルへの干渉を避けるため。
- `Content.Copy()` 後に `OleFlushClipboard()` を呼ぶ方式は、実機で空クリップボード状態の改善が見られなかったため採用しない。
- 現在は `Selection.WholeStory()` / `Selection.Copy()` を優先し、失敗した場合だけ `Content.Copy()` にfallbackする。
- Wordが生きている間にWin32 Clipboard APIで形式を列挙し、`GetClipboardData()` で遅延レンダリングを起こしてから複製可能な形式を順序維持で複製する。
- 複製後は `EmptyClipboard()` / `SetClipboardData()` により、Sebastian側の非遅延クリップボードとして所有し直してからWordを閉じる。
- クリップボードを開く際は `OpenClipboard(NULL)` ではなく、`CreateWindowEx()` で作った非表示のmessage-only実HWNDを渡す。
- 複製対象は、登録形式の `Rich Text Format` / `HTML Format`、`CF_UNICODETEXT`、`CF_ENHMETAFILE`、`CF_DIB` / `CF_DIBV5`、`Object Descriptor`、`Link Source Descriptor`、`Native`、Office / Word 独自形式を想定する。
- 通常のHGLOBAL系形式は `OleDuplicateData()` を優先し、`CF_ENHMETAFILE` は `CopyEnhMetaFile()` で複製する。`CF_OWNERDISPLAY`、`CF_BITMAP`、null handle、複製失敗形式はskipして診断ログに残す。
- PowerShell / C# helper は、列挙された全形式、複製成功/失敗/skip、複製方法、`SetClipboardData()` 成功形式、最終成功判定をstdout/stderrに出す。
- Rust側は成功時もPowerShell stdout/stderrを `eprintln!` で確認できるようにし、失敗時は両方の出力をエラー詳細に含める。
- Wordのモーダルダイアログ等で固まる場合に備え、PowerShell実行には20秒のタイムアウトを設け、タイムアウト時はPowerShellプロセスをkillして失敗扱いにする。
- コピー成功時は Copy → Check → Copy の表示だけにし、吹き出し通知は出さない。
- コピー失敗時はファイルを開き、「自動コピーできませんでした。開いたアプリで Ctrl+A → Ctrl+C してください」と案内する。
- 実験 command を直接呼んだ場合、macOS / Linux では自動コピー未対応エラーを返す。
- Excel / PowerPoint パーツ、LibreOffice / WPS 等の自動操作は今回の対象外。
- Wordの起動状態、保護ビュー、アドイン、ライセンス、クリップボード競合、Office独自形式の複製可否などの環境差で失敗する可能性があるため、まだ実験実装として扱う。
- この方式でも安定しない場合は、RTF/HTML変換方式、または個別docxパーツではなくパーツ群を1つのWord/Excel/PowerPointファイルに集約して検索・参照する方式への見直しを検討する。

今後確認すべき貼り付け対象:

- 文章
- 表
- 画像
- 図形
- テキストボックス
- PowerPointへの貼り付け
- Wordへの貼り付け

## 保存場所

- app data 配下に Officeパーツ用ディレクトリを作る案を検討する。
- 例: `appDataDir/office-parts/`
- ファイル名は part id ベースにして、タイトル変更でファイルパスが壊れないようにする。
- 表示名はDB側に持つ。

## DB/型の追加候補

- `kind`: `text | docx | xlsx | pptx`
- `filePath`: Officeパーツ本体の保存先
- `body`: textパーツのみ使用。Officeパーツでは空文字または抽出テキスト用にするか検討する。
- `title`
- `createdAt`
- `updatedAt`
- `lastUsedAt`
- `isFavorite`

v0.2.0では `kind` と `filePath` を追加する。`xlsx` / `pptx` は型候補に留め、DB上は将来拡張として扱う。

## コピー仕様の検討

- `text`: 現在通り本文をクリップボードへコピーする。
- `docx`: Windows + Microsoft Word 環境では Word COM 自動コピーを試す。失敗時は `.docx` を開き、「自動コピーできませんでした。開いたアプリで Ctrl+A → Ctrl+C してください」と手動コピー案内を出す。
- `xlsx` 後続: 使用範囲のコピーを検討する。
- `pptx` 後続: スライド全体コピーか、スライド内オブジェクトコピーかを検討する。

## リスク

- Officeがインストールされていない環境。
- Word / Excel / PowerPoint の起動待ち。
- ファイルロック。
- 既にOfficeで開かれている場合。
- Windows依存処理。
- TauriからOffice自動操作を行う場合の実装コストと環境差による不安定さ。
- クリップボード形式の差異。
- 既存テキストパーツとの互換性。

## 実装段階案

- Phase 1: コメント一括入力
- Phase 2: Officeパーツ設計確定
- Phase 3: WordパーツMVP
- Phase 4: Wordパーツの自動コピー検証
- Phase 5: Excel / PowerPoint対応検討
