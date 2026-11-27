/**
 * Interactive platform selector, OS auto-detection, theme toggle, and clipboard helpers
 * for the Aethroxis cross-platform download website.
 */

const OS_ICONS = {
  windows: `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M3 5.5L10.5 4.4V11.5H3V5.5ZM11.5 4.2L21 2.8V11.5H11.5V4.2ZM3 12.5H10.5V19.6L3 18.5V12.5ZM11.5 12.5H21V21.2L11.5 19.8V12.5Z"/></svg>`,
  macos: `<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M16.52 12.74c-.02-2.25 1.84-3.33 1.92-3.38-1.05-1.53-2.68-1.74-3.25-1.77-1.37-.14-2.7.82-3.4.82-.71 0-1.79-.8-2.95-.78-1.5.02-2.9.88-3.67 2.23-1.58 2.74-.4 6.79 1.12 8.99.75 1.09 1.63 2.31 2.79 2.26 1.13-.04 1.56-.72 2.92-.72s1.75.72 2.93.7c1.21-.02 1.98-1.1 2.71-2.19.87-1.26 1.22-2.49 1.24-2.55-.03-.01-2.34-.9-2.36-3.41zM14.29 6.13c.61-.75 1.03-1.79.91-2.83-.89.04-1.99.6-2.62 1.34-.56.65-1.06 1.72-.93 2.73 1 .08 2.02-.5 2.64-1.24z"/></svg>`,
  linux: `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M7 20c0-3.5 2.2-6 5-6s5 2.5 5 6"/><circle cx="10.5" cy="7.5" r="0.6" fill="currentColor"/><circle cx="13.5" cy="7.5" r="0.6" fill="currentColor"/></svg>`,
}

const CHECK_ICON = `<svg viewBox="0 0 20 20" width="16" height="16" fill="currentColor"><path fill-rule="evenodd" d="M16.704 5.29a1 1 0 0 1 .006 1.414l-7.25 7.3a1 1 0 0 1-1.42 0l-3.75-3.75a1 1 0 1 1 1.414-1.414L8.75 11.88l6.543-6.584a1 1 0 0 1 1.41-.006z" clip-rule="evenodd"/></svg>`

const PLATFORMS = {
  windows: {
    name: 'Windows',
    heroLabel: 'Download for Windows (x64)',
    heroMeta: 'Installer: Aethroxis Setup (.exe · NSIS)',
    title: 'Aethroxis for Windows',
    subtitle: 'Windows 10 & 11 (64-bit) · User-level NSIS Installer (.exe)',
    shellName: 'PowerShell (Windows)',
    downloadText: 'Download Windows Installer (.exe)',
    note: 'Installs per-user without admin UAC elevation; supports tray & differential auto-updates.',
    arches: [
      {
        id: 'win-x64',
        label: 'x64 Installer (.exe)',
        command: `# Package & launch Windows Desktop from source:\npnpm run build\npnpm --filter @deepseek-ai/dsh-desktop run package:win:x64:unsigned\n\n# Or run immediately on this machine:\npnpm run dev:desktop`,
      },
      {
        id: 'win-cli',
        label: 'CLI / Web Mode',
        command: `# Run the web workspace locally in your browser:\npnpm run dev:web\n\n# Or execute a headless task via CLI:\npnpm dsh --profile headless "Inspect repository"`,
      },
    ],
    features: [
      'No Administrator prompt (per-user AppData installation)',
      'Native Windows custom caption titlebar & system tray',
      'Bundled primary runtime with Node & pnpm isolation',
    ],
  },
  macos: {
    name: 'macOS',
    heroLabel: 'Download for macOS',
    heroMeta: 'Disk Image: Aethroxis (.dmg · Apple Silicon & Intel)',
    title: 'Aethroxis for macOS',
    subtitle: 'macOS 13 Ventura or newer · Universal / Apple Silicon & Intel (.dmg)',
    shellName: 'Zsh / Terminal (macOS)',
    downloadText: 'Download macOS Disk Image (.dmg)',
    note: 'Includes hardened runtime entitlements, ULMO disk image compression, and vibrant sidebar.',
    arches: [
      {
        id: 'mac-arm64',
        label: 'Apple Silicon (arm64 · .dmg)',
        command: `# Build Apple Silicon (M1–M4) .dmg package:\npnpm run build\npnpm --filter @deepseek-ai/dsh-desktop run package:mac:arm64:unsigned\n\n# Or launch development app directly:\npnpm run dev:desktop`,
      },
      {
        id: 'mac-x64',
        label: 'Intel (x64 · .dmg)',
        command: `# Build Intel Mac (x64) .dmg package:\npnpm run build\npnpm --filter @deepseek-ai/dsh-desktop run package:mac:x64:unsigned\n\n# Or launch development app directly:\npnpm run dev:desktop`,
      },
    ],
    features: [
      'Apple Silicon (M1/M2/M3/M4) native & Intel x64 support',
      'Translucent macOS vibrancy sidebar with hiddenInset traffic lights',
      'Native Cmd shortcuts & Sparkle-compatible update feed',
    ],
  },
  linux: {
    name: 'Linux',
    heroLabel: 'Download for Linux (.AppImage)',
    heroMeta: 'Portable Binary: Aethroxis (.AppImage · x64)',
    title: 'Aethroxis for Linux',
    subtitle: 'Ubuntu 22.04+, Debian, Fedora, Arch · Portable AppImage',
    shellName: 'Bash (Linux)',
    downloadText: 'Download Linux AppImage',
    note: 'Mark executable once with chmod +x and run cleanly with Landlock/bubblewrap sandbox support.',
    arches: [
      {
        id: 'linux-appimage',
        label: 'x64 AppImage',
        command: `# Run downloaded AppImage:\nchmod +x deepseek-harness-0.2.1-rc.2-linux-x64.AppImage\n./deepseek-harness-0.2.1-rc.2-linux-x64.AppImage\n\n# Or launch Web / Desktop directly from source:\npnpm run dev:desktop`,
      },
      {
        id: 'linux-web',
        label: 'Headless / Web UI',
        command: `# Start local Web server on Linux (port 3080):\npnpm run dev:web\n\n# Or run CLI directly:\npnpm dsh --profile headless "Run test suite"`,
      },
    ],
    features: [
      'Zero root install required — portable single-file AppImage',
      'X11 & Wayland Electron desktop shell compatibility',
      'Native Linux Landlock process confinement for agent shell tools',
    ],
  },
}

