# Windowsインストーラ更新検証

## 目的

v0.1.6では、Windowsインストーラでバージョン違いの既存インストールを更新するときに、`app_data_dir/sebastian.sqlite` と教材データを保持できることを確認する。

通常テスト対象はNSIS `*-setup.exe` とする。MSIはv0.1.6の通常bundle targetから外し、必要時だけ別欄で確認する。

## 前提

- `identifier: "jp.local.sebastian"` は変更しない
- `productName: "Sebastian"` は不用意に変更しない
- SQLiteはTauriの `app_data_dir` 配下の `sebastian.sqlite` に保存する
- インストール先のアプリ本体更新と、`app_data_dir` のSQLite保持は別の確認項目として扱う
- アンインストール時にアプリデータを削除する独自処理は入れない

## 現状調査

### NSIS

v0.1.5で生成済みの `src-tauri/target/release/nsis/x64/installer.nsi` を確認した。

- `INSTALLMODE` は `currentUser`
- インストール先は通常 `%LOCALAPPDATA%\Sebastian`
- アンインストール情報は `HKCU\Software\Microsoft\Windows\CurrentVersion\Uninstall\Sebastian`
- 既存インストール検出は `DisplayVersion` を比較する
- 同一バージョンでは「add/reinstall」が既定で、アンインストールなしに進む
- バージョンアップ時は標準UIの既定選択が「uninstall before installing」
- バージョンアップ時でも「don't uninstall」を選べば上書き更新へ進む
- `/UPDATE` モードではアンインストール分岐を通らず上書き更新へ進む
- NSISアンインストーラはインストール先とレジストリ/ショートカットを削除するが、`app_data_dir` を削除する処理は見当たらない

既存インストール検出画面は、生成NSISの `PageReinstall` / `PageLeaveReinstall` で定義されている。

| ケース | 生成NSIS上の文言/分岐 | 既定選択 | 選択時の挙動 |
| --- | --- | --- | --- |
| 同一バージョン | `alreadyInstalledLong`, `addOrReinstall`, `uninstallApp` | 1つ目 | 1つ目はアンインストールせず続行、2つ目はアンインストール |
| バージョンアップ | `olderOrUnknownVersionInstalled`, `uninstallBeforeInstalling`, `dontUninstall` | 1つ目 | 1つ目はアンインストール、2つ目はアンインストールせず続行 |
| ダウングレード | `newerVersionInstalled`, `uninstallBeforeInstalling`, `dontUninstallDowngrade` | 1つ目 | `allowDowngrades: false` では2つ目が無効 |
| `/UPDATE` | `PageLeaveReinstall` で `UpdateMode = 1` | 画面表示時の選択に依存しない | アンインストール分岐を通らず続行 |

問題の `Uninstall before installing` / `Do not uninstall` は `English.nsh` の `uninstallBeforeInstalling` / `dontUninstall` で定義されている。同一バージョン時の `Add/Reinstall components` / `Uninstall Sebastian` は同じ `English.nsh` の `addOrReinstall` / `uninstallApp` と、`PageReinstall` の同一バージョン分岐で定義されている。

Tauri CLI 2.11.2 のローカル `config.schema.json` で確認できるNSIS標準設定は、主に `template`, `installMode`, `languages`, `customLanguageFiles`, `displayLanguageSelector`, `compression`, `startMenuFolder`, `installerHooks` である。既存インストール検出画面のラジオボタン順、バージョンアップ時の既定選択、`PageLeaveReinstall` の分岐を直接変える専用設定は見当たらない。

v0.1.6では `tauri.conf.json` で以下を明示した。

- `bundle.targets` は `["nsis"]`
- `bundle.windows.nsis.installMode` は `currentUser`
- `bundle.windows.nsis.languages` は `["English"]`
- `bundle.windows.nsis.customLanguageFiles.English` は `nsis/English.nsh`

`src-tauri/nsis/English.nsh` で、古いバージョン検出時の文言を次の方向へ変更した。

