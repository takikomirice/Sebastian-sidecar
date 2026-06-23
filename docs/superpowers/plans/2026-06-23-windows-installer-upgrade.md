# Windows Installer Upgrade Diagnostics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make v0.1.6 focus on Windows NSIS installer upgrade behavior and add in-app diagnostics for the SQLite data location.

**Architecture:** Keep the stable Tauri identifier and product name, narrow Windows bundles to NSIS, and document MSI as non-primary. Add Rust diagnostics commands around the existing `app_data_dir/sebastian.sqlite` path and expose them through a compact AGENT panel UI.

**Tech Stack:** Tauri v2, Rust, rusqlite, React, TypeScript, Vitest, pnpm.

---

### Task 1: Version And Installer Configuration

**Files:**
- Modify: `package.json`
- Modify: `src-tauri/Cargo.toml`
- Modify: `src-tauri/Cargo.lock`
- Modify: `src-tauri/tauri.conf.json`
- Modify: `README.md`
- Modify: `CHANGELOG.md`

- [ ] Update all package/app versions from `0.1.5` to `0.1.6`.
- [ ] Change bundle targets from `["nsis", "msi"]` to `["nsis"]`.
- [ ] Add explicit `bundle.windows.nsis.installMode = "currentUser"` and `bundle.windows.allowDowngrades = false`.
- [ ] Document that `identifier: "jp.local.sebastian"` and `productName: "Sebastian"` must remain stable.

### Task 2: Rust Diagnostics

**Files:**
- Modify: `src-tauri/src/lib.rs`

- [ ] Add a reusable `sqlite_database_path(app_data_dir: &Path) -> PathBuf` helper returning `app_data_dir.join("sebastian.sqlite")`.
- [ ] Add `AppDiagnostics` and `AppDiagnosticsInput` structs with app version, product name, identifier, app data dir, SQLite path, DB existence, and app_meta readability.
- [ ] Add `build_app_diagnostics` to make the logic unit-testable.
- [ ] Add `get_app_diagnostics(app: tauri::AppHandle, repository: State<SqliteRepository>)`.
- [ ] Add `open_app_data_dir(app: tauri::AppHandle)` using the existing OS open command helper behavior.
- [ ] Register both commands in `generate_handler!`.
- [ ] Add Rust tests for path generation and diagnostics with existing and missing databases.

### Task 3: Frontend Diagnostics UI

**Files:**
- Modify: `src/features/agent/AgentPanel.tsx`
- Modify: `src/features/agent/AgentPanel.test.tsx`
- Modify: `src/App.tsx`
- Modify: `src/App.test.tsx`
- Modify: `src/styles.css`

- [ ] Add typed diagnostics state and handlers in `App.tsx`.
- [ ] Invoke `get_app_diagnostics` on the AGENT panel confirmation button.
- [ ] Invoke `open_app_data_dir` from the folder button and show a short error on failure.
- [ ] Render compact `データ保存先`, `確認`, and `フォルダを開く` controls in `AgentPanel`.
- [ ] Add Vitest coverage for successful diagnostics display and open-folder failure behavior.

### Task 4: Documentation

**Files:**
- Create: `docs/windows-installer-upgrade.md`
- Create: `docs/updater-plan.md`

- [ ] Record NSIS/MSI investigation: generated NSIS supports `/UPDATE`, standard upgrade UI defaults to uninstall, MSI is no longer the normal test artifact.
- [ ] Document manual validation steps from v0.1.5 to v0.1.6 and the expected `app_data_dir/sebastian.sqlite` preservation.
- [ ] Document updater plugin prerequisites without implementing it.

### Task 5: Verification And Publish

**Commands:**
- `pnpm test`
- `pnpm run build`
- `cd src-tauri; cargo test`
- `pnpm tauri build`

- [ ] Run the requested checks.
- [ ] Report generated NSIS installer path.
- [ ] Perform manual installer upgrade validation if practical; otherwise document why not.
- [ ] Commit with `Improve Windows installer upgrade diagnostics`.
- [ ] Push `v0.1.6` to origin.
