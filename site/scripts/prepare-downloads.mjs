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

function buildPnpmCommand(args) {
  return process.platform === 'win32'
    ? { file: 'cmd.exe', args: ['/d', '/s', '/c', 'pnpm', ...args] }
    : { file: 'pnpm', args: [...args] }
}

function runCommand(command, args, cwd, env = process.env) {
  execFileSync(command, args, {
    cwd,
    env,
    stdio: 'inherit',
    windowsHide: true,
  })
}

function runPnpmSync(args, cwd = REPO_ROOT, env = process.env) {
  const { file, args: fullArgs } = buildPnpmCommand(args)
  runCommand(file, fullArgs, cwd, env)
}

async function prepareRealWin64DesktopPayload(forceRebuild) {
  const targetDir = join(DESKTOP_DIR, '.desktop-build', 'targets', 'win-x64')
  const runtimeDir = join(targetDir, 'runtime')
  const dshDir = join(targetDir, 'dsh')
  const electronDir = join(targetDir, 'electron')
  const packedDsh = join(targetDir, 'packed', 'dsh')
  const packedVendor = join(targetDir, 'packed', 'vendor')
  const packedLandlock = join(targetDir, 'packed', 'landlock')

  const isPrepared =
    existsSync(join(runtimeDir, 'versions.json')) &&
    existsSync(join(runtimeDir, 'bin')) &&
    existsSync(join(runtimeDir, 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs')) &&
    existsSync(join(dshDir, 'desktop-runtime.json')) &&
    existsSync(join(dshDir, 'node_modules', '@deepseek-ai', 'dsh-desktop-host', 'lib', 'index.js')) &&
    existsSync(join(electronDir, 'electron.exe'))

  if (isPrepared && !forceRebuild) {
    console.log('Reusing prepared win-x64 desktop runtime & dsh payload (pass --rebuild to regenerate)...')
    return { targetDir, runtimeDir, dshDir, electronDir }
  }

  const targetEnv = {
    ...process.env,
    DSH_DESKTOP_TARGET_PLATFORM: 'win32',
    DSH_DESKTOP_TARGET_ARCH: 'x64',
    DSH_DESKTOP_UNSIGNED: '1',
  }

  if (!existsSync(join(DESKTOP_DIR, 'lib', 'main.js')) || forceRebuild) {
    console.log('Running official repository build (--profile official)...')
    runPnpmSync(['run', 'build:official'], REPO_ROOT, targetEnv)
  }

  const packageSetJson = join(targetDir, 'package-set', 'desktop-package-set.json')
  const hasRuntime =
    existsSync(join(runtimeDir, 'versions.json')) &&
    existsSync(join(runtimeDir, 'bin')) &&
    existsSync(join(runtimeDir, 'primary-runtime', 'dependencies', 'pnpm', 'bin', 'pnpm.mjs')) &&
    existsSync(join(electronDir, 'electron.exe'))
  const hasPackageSet = existsSync(packageSetJson)

  if (!hasPackageSet || forceRebuild) {
    console.log('Packing workspace packages for desktop runtime closure...')
    rmSync(packedDsh, { recursive: true, force: true })
    rmSync(packedVendor, { recursive: true, force: true })
    rmSync(packedLandlock, { recursive: true, force: true })
    mkdirSync(packedDsh, { recursive: true })
    mkdirSync(packedVendor, { recursive: true })
    mkdirSync(packedLandlock, { recursive: true })

    runPnpmSync(['run', 'release:pack', '--family', 'dsh', '--out', packedDsh], REPO_ROOT, targetEnv)
    runPnpmSync(['--dir', 'apps/desktop-host', 'pack', '--pack-destination', packedDsh], REPO_ROOT, targetEnv)
    runPnpmSync(['run', 'release:pack', '--family', 'vendor', '--out', packedVendor], REPO_ROOT, targetEnv)
    runPnpmSync(['--dir', 'native/system', 'run', 'build:ts'], REPO_ROOT, targetEnv)
    runPnpmSync(['--dir', 'native/system/packages/entry', 'pack', '--pack-destination', packedLandlock], REPO_ROOT, targetEnv)
  }

  if (!hasRuntime || forceRebuild) {
    console.log('Preparing desktop target runtime (Electron + primary-runtime + CLI)...')
    runPnpmSync(['run', 'prepare:runtime'], DESKTOP_DIR, targetEnv)
  }

  if (!hasPackageSet || forceRebuild) {
    console.log('Preparing desktop package-set closure...')
    runPnpmSync(['run', 'prepare:packages'], DESKTOP_DIR, targetEnv)
  }

  console.log('Materializing verified production dsh runtime...')
  runPnpmSync(['run', 'prepare:dsh'], DESKTOP_DIR, targetEnv)

  return { targetDir, runtimeDir, dshDir, electronDir }
}

async function buildWindowsInstaller() {
  const forceRebuild = process.argv.includes('--rebuild')
  const { runtimeDir, dshDir, electronDir } = await prepareRealWin64DesktopPayload(forceRebuild)

  rmSync(STAGE_WIN_DIR, { recursive: true, force: true })
  mkdirSync(STAGE_WIN_DIR, { recursive: true })

  const { officePackageDirectories } = await import('../../scripts/libreoffice-packages.mjs')
  const { prepareWindowsAsarUnpack, verifyWindowsAsarUnpack } = await import('../../apps/desktop/scripts/windows-asar-unpack.mjs')
  const { verifyDesktopRuntime } = await import('../../apps/desktop/lib/types/runtime-tree.js')

  const require = createRequire(join(DESKTOP_DIR, 'package.json'))
  const builder = require('electron-builder')
  const { Platform, Arch } = builder
  const artifactName = `Aethroxis-Setup-${APP_VERSION}-win-x64.exe`
  const unpack = [
    '**/*.{node,dylib,dll,so,exe}',
    '**/*.so.*',
    '**/spawn-helper',
    '**/@vscode/ripgrep-*/bin/rg',
    '**/node_modules/@deepseek-ai/libreoffice-kit-win32-x64/**/*',
  ]

  let windowsCode = []
  const config = {
    appId: 'ai.aethroxis.desktop',
    productName: 'Aethroxis',
    protocols: [{ name: 'Aethroxis', schemes: ['dsh'] }],
    extraMetadata: {
      name: 'aethroxis-desktop',
      description: 'Aethroxis AI Coding Workspace',
      dshDesktopAppId: 'ai.aethroxis.desktop',
      dshDesktopUpdateChannel: 'nightly',
    },
    directories: { app: DESKTOP_DIR, output: STAGE_WIN_DIR },
    electronDist: electronDir,
    electronVersion: JSON.parse(readFileSync(join(DESKTOP_DIR, 'node_modules', 'electron', 'package.json'), 'utf8')).version,
    electronFuses: { runAsNode: true },
    asar: true,
    asarUnpack: unpack,
    npmRebuild: false,
    buildDependenciesFromSource: false,
    files: [
      'lib/main.js',
      'lib/welcome/**/*',
      'lib/preload-app.cjs',
      'lib/preload-mandatory.cjs',
      'lib/preload-platform-account.cjs',
      'lib/preload-update-dialog.cjs',
      'lib/preload-welcome.cjs',
      'renderer/**/*',
      'package.json',
      '!node_modules/**/*.{js,cjs,mjs,ts,cts,mts,css}.map',
      '!node_modules/**/*.tsbuildinfo',
      { from: dshDir, to: 'dsh', filter: ['**/*'] },
      { from: join(dshDir, 'node_modules'), to: 'dsh/node_modules', filter: ['**/*'] },
    ],
    extraResources: [
      { from: runtimeDir, to: 'runtime' },
      { from: join(DESKTOP_DIR, 'resources', 'icon-windows.png'), to: 'icon.png' },
      { from: join(DESKTOP_DIR, 'resources', 'tray-windows.ico'), to: 'tray.ico' },
    ],
    beforePack: async (context) => {
      const office = await officePackageDirectories(dshDir, { platform: 'win32', arch: 'x64' })
      const patterns = office.map((directory) => `**/${directory.slice(dshDir.length + 1).replace(/\\/g, '/')}/**/*`)
      const existing = context.packager.config.asarUnpack ?? []
      context.packager.config.asarUnpack = [...(typeof existing === 'string' ? [existing] : existing), ...patterns]
      windowsCode = await prepareWindowsAsarUnpack(context, dshDir)
    },
    afterPack: async (context) => {
      const resourcesDir = context.packager.getResourcesDir(context.appOutDir)
      await verifyDesktopRuntime(dshDir, APP_VERSION, { platform: 'win32', arch: 'x64' })
      await verifyWindowsAsarUnpack(dshDir, resourcesDir, windowsCode)
    },
    win: {
      icon: join(DESKTOP_DIR, 'resources', 'icon-windows.png'),
      signAndEditExecutable: true,
      forceCodeSigning: false,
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
    detectUpdateChannel: false,
    publish: null,
  }

  await builder.build({
    targets: Platform.WINDOWS.createTarget(['nsis'], Arch.x64),
    config,
    publish: 'never',
  })

  const built = join(STAGE_WIN_DIR, artifactName)
  if (!existsSync(built)) {
    throw new Error(`Expected built Windows installer missing: ${built}`)
  }
  copyFileSync(built, join(DOWNLOADS_DIR, artifactName))
  if (!process.argv.includes('--keep-stage')) {
    rmSync(STAGE_WIN_DIR, { recursive: true, force: true })
  }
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
