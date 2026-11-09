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

  const upiSvg = `<svg data-dsh-logo="upi" viewBox="0 0 76 28" width="68" height="24" style="height: 24px; width: 68px; min-width: 68px; max-height: 24px; flex-shrink: 0; vertical-align: middle; display: inline-block; margin-right: 10px;" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="76" height="28" rx="4" fill="#ffffff" stroke="#d1d5db" stroke-width="1"/>
    <path d="M14 6L6 22H13L19 10L14 6Z" fill="#097939"/>
    <path d="M22 6L14 22H21L27 10L22 6Z" fill="#ED752E"/>
    <text x="30" y="20" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="900" font-size="15" fill="#2E3192" letter-spacing="0.5">UPI</text>
  </svg>`

  const rupaySvg = `<svg data-dsh-logo="rupay" viewBox="0 0 84 28" width="76" height="24" style="height: 24px; width: 76px; min-width: 76px; max-height: 24px; flex-shrink: 0; vertical-align: middle; display: inline-block; margin-right: 10px;" fill="none" xmlns="http://www.w3.org/2000/svg">
    <rect width="84" height="28" rx="4" fill="#ffffff" stroke="#d1d5db" stroke-width="1"/>
    <path d="M8 6H16L23 22H15L8 6Z" fill="#0079C1"/>
    <path d="M17 6H25L32 22H24L17 6Z" fill="#F37023"/>
    <text x="34" y="20" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-weight="900" font-size="14.5" fill="#002D62" font-style="italic" letter-spacing="0.5">RuPay</text>
  </svg>`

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

        // Payment gateway texts (QR codes, instructions, modals, and card labels)
        if (updated.includes('支付宝扫码')) updated = updated.replace(/支付宝扫码/g, 'UPI (Google Pay / PhonePe / Paytm) 扫码')
        if (updated.includes('微信扫码') || updated.includes('微信支付扫码')) updated = updated.replace(/微信(支付)?扫码/g, 'RuPay / Net Banking 扫码')
        if (updated.includes('请使用支付宝')) updated = updated.replace(/请使用支付宝/g, 'Use any UPI app (Google Pay, PhonePe, Paytm, BHIM)')
        if (updated.includes('请使用微信支付') || updated.includes('请使用微信')) updated = updated.replace(/请使用微信(支付)?/g, 'Use RuPay / Net Banking / Cards')
        if (updated.includes('支付宝')) updated = updated.replace(/支付宝/g, 'UPI')
        if (/alipay/i.test(updated)) updated = updated.replace(/alipay/gi, '/ Google Pay • PhonePe • Paytm • BHIM')
        if (updated.includes('微信支付')) updated = updated.replace(/微信支付/g, 'RuPay')
        if (updated.includes('微信')) updated = updated.replace(/微信/g, 'RuPay')
        if (/wechat(\s*pay)?/i.test(updated)) updated = updated.replace(/wechat(\s*pay)?/gi, '/ Debit or Credit Card • Net Banking')

        // Dollar-to-INR conversions for standalone amount texts (e.g. Total, Summary, QR dialog)
        if (/(?:[₹¥\uFFE5])\s*10(?:\.00)?(?!\d)/.test(updated)) updated = updated.replace(/(?:[₹¥\uFFE5])\s*10(\.00)?(?!\d)/g, '\u20B9175$1')
        if (/(?:[₹¥\uFFE5])\s*20(?:\.00)?(?!\d)/.test(updated)) updated = updated.replace(/(?:[₹¥\uFFE5])\s*20(\.00)?(?!\d)/g, '\u20B9435$1')
        if (/(?:[₹¥\uFFE5])\s*50(?:\.00)?(?!\d)/.test(updated)) updated = updated.replace(/(?:[₹¥\uFFE5])\s*50(\.00)?(?!\d)/g, '\u20B9870$1')
        if (/(?:[₹¥\uFFE5])\s*100(?:\.00)?(?!\d)/.test(updated)) updated = updated.replace(/(?:[₹¥\uFFE5])\s*100(\.00)?(?!\d)/g, '\u20B91,740$1')
        if (/(?:[₹¥\uFFE5])\s*300(?:\.00)?(?!\d)/.test(updated)) updated = updated.replace(/(?:[₹¥\uFFE5])\s*300(\.00)?(?!\d)/g, '\u20B94,350$1')
        if (/(?:[₹¥\uFFE5])\s*500(?:\.00)?(?!\d)/.test(updated)) updated = updated.replace(/(?:[₹¥\uFFE5])\s*500(\.00)?(?!\d)/g, '\u20B98,700$1')

        // General currency symbol replacement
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

      // Transform Amount preset buttons to reflect actual Dollar-to-Rupee conversion
      // Dollar tiers: $2 -> ₹175, $5 -> ₹435, $10 -> ₹870, $20 -> ₹1,740, $50 -> ₹4,350, $100 -> ₹8,700, $500 -> ₹43,500
      const customBtn = Array.from(document.querySelectorAll('button, div, [role="button"]')).find(
        el => el.textContent?.trim() === 'Custom' && el.parentElement,
      ) as HTMLElement | undefined

      if (customBtn && customBtn.parentElement) {
        const container = customBtn.parentElement
        const hasDollar = container.textContent?.includes('$')
        if (!hasDollar) {
          const inrValues = ['₹175', '₹435', '₹870', '₹1,740', '₹4,350', '₹8,700']
          const buttons = Array.from(container.children).filter((el) => {
            const t = el.textContent?.trim()
            return t !== 'Custom' && t !== 'Pricing' && !el.hasAttribute('data-dsh-inr-extra')
          }) as HTMLElement[]

          buttons.forEach((btn, idx) => {
            const inrVal = inrValues[idx]
            if (inrVal !== undefined) {
              const currentVal = btn.textContent?.trim()
              if (currentVal !== inrVal) {
                const textNodes: Text[] = []
                const walk = document.createTreeWalker(btn, NodeFilter.SHOW_TEXT)
                let n: Text | null
                while ((n = walk.nextNode() as Text | null)) textNodes.push(n)
                const firstNode = textNodes[0]
                if (firstNode !== undefined) {
                  firstNode.nodeValue = inrVal
                  for (let i = 1; i < textNodes.length; i++) {
                    const nodeI = textNodes[i]
                    if (nodeI !== undefined) nodeI.nodeValue = ''
                  }
                } else {
                  btn.textContent = inrVal
                }
              }
            }
          })

          // Add the 7th button: ₹43,500 ($500 tier)
          const lastBtn = buttons[buttons.length - 1]
          if (buttons.length >= 6 && lastBtn !== undefined && !container.querySelector('[data-dsh-inr-extra="500"]')) {
            const btn500 = lastBtn.cloneNode(true) as HTMLElement
            btn500.setAttribute('data-dsh-inr-extra', '500')
            btn500.textContent = '₹43,500'
            btn500.classList.remove('selected', 'active', 'is-active')
            btn500.style.backgroundColor = ''
            btn500.style.color = ''
            btn500.addEventListener('click', () => {
              lastBtn.click()
            })
            customBtn.before(btn500)
          }
        } else {
          const extraBtn = container.querySelector('[data-dsh-inr-extra="500"]')
          if (extraBtn) extraBtn.remove()
        }
      }

      // Transform Payment Method cards to Indian payment systems (UPI & RuPay)
      const allCards = Array.from(document.querySelectorAll('div, label, [role="radio"]')).filter((el) => {
        const text = el.textContent || ''
        const hasUpi = (text.includes('UPI') || /alipay/i.test(text) || text.includes('支付宝'))
          && !text.includes('Payment method') && !text.includes('Top up') && text.length < 200
        const hasRupay = (text.includes('RuPay') || /wechat/i.test(text) || text.includes('微信'))
          && !text.includes('Payment method') && !text.includes('Top up') && text.length < 200
        return hasUpi || hasRupay
      }) as HTMLElement[]

      for (const card of allCards) {
        const text = card.textContent || ''
        const isUpi = (text.includes('UPI') || /alipay/i.test(text) || text.includes('支付宝'))
          && !text.includes('RuPay') && !/wechat/i.test(text) && !text.includes('微信')
        const isRupay = (text.includes('RuPay') || /wechat/i.test(text) || text.includes('微信'))
          && !text.includes('UPI') && !/alipay/i.test(text) && !text.includes('支付宝')

        if (isUpi) {
          const svgs = card.querySelectorAll('svg, img')
          for (const s of Array.from(svgs)) {
            if (!s.hasAttribute('data-dsh-logo')) {
              const wrap = document.createElement('span')
              wrap.innerHTML = upiSvg
              const rep = wrap.firstElementChild
              if (rep) s.replaceWith(rep)
            }
          }
          if (!card.querySelector('[data-dsh-logo="upi"]')) {
            const wrap = document.createElement('span')
            wrap.innerHTML = upiSvg
            const rep = wrap.firstElementChild
            if (rep) card.insertBefore(rep, card.firstChild)
          }
        } else if (isRupay) {
          const svgs = card.querySelectorAll('svg, img')
          for (const s of Array.from(svgs)) {
            if (!s.hasAttribute('data-dsh-logo')) {
              const wrap = document.createElement('span')
              wrap.innerHTML = rupaySvg
              const rep = wrap.firstElementChild
              if (rep) s.replaceWith(rep)
            }
          }
          if (!card.querySelector('[data-dsh-logo="rupay"]')) {
            const wrap = document.createElement('span')
            wrap.innerHTML = rupaySvg
            const rep = wrap.firstElementChild
            if (rep) card.insertBefore(rep, card.firstChild)
          }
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
