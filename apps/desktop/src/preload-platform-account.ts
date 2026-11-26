/** Platform initialization copies credentials once; token getters never perform IPC. */
import { contextBridge, ipcRenderer } from 'electron'
import { PLATFORM_IPC, type PlatformLocale } from './platform-ipc.ts'
import { generateQrSvg } from './qr-generator.ts'
import { INDIAN_PAYMENT_CONFIG } from './indian-payment-gateway.config.ts'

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
          if (url.includes('/api/v0/recharge/create')) {
            let isUsdRequest = false
            if (typeof init?.body === 'string') {
              try {
                const parsed = JSON.parse(init.body);
                if (parsed?.currency === 'USD') isUsdRequest = true;
              } catch {}
            }
            if (!isUsdRequest) {
              // Intercept Chinese CNY recharge API calls so our INR modal owns the flow.
              return new Response(JSON.stringify({
                code: 0,
                msg: 'success',
                data: {
                  payment_url: '',
                  qr_code: '',
                  currency: 'INR',
                }
              }), {
                status: 200,
                headers: { 'Content-Type': 'application/json' }
              });
            }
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
  const target = document.head
  target.appendChild(script)
  script.remove()
}

function getSelectedAmountInRupees(): number {
  const allButtons = Array.from(document.querySelectorAll('button, div, [role="button"], [role="radio"]')) as HTMLElement[]
  for (const el of allButtons) {
    const text = el.textContent.trim()
    if (/^₹\s*[\d,]+$/.test(text)) {
      const isSelected = el.classList.contains('active') || el.classList.contains('selected')
        || el.classList.contains('is-active') || el.getAttribute('aria-checked') === 'true'
        || el.getAttribute('data-checked') === 'true'
        || window.getComputedStyle(el).backgroundColor === 'rgb(0, 0, 0)'
        || window.getComputedStyle(el).backgroundColor === 'rgb(17, 24, 39)'
        || window.getComputedStyle(el).color === 'rgb(255, 255, 255)'
      if (isSelected) {
        const num = Number(text.replace(/[^\d]/g, ''))
        if (num > 0) return num
      }
    }
  }

  const input = document.querySelector('input[type="number"], input.ds-input__inner') as HTMLInputElement | null
  if (input && input.value) {
    const val = Number.parseFloat(input.value)
    if (val > 0) return Math.round(val)
  }

  return 175
}

type IndianPaymentMethod = 'razorpay' | 'phonepe'

const RAZORPAY_CARD_SVG = `<svg data-dsh-logo="razorpay" viewBox="0 0 24 24" width="22" height="22" style="width: 22px; height: 22px; min-width: 22px; flex-shrink: 0; display: inline-block; vertical-align: middle;" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="24" height="24" rx="5" fill="#072654"/>
  <path d="M13.8 5L9.2 14.3L12.7 12.1L10.3 19L16.5 9.6L12.8 11.7L13.8 5Z" fill="#3395FF"/>
</svg>`

const PHONEPE_CARD_SVG = `<svg data-dsh-logo="phonepe" viewBox="0 0 24 24" width="22" height="22" style="width: 22px; height: 22px; min-width: 22px; flex-shrink: 0; display: inline-block; vertical-align: middle;" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="24" height="24" rx="12" fill="#5F259F"/>
  <path d="M8.5 8.5H16.2V10.1H14.2V17H12.5V10.1H10.5V12.5C10.5 13.7 11.1 14.3 12 14.3V15.8C10.1 15.8 8.9 14.6 8.9 12.5V10.1H8V8.5H8.5ZM12.8 5.8L15 8.2H13.4L11.8 6.4L12.8 5.8Z" fill="#FFFFFF"/>
</svg>`

