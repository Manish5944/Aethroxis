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

  const upiSvg = `<svg viewBox="0 0 100 50" style="height: 18px; width: auto;" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M38 6L16 44H29L45 14L38 6Z" fill="#097939"/>
    <path d="M50 6L28 44H41L57 14L50 6Z" fill="#ED752E"/>
    <text x="60" y="36" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="28" fill="#2E3192">UPI</text>
  </svg>`

  const rupaySvg = `<svg viewBox="0 0 100 40" style="height: 18px; width: auto;" fill="none" xmlns="http://www.w3.org/2000/svg">
    <path d="M10 8H20L28 32H18L10 8Z" fill="#0079C1"/>
    <path d="M22 8H32L40 32H30L22 8Z" fill="#F37023"/>
    <text x="44" y="28" font-family="system-ui, -apple-system, sans-serif" font-weight="900" font-size="22" fill="#002D62">RuPay</text>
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

        // Payment gateway texts (QR codes, instructions, modals)
        if (updated.includes('支付宝扫码')) updated = updated.replace(/支付宝扫码/g, 'UPI (Google Pay / PhonePe / Paytm) 扫码')
        if (updated.includes('微信扫码') || updated.includes('微信支付扫码')) updated = updated.replace(/微信(支付)?扫码/g, 'RuPay / Net Banking 扫码')
        if (updated.includes('请使用支付宝')) updated = updated.replace(/请使用支付宝/g, 'Use any UPI app (Google Pay, PhonePe, Paytm, BHIM)')
        if (updated.includes('请使用微信支付') || updated.includes('请使用微信')) updated = updated.replace(/请使用微信(支付)?/g, 'Use RuPay / Net Banking / UPI')
        if (updated.includes('Alipay')) updated = updated.replace(/\bAlipay\b/gi, 'UPI')
        if (updated.includes('WeChat Pay') || updated.includes('WeChat')) updated = updated.replace(/\bWeChat(\s*Pay)?\b/gi, 'RuPay / Net Banking')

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
      const allDivs = Array.from(document.querySelectorAll('div, label, [role="radio"]')) as HTMLElement[]
      let alipayCard: HTMLElement | null = null
      let wechatCard: HTMLElement | null = null

      for (const card of allDivs) {
        if (card.hasAttribute('data-dsh-payment') && card.getAttribute('data-dsh-payment') === 'upi') {
          alipayCard = card
        } else if (card.hasAttribute('data-dsh-payment') && card.getAttribute('data-dsh-payment') === 'rupay') {
          wechatCard = card
        } else {
          const cardText = card.textContent || ''
          if (!alipayCard && (cardText.includes('ALIPAY') || cardText.includes('支付宝'))
            && !cardText.includes('WeChat') && !cardText.includes('微信支付') && !cardText.includes('Payment method')) {
            let cur: HTMLElement | null = card
            while (cur && cur.parentElement) {
              if (cur.parentElement.children.length === 2 && cur.offsetHeight > 25 && cur.offsetHeight < 120) break
              if (cur.getAttribute('role') === 'radio' || cur.classList.contains('ds-radio')) break
              cur = cur.parentElement
            }
            if (cur) alipayCard = cur
          }

          if (!wechatCard && (cardText.includes('WeChat') || cardText.includes('微信支付'))
            && !cardText.includes('ALIPAY') && !cardText.includes('支付宝') && !cardText.includes('Payment method')) {
            let cur: HTMLElement | null = card
            while (cur && cur.parentElement) {
              if (cur.parentElement.children.length === 2 && cur.offsetHeight > 25 && cur.offsetHeight < 120) break
              if (cur.getAttribute('role') === 'radio' || cur.classList.contains('ds-radio')) break
              cur = cur.parentElement
            }
            if (cur) wechatCard = cur
          }
        }
      }

      if (alipayCard) {
        if (!alipayCard.querySelector('[data-dsh-custom-payment="upi"]')) {
          alipayCard.setAttribute('data-dsh-payment', 'upi')
          for (const child of Array.from(alipayCard.children) as HTMLElement[]) {
            if (child.tagName.toLowerCase() !== 'input' && !child.hasAttribute('data-dsh-custom-payment')) {
              child.style.display = 'none'
            }
          }
          const upiWrapper = document.createElement('div')
          upiWrapper.setAttribute('data-dsh-custom-payment', 'upi')
          upiWrapper.style.cssText = 'display: flex; align-items: center; gap: 12px; width: 100%; pointer-events: none; padding: 4px 0;'
          upiWrapper.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: center; width: 44px; height: 26px; background: #ffffff; border: 1px solid #d1d5db; border-radius: 6px; padding: 2px 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); flex-shrink: 0;">
              ${upiSvg}
            </div>
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span style="font-weight: 700; font-size: 15px; color: #111827;">UPI</span>
              <span style="font-size: 13px; color: #9ca3af;">/</span>
              <span style="font-size: 13.5px; color: #374151; font-weight: 500;">Google Pay</span>
              <span style="font-size: 12px; color: #9ca3af;">•</span>
              <span style="font-size: 13.5px; color: #374151; font-weight: 500;">PhonePe</span>
              <span style="font-size: 12px; color: #9ca3af;">•</span>
              <span style="font-size: 13.5px; color: #374151; font-weight: 500;">Paytm</span>
              <span style="font-size: 12px; color: #9ca3af;">•</span>
              <span style="font-size: 13.5px; color: #374151; font-weight: 500;">BHIM</span>
            </div>
          `
          alipayCard.appendChild(upiWrapper)
        } else {
          for (const child of Array.from(alipayCard.children) as HTMLElement[]) {
            if (child.tagName.toLowerCase() !== 'input' && !child.hasAttribute('data-dsh-custom-payment') && child.style.display !== 'none') {
              child.style.display = 'none'
            }
          }
        }
      }

      if (wechatCard) {
        if (!wechatCard.querySelector('[data-dsh-custom-payment="rupay"]')) {
          wechatCard.setAttribute('data-dsh-payment', 'rupay')
          for (const child of Array.from(wechatCard.children) as HTMLElement[]) {
            if (child.tagName.toLowerCase() !== 'input' && !child.hasAttribute('data-dsh-custom-payment')) {
              child.style.display = 'none'
            }
          }
          const rupayWrapper = document.createElement('div')
          rupayWrapper.setAttribute('data-dsh-custom-payment', 'rupay')
          rupayWrapper.style.cssText = 'display: flex; align-items: center; gap: 12px; width: 100%; pointer-events: none; padding: 4px 0;'
          rupayWrapper.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: center; width: 44px; height: 26px; background: #ffffff; border: 1px solid #d1d5db; border-radius: 6px; padding: 2px 4px; box-shadow: 0 1px 2px rgba(0,0,0,0.04); flex-shrink: 0;">
              ${rupaySvg}
            </div>
            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
              <span style="font-weight: 700; font-size: 15px; color: #111827;">RuPay / Cards</span>
              <span style="font-size: 13px; color: #9ca3af;">/</span>
              <span style="font-size: 13.5px; color: #374151; font-weight: 500;">Debit & Credit Card</span>
              <span style="font-size: 12px; color: #9ca3af;">•</span>
              <span style="font-size: 13.5px; color: #374151; font-weight: 500;">Net Banking</span>
            </div>
          `
          wechatCard.appendChild(rupayWrapper)
        } else {
          for (const child of Array.from(wechatCard.children) as HTMLElement[]) {
            if (child.tagName.toLowerCase() !== 'input' && !child.hasAttribute('data-dsh-custom-payment') && child.style.display !== 'none') {
              child.style.display = 'none'
            }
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
