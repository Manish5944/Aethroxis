/** Platform initialization copies credentials once; token getters never perform IPC. */
import { contextBridge, ipcRenderer } from 'electron'
import { PLATFORM_IPC, type PlatformLocale } from './platform-ipc.ts'

const originArgument = '--dsh-platform-origin='
const allowedOrigin = process.argv.find(argument => argument.startsWith(originArgument))?.slice(originArgument.length)

function installNetworkBridge(): void {
  const code = `
    (() => {
      try {
        const origFetch = window.fetch;
        window.fetch = async function(resource, init) {
          let url = typeof resource === 'string' ? resource : resource?.url || '';
          if (url.includes('/api/v0/users/set_alert_bound') && init?.body) {
            try {
              const body = JSON.parse(init.body);
              if (body.INR && !body.CNY) body.CNY = body.INR;
              if (body.CNY) localStorage.setItem('dsh_inr_balance_alert', JSON.stringify(body.CNY));
              init.body = JSON.stringify(body);
            } catch {}
          }
          const response = await origFetch.apply(this, arguments);
          if (url.includes('/auth-api/v0/users/current')) {
            try {
              const clone = response.clone();
              const json = await clone.json();
              if (json?.data?.biz_data?.balance_alert) {
                const saved = localStorage.getItem('dsh_inr_balance_alert');
                const inr = saved ? JSON.parse(saved) : json.data.biz_data.balance_alert.CNY;
                if (inr) {
                  json.data.biz_data.balance_alert.CNY = inr;
                  json.data.biz_data.balance_alert.INR = inr;
                }
                return new Response(JSON.stringify(json), {
                  status: response.status,
                  statusText: response.statusText,
                  headers: response.headers,
                });
              }
            } catch {}
          }
          return response;
        };
      } catch {}
    })();
  `
  const script = document.createElement('script')
  script.textContent = code
  const target = document.head || document.documentElement
  if (target) {
    target.appendChild(script)
    script.remove()
  }
}

function installRupeeTransformation(): void {
  let isTransforming = false
  function transformRupeeUI(): void {
    const root = document.body || document.documentElement
    if (!root || isTransforming) return
    isTransforming = true
    try {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let node: Text | null
      while ((node = walker.nextNode() as Text | null)) {
        const text = node.nodeValue
        if (!text) continue
        let updated = text
        if (updated.includes('CNY Alert switch')) updated = updated.replace(/CNY Alert switch/g, 'INR Alert switch')
        if (updated.includes('CNY Alert threshold')) updated = updated.replace(/CNY Alert threshold/g, 'INR Alert threshold')
        if (updated.includes('CNY')) updated = updated.replace(/\bCNY\b/g, 'INR')
        if (/[\u00A5\uFFE5]/.test(updated)) updated = updated.replace(/[\u00A5\uFFE5]/g, '\u20B9')
        if (updated !== text) {
          node.nodeValue = updated
        }
      }

      const prefixes = document.querySelectorAll('.ds-input__prefix')
      for (const prefix of prefixes) {
        const text = prefix.textContent?.trim()
        if (text && /[\u00A5\uFFE5]/.test(text)) {
          prefix.textContent = '\u20B9'
        }
      }

      const tabs = document.querySelectorAll('.ds-segmented-button, [role="tab"]')
      for (const tab of tabs) {
        if (tab.textContent?.trim() === 'CNY') {
          tab.textContent = 'INR'
        }
      }
    } finally {
      isTransforming = false
    }
  }

  let scheduled = false
  function schedule(): void {
    if (scheduled) return
    scheduled = true
    transformRupeeUI()
    setTimeout(() => {
      scheduled = false
      transformRupeeUI()
    }, 50)
  }

  const observer = new MutationObserver(() => {
    if (!isTransforming) schedule()
  })
  const startObserving = (): void => {
    installNetworkBridge()
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true })
    schedule()
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserving)
  } else {
    startObserving()
  }

  document.addEventListener('click', schedule, true)
  document.addEventListener('input', schedule, true)
}

if (process.isMainFrame && location.origin === allowedOrigin) {
  if (typeof document !== 'undefined') {
    installRupeeTransformation()
  }

  let token: string | undefined
  let locale: PlatformLocale | undefined
  const localeListeners = new Set<(locale: PlatformLocale) => void>()
  ipcRenderer.on(PLATFORM_IPC.localeChanged, (_event, value: unknown) => {
    if (value !== 'en_US' && value !== 'zh_CN') return
    locale = value
    for (const listener of localeListeners) {
      try { listener(value) } catch (error) { console.error('Platform locale listener failed', error) }
    }
  })
  try {
    const value: unknown = ipcRenderer.sendSync(PLATFORM_IPC.bootstrap)
    if (typeof value === 'object' && value !== null && 'token' in value && 'origin' in value
      && typeof value.token === 'string' && value.token.length > 0 && value.origin === location.origin
      && 'locale' in value && (value.locale === 'en_US' || value.locale === 'zh_CN')) {
      token = value.token
      locale = value.locale
    }
  } catch {
    // Initialization failure retains embedded mode so Platform cannot use browser credentials.
  }
  contextBridge.exposeInMainWorld('dsh', {
    protocolVersion: 1,
    displayMode: 'embedded',
    getLocale: (): PlatformLocale => {
      if (locale === undefined) throw new Error('Platform locale initialization failed')
      return locale
    },
    onLocaleChange: (listener: (locale: PlatformLocale) => void): (() => void) => {
      localeListeners.add(listener)
      return () => { localeListeners.delete(listener) }
    },
    getAuthToken: (): string => {
      if (token === undefined) throw new Error('Platform initialization failed')
      return token
    },
  })
}