function getSelectedPaymentMethod(): IndianPaymentMethod {
  const phonePeCard = document.querySelector('[data-dsh-method="phonepe"]') as HTMLElement | null
  if (phonePeCard !== null) {
    const borderColor = window.getComputedStyle(phonePeCard).borderColor
    const isSelected = phonePeCard.classList.contains('active')
      || phonePeCard.classList.contains('selected')
      || phonePeCard.classList.contains('is-active')
      || phonePeCard.getAttribute('aria-checked') === 'true'
      || phonePeCard.querySelector('input:checked') !== null
      || borderColor === 'rgb(0, 0, 0)'
      || borderColor === 'rgb(17, 24, 39)'
      || borderColor === 'rgb(15, 23, 42)'
      || borderColor === 'rgb(77, 107, 254)'
    if (isSelected) return 'phonepe'
  }
  return 'razorpay'
}

function isUsdTabActive(): boolean {
  const tabs = Array.from(document.querySelectorAll('.ds-segmented-button, [role="tab"], button')) as HTMLElement[]
  for (const tab of tabs) {
    if (tab.textContent.trim() !== 'USD') continue
    const selected = tab.classList.contains('active')
      || tab.classList.contains('selected')
      || tab.classList.contains('is-active')
      || tab.getAttribute('aria-selected') === 'true'
      || tab.getAttribute('data-state') === 'active'
    if (selected) return true
  }
  return false
}