- `Uninstall before installing` を `Uninstall first (may remove data)` に変更
- `Do not uninstall` を `Keep data and update/reinstall` に変更
- 説明文に、設定とSQLiteデータを保持するには `Keep data and update/reinstall` を選ぶことを明記
- アンインストール確認の `Delete the application data` も、設定とSQLite DB削除を含むことが分かる文言に変更

この対応はTauri標準設定の範囲でできる最小変更で、フルNSISテンプレートは導入していない。そのため、バージョンアップ時もラジオボタンの1つ目が既定選択である点は残る。ただし、1つ目の文言はデータ削除リスクを含む表示になり、2つ目は更新/再インストール相当の安全な選択肢として読めるようになる。

ラジオボタン順を同一バージョン時の maintenance 画面と同じ構成にするには、`bundle.windows.nsis.template` でTauri生成NSISテンプレートをフォークし、`PageReinstall` と `PageLeaveReinstall` のバージョンアップ分岐を変更する必要がある。これは将来のTauriアップデートでテンプレート追従が必要になるため、v0.1.6では採用しない。

採用しなかったカスタムテンプレート案は以下。

- バージョンアップ分岐で1つ目を `Update/Reinstall Sebastian`、2つ目を `Uninstall Sebastian` にする
- `PageLeaveReinstall` のバージョンアップ分岐を同一バージョン分岐と同じ意味にする
- 初回表示時に安全側を既定選択にする
- Tauriの標準NSISテンプレート更新時に、フォークとの差分確認を必須にする

### MSI

生成済みMSIをWindows Installer COMで読み取り確認した。

| File | ProductVersion | ProductCode | UpgradeCode |
| --- | --- | --- | --- |
| `Sebastian_0.1.0_x64_en-US.msi` | `0.1.0` | `{1927074E-4936-4482-9250-8F75B86EE90A}` | `{B38087BD-8F12-5DC9-AE81-A040F0D4BF8F}` |
| `Sebastian_0.1.1_x64_en-US.msi` | `0.1.1` | `{89A4BA34-5809-4305-9351-803E80009FD6}` | `{B38087BD-8F12-5DC9-AE81-A040F0D4BF8F}` |
| `Sebastian_0.1.3_x64_en-US.msi` | `0.1.3` | `{D03A0436-8061-4731-94DE-B07A65AA66AE}` | `{B38087BD-8F12-5DC9-AE81-A040F0D4BF8F}` |
| `Sebastian_0.1.4_x64_en-US.msi` | `0.1.4` | `{3D225944-C8CC-4B4A-967D-97638552289F}` | `{B38087BD-8F12-5DC9-AE81-A040F0D4BF8F}` |
| `Sebastian_0.1.5_x64_en-US.msi` | `0.1.5` | `{F2B0D75B-B705-4308-B147-C843F31E1859}` | `{B38087BD-8F12-5DC9-AE81-A040F0D4BF8F}` |

MSIは `UpgradeCode` が安定している一方、`ProductCode` はバージョンごとに変わる。Tauri公式設定ではMSIの `upgradeCode` は安定維持が重要で、変更すると別アプリ扱いになる。v0.1.6では個人開発・手元テストの更新体験を優先し、MSIを通常ターゲットから外す。

## 手動検証手順

1. v0.1.5 のNSISインストーラを用意する
   - 例: `src-tauri/target/release/bundle/nsis/Sebastian_0.1.5_x64-setup.exe`
2. v0.1.5 をインストールして起動する
3. v0.1.5で以下のテストデータを作成する
   - 教材フォルダ
   - 教材セット
   - パーツ
   - コメント
   - コメントセット
   - AGENT設定
4. v0.1.5ではアプリ内診断UIがないため、SQLiteパスはOS上で確認する
   - 通常は `%APPDATA%\jp.local.sebastian\sebastian.sqlite`
5. v0.1.6 のNSISインストーラを実行する
   - 例: `src-tauri/target/release/bundle/nsis/Sebastian_0.1.6_x64-setup.exe`
