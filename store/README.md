# Lumen in the Microsoft Store

How to make the package and submit it. For everyone else: this folder isn't needed to run or change Lumen.

| File | What it is |
|---|---|
| `AppxManifest.xml` | What Windows is told about the app |
| `identity.json` | Who it is from. The values come from Partner Center |
| `Assets/` | The icon in the sizes Windows asks for, made from `src-tauri/icons/lumen.svg` |
| `LISTING.md` | The words for the Store page |
| `out/` | What gets built. Not in Git |

## Make the package

```powershell
npm run store:package
```

It builds Lumen and writes `store/out/Lumen_<version>_x64.msix`. It isn't signed, because the Store signs it. The Store doesn't take a version that starts with 0, so Lumen 0.2.0 goes in as 1.2.0.0. Raise the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml` for every update, then run `npm install` and `cargo check --manifest-path src-tauri/Cargo.toml` so `package-lock.json` and `src-tauri/Cargo.lock` follow. Start with 0.2.0: 0.1.0 is already out, with different contents.

## Try it on your own computer

Turn on **Developer Mode** in Windows Settings, then:

```powershell
Add-AppxPackage -Register store\out\layout\AppxManifest.xml
```

Lumen is in the Start menu. To take it away again:

```powershell
Get-AppxPackage CyberSarvesh.Lumen | Remove-AppxPackage
```

## Check it before you submit

Microsoft's own checker finds problems the Store would turn the app down for. Open the **Windows App Cert Kit** from the Start menu (it comes with the Windows SDK and asks for administrator rights), choose **Validate Store App**, and pick the `.msix`.

## Submit it

1. **Make a developer account** at [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com) as an individual. It is free there, and asks for your ID and a photo of you.
2. In **Partner Center**, make a new **MSIX or PWA app** and reserve a name. "Lumen" may be taken, so have a second choice ready.
3. Open **Product identity** and copy its three values into `identity.json`, with the reserved name as `displayName`. Run `npm run store:package` again.
4. Fill in the submission. `LISTING.md` has the text. The parts that matter for Lumen:
   - **Privacy policy:** `https://github.com/CyberSarvesh/lumen/blob/main/PRIVACY.md`
   - **Generative AI:** say yes. Lumen has live AI replies.
   - **Restricted capability `runFullTrust`:** every desktop app in a package needs it. The reason to give is in `LISTING.md`.
   - **Age rating:** answer the questions as they are. The tutor's replies are written by an AI model.
   - **Notes for certification:** in `LISTING.md`. They let a tester see the whole app without a key.
5. Upload the `.msix`, add screenshots (PNG, at least 1366 by 768; the pictures in `docs/media` are a start), and submit.

The answers in the forms are declarations made in your name, so read each one yourself.

## What is different in the Store copy

- **It needs Windows 11**, which always has WebView2. On Windows 10, use the installer.
- **Data is in `Lumen` in the user's own folder**, not in AppData. Windows deletes a Store app's AppData when it is uninstalled, and that would take the learner's map with it. Someone who used the installer before has their map copied over the first time. They should close the old Lumen first: if the copy fails, the Store one starts empty.
- **AI apps** start the helper through an alias, `%LOCALAPPDATA%\Microsoft\WindowsApps\lumen-cli.exe`. The app's own folder is named after its version and changes with every update.
- Updates come from the Store.