function openIndianPaymentModal(amount: number, method: IndianPaymentMethod): void {
  const existing = document.getElementById('aethroxis-payment-modal')
  if (existing) existing.remove()

  const vpa = INDIAN_PAYMENT_CONFIG.upi.vpa
  const merchantName = INDIAN_PAYMENT_CONFIG.upi.merchantName
  const upiUri = `upi://pay?pa=${vpa}&pn=${encodeURIComponent(merchantName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Aethroxis Recharge ${amount}`)}`
  const qrSvg = generateQrSvg(upiUri, 176)

  const modal = document.createElement('div')
  modal.id = 'aethroxis-payment-modal'
  modal.style.cssText = `
    position: fixed; inset: 0; z-index: 999999;
    display: flex; align-items: center; justify-content: center;
    background: rgba(0, 0, 0, 0.45);
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  `

  const isPhonePe = method === 'phonepe'
  const brandIcon = isPhonePe ? PHONEPE_CARD_SVG : RAZORPAY_CARD_SVG
  const brandName = isPhonePe ? 'PhonePe' : 'Razorpay'
  const formattedAmount = amount.toLocaleString('en-IN')

  modal.innerHTML = `
    <div style="position: relative; background: #ffffff; border-radius: 16px; width: 360px; max-width: calc(100vw - 32px); padding: 28px 24px 26px; box-sizing: border-box; box-shadow: 0 12px 36px rgba(0, 0, 0, 0.16); text-align: center; animation: dshModalIn 0.16s ease-out;">
      <style>
        @keyframes dshModalIn { from { opacity: 0; transform: scale(0.97); } to { opacity: 1; transform: scale(1); } }
      </style>
      <button id="dsh-modal-close" type="button" aria-label="Close" style="position: absolute; top: 14px; right: 14px; border: none; background: transparent; width: 28px; height: 28px; display: inline-flex; align-items: center; justify-content: center; color: #6b7280; cursor: pointer; border-radius: 6px; padding: 0;">
        <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
          <path d="M4 4L12 12M12 4L4 12"/>
        </svg>
      </button>

      <div style="display: inline-flex; align-items: center; justify-content: center; gap: 8px; margin-bottom: 14px;">
        ${brandIcon}
        <span style="font-size: 16px; font-weight: 600; color: #111827; line-height: 1.2;">${brandName}</span>
      </div>

      <div style="font-size: 13.5px; color: #374151; margin-bottom: 8px;">Scan QR code to pay</div>
      <div style="font-size: 28px; font-weight: 600; color: #111827; line-height: 1.2; margin-bottom: 18px;">₹ ${formattedAmount}</div>

      <div style="display: flex; justify-content: center; margin-bottom: 18px;">
        <div style="padding: 10px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; display: inline-flex;">
          ${qrSvg}
        </div>
      </div>

      <div style="font-size: 12.5px; line-height: 1.6; color: #6b7280;">
        <div>The QR code is valid for 15 minutes.</div>
        <div>Please complete the payment soon.</div>
      </div>
    </div>
  `

  document.body.appendChild(modal)

  const closeModal = (): void => {
    document.removeEventListener('keydown', onKeyDown)
    modal.remove()
  }
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') closeModal()
  }
  document.addEventListener('keydown', onKeyDown)
  modal.addEventListener('click', (event) => {
    if (event.target === modal) closeModal()
  })
  modal.querySelector('#dsh-modal-close')?.addEventListener('click', closeModal)
}

function installRupeeTransformation(): void {
  let isTransforming = false

  function findMethodCardRow(start: HTMLElement | null, otherPattern: RegExp): HTMLElement | null {
    let el: HTMLElement | null = start
    let best: HTMLElement | null = null
    while (el !== null && el !== document.body && el !== document.documentElement) {
      const content = el.textContent || ''
      if (content.length > 160 || content.includes('Payment method') || content.includes('Top up') || otherPattern.test(content)) {
        break
      }
      const style = window.getComputedStyle(el)
      if (style.cursor === 'pointer' || el.getAttribute('role') === 'radio' || el.tagName === 'LABEL'
        || (style.borderWidth !== '0px' && style.borderStyle !== 'none') || el.querySelector('svg, img') !== null) {
        best = el
      }
      el = el.parentElement
    }
    return best
  }

  function replaceMethodIcon(card: HTMLElement, method: IndianPaymentMethod, markup: string): void {
    const existingBrand = card.querySelector(`[data-dsh-logo="${method}"]`)
    if (existingBrand !== null) return
    const candidates = Array.from(card.querySelectorAll('svg, img'))
    for (const candidate of candidates) {
      if (candidate.closest('[class*="radio"], [class*="check"], [role="radio"] > span:last-child') !== null) continue
      const wrap = document.createElement('span')
      wrap.innerHTML = markup
      const replacement = wrap.firstElementChild
      if (replacement !== null) {
        candidate.replaceWith(replacement)
        return
      }
    }
    const wrap = document.createElement('span')
    wrap.innerHTML = markup
    const replacement = wrap.firstElementChild
    if (replacement !== null) card.insertBefore(replacement, card.firstChild)
  }

  function collapseMethodLabel(card: HTMLElement | null, method: IndianPaymentMethod, label: string, current: Text): string {
    if (card === null) return label
    card.setAttribute('data-dsh-method', method)
    const existing = card.querySelector(`[data-dsh-label="${method}"]`)
    if (existing !== null && !existing.contains(current)) return ''
    current.parentElement?.setAttribute('data-dsh-label', method)
    return label
  }

  function transformRupeeUI(): void {
    const root = document.body
    if (isTransforming) return
    isTransforming = true
    try {
      const usdActive = isUsdTabActive()
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let node: Text | null
      while ((node = walker.nextNode() as Text | null)) {
        const parentEl = node.parentElement
        if (parentEl?.closest('#aethroxis-payment-modal') !== null) continue
        const text = node.nodeValue
        if (!text) continue
        let updated = text
        if (updated.includes('CNY Alert switch')) updated = updated.replace(/CNY Alert switch/g, 'INR Alert switch')
        if (updated.includes('CNY Alert threshold')) updated = updated.replace(/CNY Alert threshold/g, 'INR Alert threshold')
        if (updated.includes('CNY')) updated = updated.replace(/\bCNY\b/g, 'INR')

        if (!usdActive) {
          if (/\u652F\u4ED8\u5B9D|alipay/i.test(updated)) {
            const card = findMethodCardRow(parentEl, /\u5FAE\u4FE1|wechat|phonepe/i)
            updated = collapseMethodLabel(card, 'razorpay', 'Razorpay', node)
          } else if (/\u5FAE\u4FE1(\u652F\u4ED8)?|wechat(\s*pay)?/i.test(updated)) {
            const card = findMethodCardRow(parentEl, /\u652F\u4ED8\u5B9D|alipay|razorpay/i)
            updated = collapseMethodLabel(card, 'phonepe', 'PhonePe', node)
          }
        }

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
        if (prefix.closest('#aethroxis-payment-modal') !== null) continue
        const text = prefix.textContent.trim()
        if (text && /[\u00A5\uFFE5]/.test(text)) {
          prefix.textContent = '\u20B9'
        }
      }

      const tabs = document.querySelectorAll('.ds-segmented-button, [role="tab"]')
      for (const tab of tabs) {
        if (tab.textContent.trim() === 'CNY') {
          tab.textContent = 'INR'
        }
      }

      // Transform Amount preset buttons to reflect actual Dollar-to-Rupee conversion
      // Dollar tiers: $2 -> ₹175, $5 -> ₹435, $10 -> ₹870, $20 -> ₹1,740, $50 -> ₹4,350, $100 -> ₹8,700, $500 -> ₹43,500
      const customBtn = Array.from(document.querySelectorAll('button, div, [role="button"]')).find(
        el => el.closest('#aethroxis-payment-modal') === null && el.textContent.trim() === 'Custom' && el.parentElement,
      ) as HTMLElement | undefined

      if (customBtn && customBtn.parentElement) {
        const container = customBtn.parentElement
        const hasDollar = container.textContent.includes('$')
        if (!hasDollar) {
          const inrValues = ['₹175', '₹435', '₹870', '₹1,740', '₹4,350', '₹8,700']
          const buttons = Array.from(container.children).filter((el) => {
            const t = el.textContent.trim()
            return t !== 'Custom' && t !== 'Pricing' && !el.hasAttribute('data-dsh-inr-extra')
          }) as HTMLElement[]

          buttons.forEach((btn, idx) => {
            const inrVal = inrValues[idx]
            if (inrVal !== undefined) {
              const currentVal = btn.textContent.trim()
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

      // Apply clean brand logos to INR payment cards (Razorpay & PhonePe); clear markers when USD is active.
      if (usdActive) {
        for (const el of Array.from(document.querySelectorAll('[data-dsh-method]'))) el.removeAttribute('data-dsh-method')
        for (const el of Array.from(document.querySelectorAll('[data-dsh-label]'))) el.removeAttribute('data-dsh-label')
      } else {
        for (const card of Array.from(document.querySelectorAll('[data-dsh-method="razorpay"]')) as HTMLElement[]) {
          replaceMethodIcon(card, 'razorpay', RAZORPAY_CARD_SVG)
        }
        for (const card of Array.from(document.querySelectorAll('[data-dsh-method="phonepe"]')) as HTMLElement[]) {
          replaceMethodIcon(card, 'phonepe', PHONEPE_CARD_SVG)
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

  // Intercept the Next step button click
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null
    if (!target) return
    const btn = target.closest('button, [role="button"]') as HTMLElement | null
    if (!btn) return
    const text = btn.textContent.trim()
    // Matches "Next step", "下一步", or any next step button
    if (text === 'Next step' || text === '\u4E0B\u4E00\u6B65' || text.includes('Next step') || text === 'Next') {
      // Only intercept for INR (Rupee) recharge; USD uses the native checkout flow.
      if (!isUsdTabActive()) {
        e.preventDefault()
        e.stopPropagation()
        e.stopImmediatePropagation()

        const amount = getSelectedAmountInRupees()
        const method = getSelectedPaymentMethod()
        openIndianPaymentModal(amount, method)
      }
    }
  }, true)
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
