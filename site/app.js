const OS_SVG = {
  windows: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M3 5.5L10.5 4.4V11.5H3V5.5ZM11.5 4.2L21 2.8V11.5H11.5V4.2ZM3 12.5H10.5V19.6L3 18.5V12.5ZM11.5 12.5H21V21.2L11.5 19.8V12.5Z"/></svg>',
  macos: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M16.37 12.64c-.02-2.16 1.76-3.2 1.84-3.25-1-1.46-2.56-1.66-3.11-1.69-1.31-.14-2.58.78-3.25.78-.68 0-1.7-.76-2.8-.74-1.43.02-2.76.84-3.49 2.11-1.5 2.6-.38 6.44 1.07 8.54.71 1.03 1.56 2.18 2.67 2.14 1.08-.04 1.49-.7 2.79-.7 1.3 0 1.67.7 2.8.67 1.16-.02 1.89-1.05 2.59-2.08.82-1.2 1.15-2.36 1.17-2.42-.03-.01-2.25-.86-2.28-3.36zM14.23 6.32c.59-.72.99-1.72.88-2.72-.85.04-1.88.57-2.49 1.28-.54.63-1.02 1.65-.89 2.63.95.07 1.92-.48 2.5-1.19z"/></svg>',
  linux: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><polyline points="8 10 11 13 8 16"/><line x1="13" y1="16" x2="17" y2="16"/></svg>',
}

let toastTimer = null
let activeCatalog = {}
let selectedMacArch = 'arm64'

function showToast(message) {
  const el = document.getElementById('toast')
  if (!el) return
  el.textContent = message
  el.classList.add('visible')
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    el.classList.remove('visible')
  }, 2600)
}

function detectUserOs() {
  const uaData = 'userAgentData' in navigator ? navigator.userAgentData : null
  const hint = `${uaData?.platform ?? ''} ${navigator.platform ?? ''} ${navigator.userAgent ?? ''}`.toLowerCase()
  if (hint.includes('mac') || hint.includes('darwin')) return 'macos'
  if (hint.includes('linux') || hint.includes('x11')) return 'linux'
  return 'windows'
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme
  try {
    localStorage.setItem('aethroxis-site-theme', theme)
  } catch { /* ignore */ }
}

function initTheme() {
  let saved = null
  try {
    saved = localStorage.getItem('aethroxis-site-theme')
  } catch { /* ignore */ }
  const preferred = saved ?? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
  applyTheme(preferred)

  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'
    applyTheme(next)
  })
}

function wireDownloadLink(anchor, item, fallbackLabel) {
  if (!anchor) return
  if (!item) {
    anchor.removeAttribute('download')
    anchor.href = '#platforms'
    if (fallbackLabel) {
      const span = anchor.querySelector('span')
      if (span) span.textContent = fallbackLabel
    }
    return
  }
  anchor.href = item.url
  anchor.setAttribute('download', item.filename)
  anchor.onclick = () => {
    showToast(`Downloading ${item.filename}...`)
  }
}

function wireChecksumButton(button, item) {
  if (!button) return
  if (!item) {
    button.disabled = true
    button.textContent = 'Unavailable'
    return
  }
  button.disabled = false
  button.textContent = `SHA-256: ${item.sha256.slice(0, 8)}…`
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(item.sha256)
      showToast(`Copied SHA-256 for ${item.filename}`)
    } catch {
      showToast(item.sha256)
    }
  }
}