let activeOs = detectUserOs()
let activeArchIndex = 0

function detectUserOs() {
  const ua = `${navigator.userAgentData?.platform ?? ''} ${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`.toLowerCase()
  if (ua.includes('mac') || ua.includes('darwin')) return 'macos'
  if (ua.includes('linux') && !ua.includes('android')) return 'linux'
  return 'windows'
}

function showToast(message) {
  const toast = document.getElementById('toast')
  if (!toast) return
  toast.textContent = message
  toast.classList.add('visible')
  clearTimeout(showToast.timer)
  showToast.timer = setTimeout(() => toast.classList.remove('visible'), 2000)
}

function copyText(text, notice) {
  if (!navigator.clipboard) {
    showToast('Clipboard unavailable in this browser context')
    return
  }
  navigator.clipboard.writeText(text).then(
    () => showToast(notice ?? 'Copied to clipboard'),
    () => showToast('Could not copy to clipboard'),
  )
}

function renderPlatform(osKey, archIndex = 0) {
  const spec = PLATFORMS[osKey]
  activeOs = osKey
  activeArchIndex = Math.min(archIndex, spec.arches.length - 1)
  const arch = spec.arches[activeArchIndex]

  document.querySelectorAll('.os-tab').forEach((tab) => {
    const isActive = tab.dataset.os === osKey
    tab.classList.toggle('active', isActive)
    tab.setAttribute('aria-selected', String(isActive))
  })

  document.getElementById('panel-os-icon').innerHTML = OS_ICONS[osKey]
  document.getElementById('panel-os-title').textContent = spec.title
  document.getElementById('panel-os-subtitle').textContent = spec.subtitle
  document.getElementById('panel-download-text').textContent = spec.downloadText
  document.getElementById('terminal-shell-name').textContent = spec.shellName
  document.getElementById('terminal-command-code').textContent = arch.command
  document.getElementById('terminal-note-text').textContent = spec.note

  const archContainer = document.getElementById('panel-arch-pills')
  archContainer.innerHTML = ''
  spec.arches.forEach((item, index) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `arch-pill${index === activeArchIndex ? ' active' : ''}`
    btn.textContent = item.label
    btn.addEventListener('click', () => renderPlatform(osKey, index))
    archContainer.append(btn)
  })

  const checklist = document.getElementById('panel-checklist')
  checklist.innerHTML = spec.features
    .map(feature => `<li>${CHECK_ICON}<span>${feature}</span></li>`)
    .join('')
}

function initHeroCta() {
  const detected = PLATFORMS[activeOs]
  document.getElementById('hero-os-icon').innerHTML = OS_ICONS[activeOs]
  document.getElementById('hero-download-label').textContent = detected.heroLabel
  document.getElementById('hero-package-detail').textContent = detected.heroMeta
}

function initTheme() {
  const saved = localStorage.getItem('aethroxis-site-theme')
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const initial = saved ?? (prefersDark ? 'dark' : 'light')
  applyTheme(initial)

  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
    applyTheme(next)
    localStorage.setItem('aethroxis-site-theme', next)
  })
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme
  const icon = document.getElementById('theme-icon')
  if (!icon) return
  icon.innerHTML = theme === 'dark'
    ? '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>'
    : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>'
}

function initEvents() {
  document.querySelectorAll('.os-tab').forEach((tab) => {
    tab.addEventListener('click', () => renderPlatform(tab.dataset.os, 0))
  })

  document.getElementById('terminal-copy-btn')?.addEventListener('click', () => {
    const text = document.getElementById('terminal-command-code')?.textContent ?? ''
    copyText(text, 'Commands copied to clipboard')
  })

  document.getElementById('copy-command-btn')?.addEventListener('click', () => {
    const text = document.getElementById('terminal-command-code')?.textContent ?? ''
    copyText(text, 'Install command copied')
  })

  document.querySelectorAll('[data-copy-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.copyTarget)
      if (target) copyText(target.textContent ?? '', 'Source build script copied')
    })
  })

  document.querySelectorAll('.swatch[data-copy]').forEach((swatch) => {
    swatch.addEventListener('click', () => {
      copyText(swatch.dataset.copy, `Token ${swatch.dataset.copy} copied`)
    })
  })
}

initTheme()
initHeroCta()
renderPlatform(activeOs, 0)
initEvents()
