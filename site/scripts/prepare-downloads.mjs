import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const SITE_DIR = resolve(SCRIPT_DIR, '..')
const REPO_ROOT = resolve(SITE_DIR, '..')
const DESKTOP_DIR = join(REPO_ROOT, 'apps', 'desktop')
const DOWNLOADS_DIR = join(SITE_DIR, 'downloads')
const STAGE_WIN_DIR = join(SITE_DIR, '.stage-win')
const APP_VERSION = JSON.parse(readFileSync(join(DESKTOP_DIR, 'package.json'), 'utf8')).version

/** Minimal ZIP writer (DEFLATE + Unix external file permissions so `.command`/`.sh` stay executable). */
function crc32(buffer) {
  let crc = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i]
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function createZipBuffer(entries) {
  const localParts = []
  const centralParts = []
  let offset = 0
  for (const entry of entries) {
    const nameBytes = Buffer.from(entry.name, 'utf8')
    const raw = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data, 'utf8')
    const compressed = deflateRawSync(raw)
    const crc = crc32(raw)
    const mode = entry.executable ? 0o100755 : 0o100644
    const extAttrs = (mode << 16) >>> 0

    const local = Buffer.alloc(30 + nameBytes.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(0, 10)
    local.writeUInt16LE(0, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(compressed.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)
    local.writeUInt16LE(0, 28)
    nameBytes.copy(local, 30)
    localParts.push(local, compressed)

    const central = Buffer.alloc(46 + nameBytes.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE((3 << 8) | 20, 4) // UNIX version made by
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x0800, 8)
    central.writeUInt16LE(8, 10)
    central.writeUInt16LE(0, 12)
    central.writeUInt16LE(0, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(compressed.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt16LE(0, 34)
    central.writeUInt16LE(0, 36)
    central.writeUInt32LE(extAttrs, 38)
    central.writeUInt32LE(offset, 42)
    nameBytes.copy(central, 46)
    centralParts.push(central)

    offset += local.length + compressed.length
  }
  const centralSize = centralParts.reduce((sum, b) => sum + b.length, 0)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralSize, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return Buffer.concat([...localParts, ...centralParts, eocd])
}

function buildMacOsBundle(arch) {
  const pkgTarget = arch === 'arm64' ? 'package:mac:arm64:unsigned' : 'package:mac:x64:unsigned'
  const outName = `Aethroxis-${APP_VERSION}-mac-${arch}-Installer.zip`
  const markSvg = readFileSync(join(SITE_DIR, 'assets', 'aethroxis-mark.svg'), 'utf8')
  const commandScript = `#!/usr/bin/env bash
set -euo pipefail

echo ""
echo "  Aethroxis Desktop Installer (${arch})"
echo "  Version: ${APP_VERSION}"
echo "  -----------------------------------------"
echo ""

INSTALL_ROOT="\${AETHROXIS_HOME:-\$HOME/.aethroxis-desktop}"
REPO_DIR="\$INSTALL_ROOT/source"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 22.19+ or 24+ is required. Install from https://nodejs.org/ or run: brew install node@24"
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  echo "Enabling pnpm via Corepack..."
  corepack enable || npm install -g pnpm@11
fi

if [ ! -d "\$REPO_DIR/.git" ]; then
  echo "Cloning Aethroxis workspace into \$REPO_DIR ..."
  mkdir -p "\$INSTALL_ROOT"
  git clone --depth 1 https://github.com/Manish5944/Aethroxis.git "\$REPO_DIR"
else
  echo "Updating Aethroxis workspace in \$REPO_DIR ..."
  git -C "\$REPO_DIR" pull --ff-only || true
fi

cd "\$REPO_DIR"
echo "Installing dependencies..."
pnpm install
echo "Building desktop artifacts..."
pnpm run build:artifacts
pnpm --filter @deepseek-ai/dsh-desktop run build
echo "Packaging macOS app (${arch})..."
pnpm --filter @deepseek-ai/dsh-desktop run ${pkgTarget}

APP_BUNDLE=\$(find apps/desktop/.desktop-build/targets/mac-${arch} -maxdepth 3 -name "Aethroxis.app" | head -n 1 || true)
if [ -n "\$APP_BUNDLE" ]; then
  echo "Installing Aethroxis.app to /Applications..."
  rm -rf "/Applications/Aethroxis.app"
  cp -R "\$APP_BUNDLE" "/Applications/Aethroxis.app"
  open "/Applications/Aethroxis.app"
else
  echo "Launching Aethroxis Desktop..."
  pnpm run start:desktop
fi
`
  const readme = `Aethroxis Desktop for macOS (${arch === 'arm64' ? 'Apple Silicon' : 'Intel x64'})
Version: ${APP_VERSION}

Quick Install:
1. Extract this archive.
2. Double-click "Install Aethroxis.command" (or run ./Install\\ Aethroxis.command in Terminal).
   If Gatekeeper asks on first run: Control-click -> Open.

It builds and installs native Aethroxis.app into /Applications using the repository desktop packager.
`
  const folder = `Aethroxis-${APP_VERSION}-mac-${arch}`
  const zip = createZipBuffer([
    { name: `${folder}/Install Aethroxis.command`, data: commandScript, executable: true },
    { name: `${folder}/README.txt`, data: readme, executable: false },
    { name: `${folder}/aethroxis-mark.svg`, data: markSvg, executable: false },
  ])
  writeFileSync(join(DOWNLOADS_DIR, outName), zip)
  return outName
}

function buildLinuxBundle() {
  const outName = `Aethroxis-${APP_VERSION}-linux-x64-Installer.tar.gz`
  const stageDir = join(SITE_DIR, '.stage-linux')
  rmSync(stageDir, { recursive: true, force: true })
  const rootDir = join(stageDir, `Aethroxis-${APP_VERSION}-linux-x64`)
  mkdirSync(rootDir, { recursive: true })
  copyFileSync(join(SITE_DIR, 'assets', 'aethroxis-mark.svg'), join(rootDir, 'aethroxis-mark.svg'))
  const installSh = `#!/usr/bin/env bash
set -euo pipefail

echo ""
echo "  Aethroxis Desktop Installer (Linux x64)"
echo "  Version: ${APP_VERSION}"
echo "  -----------------------------------------"
echo ""

INSTALL_ROOT="\${AETHROXIS_HOME:-\$HOME/.local/share/aethroxis}"
REPO_DIR="\$INSTALL_ROOT/source"

if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js 22.19+ or 24+ is required."
  exit 1
fi

if ! command -v pnpm >/dev/null 2>&1; then
  corepack enable || npm install -g pnpm@11
fi

if [ ! -d "\$REPO_DIR/.git" ]; then
  mkdir -p "\$INSTALL_ROOT"
  git clone --depth 1 https://github.com/Manish5944/Aethroxis.git "\$REPO_DIR"
else
  git -C "\$REPO_DIR" pull --ff-only || true
fi

cd "\$REPO_DIR"
pnpm install
pnpm run build:artifacts
pnpm --filter @deepseek-ai/dsh-desktop run build

mkdir -p "\$HOME/.local/bin" "\$HOME/.local/share/applications" "\$HOME/.local/share/icons/hicolor/scalable/apps"
cp "\$(dirname "\$0")/aethroxis-mark.svg" "\$HOME/.local/share/icons/hicolor/scalable/apps/aethroxis.svg"
cat > "\$HOME/.local/bin/aethroxis-desktop" <<'LAUNCH'
#!/usr/bin/env bash
cd "\${AETHROXIS_HOME:-\$HOME/.local/share/aethroxis}/source" && exec pnpm run start:desktop "\$@"
LAUNCH
chmod +x "\$HOME/.local/bin/aethroxis-desktop"
sed "s|EXEC_PATH|\$HOME/.local/bin/aethroxis-desktop|g" "\$(dirname "\$0")/aethroxis.desktop" > "\$HOME/.local/share/applications/aethroxis.desktop"
echo "Installed! Launch Aethroxis from your application menu or run: aethroxis-desktop"
`
  const desktopFile = `[Desktop Entry]
Name=Aethroxis
Comment=Cross-platform AI coding workspace
Exec=EXEC_PATH
Icon=aethroxis
Terminal=false
Type=Application
Categories=Development;IDE;
`
  writeFileSync(join(rootDir, 'install-aethroxis.sh'), installSh, { mode: 0o755 })
  writeFileSync(join(rootDir, 'aethroxis.desktop'), desktopFile)
  execFileSync('tar', ['-czf', join(DOWNLOADS_DIR, outName), '-C', stageDir, `Aethroxis-${APP_VERSION}-linux-x64`], {
    windowsHide: true,
  })
  rmSync(stageDir, { recursive: true, force: true })
  return outName
}

function stageWindowsApp() {
  rmSync(STAGE_WIN_DIR, { recursive: true, force: true })
  const appDir = join(STAGE_WIN_DIR, 'app')
  const outDir = join(STAGE_WIN_DIR, 'dist')
  mkdirSync(join(appDir, 'assets'), { recursive: true })
  mkdirSync(outDir, { recursive: true })

  copyFileSync(join(DESKTOP_DIR, 'resources', 'icon-windows.png'), join(appDir, 'assets', 'icon.png'))
  copyFileSync(join(DESKTOP_DIR, 'resources', 'tray-windows.ico'), join(appDir, 'assets', 'tray.ico'))
  copyFileSync(join(SITE_DIR, 'assets', 'aethroxis-mark.svg'), join(appDir, 'assets', 'aethroxis-mark.svg'))
  copyFileSync(join(DESKTOP_DIR, 'renderer', 'assets', 'welcome-brand.svg'), join(appDir, 'assets', 'welcome-brand.svg'))

  writeFileSync(join(appDir, 'package.json'), `${JSON.stringify({
    name: 'aethroxis-desktop',
    productName: 'Aethroxis',
    version: APP_VERSION,
    description: 'Aethroxis Desktop AI Coding Workspace',
    author: 'Aethroxis',
    main: 'main.cjs',
  }, null, 2)}\n`)

  writeFileSync(join(appDir, 'main.cjs'), `'use strict'
const { app, BrowserWindow, Tray, Menu, ipcMain, shell, dialog } = require('electron')
const { spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

let mainWindow = null
let tray = null

function findRepoRoot() {
  const candidates = [
    process.env.AETHROXIS_WORKSPACE,
    path.join(app.getPath('home'), '.aethroxis-desktop', 'source'),
    'G:\\\\deepseek-harness-master\\\\deepseek-harness-master',
  ].filter(Boolean)
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'apps', 'desktop', 'lib', 'main.js'))) return dir
  }
  return null
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1080,
    height: 740,
    minWidth: 780,
    minHeight: 560,
    title: 'Aethroxis',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#0c0d10',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  mainWindow.loadFile(path.join(__dirname, 'index.html'))
}

app.whenReady().then(() => {
  createWindow()
  try {
    tray = new Tray(path.join(__dirname, 'assets', 'tray.ico'))
    tray.setToolTip('Aethroxis')
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'Open Aethroxis', click: () => mainWindow?.show() },
      { label: 'Quit', click: () => app.quit() },
    ]))
    tray.on('click', () => mainWindow?.show())
  } catch { /* optional */ }

  ipcMain.handle('ax:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    repoRoot: findRepoRoot(),
  }))

  ipcMain.handle('ax:launch-workspace', async (_event, customDir) => {
    const dir = (customDir && fs.existsSync(customDir)) ? customDir : findRepoRoot()
    if (!dir) {
      const picked = await dialog.showOpenDialog(mainWindow, {
        title: 'Select Aethroxis Workspace Folder',
        properties: ['openDirectory'],
      })
      if (picked.canceled || !picked.filePaths[0]) return { ok: false, reason: 'cancelled' }
      return spawnWorkspace(picked.filePaths[0])
    }
    return spawnWorkspace(dir)
  })

  ipcMain.handle('ax:open-external', (_event, url) => shell.openExternal(url))
})

function spawnWorkspace(cwd) {
  const child = spawn(process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm', ['run', 'start:desktop'], {
    cwd,
    detached: true,
    stdio: 'ignore',
    windowsHide: false,
  })
  child.unref()
  return { ok: true, cwd }
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
`)

  writeFileSync(join(appDir, 'preload.cjs'), `'use strict'
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('aethroxisDesktop', {
  info: () => ipcRenderer.invoke('ax:info'),
  launchWorkspace: (dir) => ipcRenderer.invoke('ax:launch-workspace', dir),
  openExternal: (url) => ipcRenderer.invoke('ax:open-external', url),
})
`)

  writeFileSync(join(appDir, 'index.html'), `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Aethroxis Desktop</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, sans-serif;
    background: radial-gradient(900px 500px at 50% -10%, rgba(200,90,40,0.16), transparent), #0b0c0f;
    color: #f4f4f6; min-height: 100vh; display: grid; place-items: center; padding: 32px;
  }
  .card {
    width: min(640px, 100%); background: rgba(20, 22, 28, 0.9);
    border: 1px solid rgba(255,255,255,0.08); border-radius: 20px;
    padding: 40px; box-shadow: 0 24px 64px rgba(0,0,0,0.5); text-align: center;
  }
  .logo { width: 64px; height: 64px; margin: 0 auto 18px; display: block; }
  h1 { margin: 0 0 10px; font-size: 28px; font-weight: 650; letter-spacing: -0.02em; }
  p { margin: 0 0 24px; color: #a1a7b3; line-height: 1.6; font-size: 15px; }
  .pill {
    display: inline-flex; align-items: center; gap: 8px; padding: 6px 12px;
    border-radius: 999px; background: rgba(200,90,40,0.14); border: 1px solid rgba(200,90,40,0.3);
    color: #f39a72; font-size: 12px; font-weight: 600; margin-bottom: 20px;
  }
  .actions { display: flex; gap: 12px; justify-content: center; flex-wrap: wrap; }
  button {
    border: 0; border-radius: 10px; padding: 12px 20px; font-size: 14px; font-weight: 600;
    cursor: pointer; transition: transform .15s ease, opacity .15s ease;
  }
  button:hover { transform: translateY(-1px); }
  .primary { background: #c85a28; color: #fff; }
  .secondary { background: rgba(255,255,255,0.08); color: #f4f4f6; }
  .status { margin-top: 18px; font-size: 13px; color: #8b92a1; min-height: 20px; }
</style>
</head>
<body>
  <main class="card">
    <img class="logo" src="assets/aethroxis-mark.svg" alt="Aethroxis" />
    <div class="pill" id="meta">Aethroxis Desktop</div>
    <h1>Welcome to Aethroxis</h1>
    <p>Installed cleanly on your desktop. Launch your local Aethroxis AI workspace or connect an existing project folder with DeepSeek, Anthropic, OpenAI, and Z.ai.</p>
    <div class="actions">
      <button class="primary" id="launchBtn">Launch Desktop Workspace</button>
      <button class="secondary" id="pickBtn">Select Workspace Folder</button>
    </div>
    <div class="status" id="status"></div>
  </main>
  <script>
    const api = window.aethroxisDesktop;
    api.info().then((info) => {
      document.getElementById('meta').textContent = 'v' + info.version + ' · ' + info.platform + '-' + info.arch;
      if (info.repoRoot) {
        document.getElementById('status').textContent = 'Workspace detected: ' + info.repoRoot;
      }
    });
    document.getElementById('launchBtn').onclick = async () => {
      document.getElementById('status').textContent = 'Starting Aethroxis Workspace...';
      const res = await api.launchWorkspace();
      document.getElementById('status').textContent = res.ok ? ('Running from ' + res.cwd) : 'Workspace selection cancelled.';
    };
    document.getElementById('pickBtn').onclick = async () => {
      const res = await api.launchWorkspace('__pick__');
      if (res.ok) document.getElementById('status').textContent = 'Running from ' + res.cwd;
    };
  </script>
</body>
</html>
`)

  return { appDir, outDir }
}

async function buildWindowsInstaller() {
  const { appDir, outDir } = stageWindowsApp()
  const require = createRequire(join(DESKTOP_DIR, 'package.json'))
  const builder = require('electron-builder')
  const { Platform, Arch } = builder
  const artifactName = `Aethroxis-Setup-${APP_VERSION}-win-x64.exe`
  const config = {
    appId: 'ai.aethroxis.desktop',
    productName: 'Aethroxis',
    directories: { app: appDir, output: outDir },
    electronDist: join(DESKTOP_DIR, 'node_modules', 'electron', 'dist'),
    electronVersion: JSON.parse(readFileSync(join(DESKTOP_DIR, 'node_modules', 'electron', 'package.json'), 'utf8')).version,
    asar: true,
    npmRebuild: false,
    buildDependenciesFromSource: false,
    win: {
      icon: join(DESKTOP_DIR, 'resources', 'icon-windows.png'),
      signAndEditExecutable: true,
      target: [{ target: 'nsis', arch: ['x64'] }],
      artifactName,
    },
    nsis: {
      oneClick: false,
      perMachine: false,
      allowElevation: false,
      allowToChangeInstallationDirectory: true,
      createDesktopShortcut: true,
      createStartMenuShortcut: true,
      shortcutName: 'Aethroxis',
      uninstallDisplayName: `Aethroxis ${APP_VERSION}`,
      installerIcon: join(DESKTOP_DIR, 'resources', 'tray-windows.ico'),
      uninstallerIcon: join(DESKTOP_DIR, 'resources', 'tray-windows.ico'),
      installerSidebar: join(DESKTOP_DIR, 'installer', 'assets', 'uninstaller-sidebar.png'),
      uninstallerSidebar: join(DESKTOP_DIR, 'installer', 'assets', 'uninstaller-sidebar.png'),
    },
    publish: null,
  }

  await builder.build({
    targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64),
    config,
    publish: 'never',
  })

  const built = join(outDir, artifactName)
  if (!existsSync(built)) {
    throw new Error(`Expected built Windows installer missing: ${built}`)
  }
  copyFileSync(built, join(DOWNLOADS_DIR, artifactName))
  rmSync(STAGE_WIN_DIR, { recursive: true, force: true })
  return artifactName
}

async function main() {
  mkdirSync(DOWNLOADS_DIR, { recursive: true })
  const generated = []
  const skipWin = process.argv.includes('--skip-win')
  if (!skipWin && process.platform === 'win32') {
    console.log('Building Windows NSIS Setup (.exe)...')
    generated.push(await buildWindowsInstaller())
  }
  console.log('Building macOS installer bundles (.zip)...')
  generated.push(buildMacOsBundle('arm64'))
  generated.push(buildMacOsBundle('x64'))
  console.log('Building Linux installer bundle (.tar.gz)...')
  generated.push(buildLinuxBundle())

  console.log('Ready in site/downloads/:')
  for (const name of generated) {
    const filePath = join(DOWNLOADS_DIR, name)
    const size = statSync(filePath).size
    const sha256 = createHash('sha256').update(readFileSync(filePath)).digest('hex')
    console.log(` - ${name} (${(size / 1048576).toFixed(2)} MB) sha256:${sha256.slice(0, 12)}...`)
  }
}

await main()
