# Incident Lab for Windows

Open **Incident Lab.exe** on Windows with WebView2 installed. The dashboard opens on the domain library. Press Ctrl+K to focus search in a library view. Select a difficulty in the sidebar or use the level selector at narrow widths. The dashboard shortcuts open the Go scratchpad and the incident brief. Domain labs and 3 AM incidents contain 14 searchable briefs. Open **Scratchpad** for the URL shortener prompt. Write your own Go implementation and select **Export main.go** to keep a standalone copy. With Go installed, run `go run main.go` in the export directory.

The WebView2 profile under `%LOCALAPPDATA%\IncidentLab\WebView2` holds one autosaved draft. Use one window at a time. Clearing profile data removes the draft. Export before clearing it or switching machines.

Select **Open full workbench** to start the existing lab platform and open its sign-in screen in a desktop window. Use Node.js 22 or newer and Docker Desktop in Linux-container mode. The first launch builds missing runtime images and may take several minutes. The executable carries the workbench source, so you can move it out of the repository. The launcher dashboard and scratchpad also work offline without Docker.

Sign in with your existing local account. The launcher displays generated credentials if it creates a first account. The workbench uses the same Docker volumes for accounts and attempts as the stand-alone web app. AI hints use the optional OPENAI_API_KEY environment variable. Closing the desktop windows leaves the Docker services running so attempts can resume. Stop them with `node scripts/lab.mjs stop` from a source checkout.

## Build and verify

Use Windows, Node 24, npm and Go 1.26.1. From the repository root run

```powershell
npm ci
npm run desktop:build
npm run desktop:test
npm run desktop:verify
npm run desktop:start
```

The build generates the public catalog and TypeScript bindings with Wails v3.0.0 and embeds the UI in `apps/desktop/build/Incident Lab.exe`. Close the running build before replacing it. Verification launches an isolated copy with a temporary WebView2 profile and local debugging enabled only for that test.

## Windows downloads and updates

The Windows x64 executable is portable. Keep it in a folder your Windows account can write to and use the same shortcut after updates. The update icon checks GitHub at startup and every five minutes while Incident Lab is open. A dot marks a verified newer release. Choose **Install and restart** to download, verify and replace the executable in place. Drafts use the existing WebView2 profile.

After the release workflow reaches main, each successful main build publishes a GitHub Release with an executable and an Ed25519-signed manifest. The app embeds only the public verification key. The manifest binds the release number, platform, executable size and SHA-256 digest. Builds reject older releases. This release signature is separate from Windows Authenticode.

Release maintainers can initialize signing with `node scripts/desktop-release.mjs configure`. Keep the local private-key backup secure. The command stores the signing key as the `DESKTOP_RELEASE_SIGNING_KEY` GitHub Actions secret. Use the existing key across releases because installed copies trust the embedded public key. Failed replacements restore the previous executable when possible. If manual recovery is required, the previous executable and any helper error log are in the adjacent `.incident-update-*` folder.