function renderCatalog() {
  const userOs = detectUserOs()
  const winItem = activeCatalog['win-x64'] ?? null
  const macItem = activeCatalog[`mac-${selectedMacArch}`] ?? activeCatalog['mac-arm64'] ?? activeCatalog['mac-x64'] ?? null
  const linuxItem = activeCatalog['linux-x64'] ?? null

  // Windows card
  wireDownloadLink(document.getElementById('dl-win'), winItem)
  const dlWinLabel = document.querySelector('#dl-win span')
  if (dlWinLabel && winItem) dlWinLabel.textContent = `Download Installer (${winItem.ext})`
  const metaWin = document.getElementById('meta-win')
  if (metaWin) metaWin.textContent = winItem ? `${winItem.filename} · ${formatBytes(winItem.size)}` : 'Run npm build to generate .exe'
  wireChecksumButton(document.getElementById('sha-win'), winItem)

  // macOS card
  wireDownloadLink(document.getElementById('dl-mac'), macItem)
  const dlMacLabel = document.getElementById('dl-mac-label')
  if (dlMacLabel && macItem) {
    dlMacLabel.textContent = macItem.kind === 'native-installer'
      ? `Download macOS (${macItem.ext})`
      : `Download macOS Setup (${macItem.ext})`
  }
  const metaMac = document.getElementById('meta-mac')
  if (metaMac) metaMac.textContent = macItem ? `${macItem.filename} · ${formatBytes(macItem.size)}` : 'Unavailable'
  wireChecksumButton(document.getElementById('sha-mac'), macItem)

  // Linux card
  wireDownloadLink(document.getElementById('dl-linux'), linuxItem)
  const dlLinuxLabel = document.getElementById('dl-linux-label')
  if (dlLinuxLabel && linuxItem) {
    dlLinuxLabel.textContent = linuxItem.kind === 'native-installer'
      ? `Download AppImage (${linuxItem.ext})`
      : `Download Linux Bundle (${linuxItem.ext})`
  }
  const metaLinux = document.getElementById('meta-linux')
  if (metaLinux) metaLinux.textContent = linuxItem ? `${linuxItem.filename} · ${formatBytes(linuxItem.size)}` : 'Unavailable'
  wireChecksumButton(document.getElementById('sha-linux'), linuxItem)

  // Highlight user's OS card
  document.querySelectorAll('.os-card').forEach((card) => {
    const isMatch = card.dataset.os === userOs
    card.classList.toggle('recommended', isMatch)
    const badge = card.querySelector('[data-badge-for]')
    if (badge) badge.hidden = !isMatch
  })

  // Primary Hero + Navbar Download CTAs
  const primary = userOs === 'macos' ? macItem : userOs === 'linux' ? linuxItem : winItem
  const osNames = {
    windows: 'Download for Windows (x64)',
    macos: `Download for macOS (${selectedMacArch})`,
    linux: 'Download for Linux (x64)',
  }
  const heroIcon = document.getElementById('hero-os-icon')
  if (heroIcon) heroIcon.innerHTML = OS_SVG[userOs]
  const heroLabel = document.getElementById('hero-download-label')
  if (heroLabel) heroLabel.textContent = osNames[userOs]

  const heroBtn = document.getElementById('hero-download-btn')
  const navBtn = document.getElementById('nav-download-btn')
  wireDownloadLink(heroBtn, primary)
  wireDownloadLink(navBtn, primary)

  const heroFileName = document.getElementById('hero-file-name')
  const heroFileSize = document.getElementById('hero-file-size')
  if (heroFileName) {
    heroFileName.innerHTML = primary ? `<code>${primary.filename}</code>` : '<code>No local artifact found</code>'
  }
  if (heroFileSize) {
    heroFileSize.textContent = primary ? `${formatBytes(primary.size)} · Direct local download` : ''
  }
}

async function loadInstallers() {
  try {
    const res = await fetch('/api/installers', { cache: 'no-store' })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const data = await res.json()
    activeCatalog = data.installers ?? {}
    const versionEl = document.getElementById('nav-version')
    if (versionEl && data.version) versionEl.textContent = `v${data.version}`
  } catch {
    showToast('Could not load installer catalog from server.')
  }
  renderCatalog()
}

function initMacArchSwitch() {
  document.querySelectorAll('[data-mac-arch]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedMacArch = btn.dataset.macArch ?? 'arm64'
      document.querySelectorAll('[data-mac-arch]').forEach((b) => {
        b.classList.toggle('active', b === btn)
      })
      renderCatalog()
    })
  })
}

initTheme()
initMacArchSwitch()
loadInstallers()