6. `Already Installed` 画面を確認する
   - v0.1.6のカスタム文言では、古いバージョン検出時に次の選択肢が出る
     - `Uninstall first (may remove data)`
     - `Keep data and update/reinstall`
   - 設定とSQLiteデータを保持して更新する場合は、必ず `Keep data and update/reinstall` を選ぶ
   - 旧文言のインストーラでは `Do not uninstall` を選ぶ
   - `Uninstall first (may remove data)` または旧文言の `Uninstall before installing` を選ぶと、設定やSQLiteデータが消える可能性がある
7. 同一バージョン再実行時の `Already Installed` 画面を確認する
   - v0.1.6のカスタム文言では、次の選択肢が出る
     - `Update/Reinstall Sebastian`
     - `Uninstall Sebastian`
   - 通常は `Update/Reinstall Sebastian` を選ぶ
8. `/UPDATE` 起動も必要に応じて確認する
   - 例: `Sebastian_0.1.6_x64-setup.exe /UPDATE`
   - 生成NSIS上では `UpdateMode = 1` の場合、アンインストール分岐を通らず上書き更新へ進む
   - 一般利用者向けにはダブルクリック時の画面説明を優先する
9. v0.1.6を起動する
10. AGENTモードの「データ保存先」で「確認」を押す
11. 以下を確認する
   - アプリバージョンが `0.1.6`
   - SQLiteパスがv0.1.5で確認したパスと同じ
   - DB表示が `DBあり`
   - `app_meta` が読み取り可能
12. 作成済みデータが残っていることを確認する
    - 教材フォルダ
    - 教材セット
    - パーツ
    - コメント
    - コメントセット
    - AGENT設定

## MSI確認欄

v0.1.6ではMSIを通常生成しない。MSIを確認する場合は一時的に `bundle.targets` へ `msi` を戻し、NSISとは別に以下を記録する。

| 項目 | 結果 |
| --- | --- |
| v0.1.5 MSIからv0.1.6 MSIへ更新できるか | 未実施 |
| アンインストール要求の有無 | 未実施 |
| 更新後のSQLiteパス | 未実施 |
| 作成済みデータ保持 | 未実施 |

## 結論

今後の通常テストではNSIS `*-setup.exe` を使う。MSIはTauri/WiXのUpgradeCodeを別途確認したい場合だけ使い、日常の更新検証対象からは外す。

GitHub Release説明文案:

> 既存版が入っている状態で setup.exe を実行した場合、Already Installed 画面では `Keep data and update/reinstall` を選んでください。旧文言のインストーラでは `Do not uninstall` を選んでください。`Uninstall first (may remove data)` または `Uninstall before installing` を選ぶと、設定やSQLiteデータが消える可能性があります。

## v0.1.6確認結果

2026-06-23時点で、以下を確認した。

- `pnpm test`: pass
- `pnpm run build`: pass
- `cargo test`: pass
- `pnpm tauri build`: pass
- 生成NSIS: `src-tauri/target/release/bundle/nsis/Sebastian_0.1.6_x64-setup.exe`
- v0.1.6ではMSIを新規生成していない
- 生成NSISスクリプトの `VERSION` は `0.1.6`
- 生成NSISスクリプトの `INSTALLMODE` は `currentUser`
- 生成NSISスクリプトの `BUNDLEID` は `jp.local.sebastian`
- 生成NSISの `English.nsh` に `Keep data and update/reinstall` と `Uninstall first (may remove data)` が反映される
- 生成NSISの `PageLeaveReinstall` では `/UPDATE` 時にアンインストール分岐を通らず `reinst_done` へ進む
- 生成NSIS setup.exe: `src-tauri/target/release/bundle/nsis/Sebastian_0.1.6_x64-setup.exe`

手動のv0.1.5インストール、テストデータ作成、v0.1.6への上書き更新は未実施。理由は、GUIインストーラ操作とユーザー環境の既存 `%APPDATA%\jp.local.sebastian` に影響する可能性があり、この作業セッション内で安全に隔離して確認できないため。
