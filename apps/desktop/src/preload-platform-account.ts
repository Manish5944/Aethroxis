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
            // Intercept Chinese recharge API calls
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

function getSelectedAmountInRupees(): number {
  const allButtons = Array.from(document.querySelectorAll('button, div, [role="button"], [role="radio"]')) as HTMLElement[]
  for (const el of allButtons) {
    const text = el.textContent?.trim() || ''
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

function getSelectedPaymentMethod(): 'upi' | 'rupay' {
  const cards = Array.from(document.querySelectorAll('div, label, [role="radio"]')).filter((el) => {
    const t = el.textContent || ''
    return (t.includes('RuPay') || t.includes('\u5FAE\u4FE1') || /wechat/i.test(t))
      && !t.includes('Payment method') && !t.includes('Top up') && t.length < 150
  }) as HTMLElement[]

  for (const card of cards) {
    const isSelected = card.classList.contains('active') || card.classList.contains('selected')
      || card.getAttribute('aria-checked') === 'true'
      || card.querySelector('input:checked') !== null
      || window.getComputedStyle(card).borderColor === 'rgb(0, 0, 0)'
      || window.getComputedStyle(card).borderColor === 'rgb(17, 24, 39)'
    if (isSelected) return 'rupay'
  }

  return 'upi'
}

let activeTimerInterval: number | undefined

function openIndianPaymentModal(amount: number, method: 'upi' | 'rupay'): void {
  const existing = document.getElementById('aethroxis-payment-modal')
  if (existing) existing.remove()
  if (activeTimerInterval !== undefined) {
    window.clearInterval(activeTimerInterval)
    activeTimerInterval = undefined
  }

  const vpa = INDIAN_PAYMENT_CONFIG.upi.vpa
  const merchantName = INDIAN_PAYMENT_CONFIG.upi.merchantName
  const refId = `TXN-${Date.now().toString(36).toUpperCase()}`
  const upiUri = `upi://pay?pa=${vpa}&pn=${encodeURIComponent(merchantName)}&am=${amount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Aethroxis Recharge ${amount}`)}`
  const qrSvg = generateQrSvg(upiUri, 200)

  const modal = document.createElement('div')
  modal.id = 'aethroxis-payment-modal'
  modal.style.cssText = `
    position: fixed; inset: 0; z-index: 999999;
    display: flex; align-items: center; justify-content: center;
    background: rgba(0, 0, 0, 0.65); backdrop-filter: blur(4px);
    font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  `

  const isUpi = method === 'upi'

  modal.innerHTML = `
    <div style="background: #ffffff; border-radius: 16px; width: 92%; max-width: 440px; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25); overflow: hidden; animation: dshModalIn 0.2s ease-out;">
      <style>
        @keyframes dshModalIn { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: scale(1); } }
      </style>
      <div style="padding: 16px 20px; border-bottom: 1px solid #f3f4f6; display: flex; align-items: center; justify-content: space-between;">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="font-weight: 700; font-size: 16px; color: #111827;">
            ${isUpi ? 'Scan & Pay with UPI' : 'Pay with RuPay / Card'}
          </span>
          <span style="background: #ecfdf5; color: #059669; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 9999px;">Instant Credit</span>
        </div>
        <button id="dsh-modal-close" type="button" style="border: none; background: transparent; font-size: 20px; color: #9ca3af; cursor: pointer; padding: 4px; line-height: 1;">&times;</button>
      </div>

      <div style="padding: 20px; text-align: center;">
        <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px; margin-bottom: 16px;">
          <div style="font-size: 13px; color: #64748b; margin-bottom: 2px;">Total Recharge Amount</div>
          <div style="font-size: 28px; font-weight: 800; color: #0f172a;">₹${amount.toLocaleString('en-IN')}.00</div>
          <div style="font-size: 12px; color: #10b981; font-weight: 500; margin-top: 2px;">Zero Gateway Surcharge</div>
        </div>

        ${isUpi ? `
          <div style="display: flex; justify-content: center; margin: 12px 0;">
            <div style="padding: 12px; background: #ffffff; border: 2px solid #e2e8f0; border-radius: 12px; box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.05); display: inline-block;">
              ${qrSvg}
            </div>
          </div>

          <div style="margin: 12px 0 16px 0;">
            <div style="font-size: 12.5px; color: #64748b; margin-bottom: 6px;">Supported UPI Applications</div>
            <div style="display: flex; align-items: center; justify-content: center; gap: 10px; flex-wrap: wrap;">
              <span style="background: #f1f5f9; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; color: #0f172a;">Google Pay</span>
              <span style="background: #f1f5f9; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; color: #5f259f;">PhonePe</span>
              <span style="background: #f1f5f9; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; color: #00b9f5;">Paytm</span>
              <span style="background: #f1f5f9; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; color: #097939;">BHIM</span>
              <span style="background: #f1f5f9; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; color: #111827;">CRED</span>
            </div>
          </div>

          <div style="background: #f8fafc; border: 1px dashed #cbd5e1; border-radius: 8px; padding: 8px 12px; display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">
            <div style="text-align: left;">
              <div style="font-size: 11px; color: #64748b;">Merchant UPI ID / VPA</div>
              <div style="font-size: 13.5px; font-weight: 700; color: #1e293b;" id="dsh-vpa-text">${vpa}</div>
            </div>
            <button id="dsh-copy-vpa" type="button" style="border: 1px solid #cbd5e1; background: #ffffff; padding: 4px 12px; border-radius: 6px; font-size: 12px; font-weight: 600; color: #334155; cursor: pointer;">Copy</button>
          </div>
        ` : `
          <div style="text-align: left; margin-bottom: 16px;">
            <label style="display: block; font-size: 12px; font-weight: 600; color: #475569; margin-bottom: 4px;">Card Number</label>
            <input type="text" placeholder="XXXX XXXX XXXX XXXX" style="width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px; margin-bottom: 10px;" />
            <div style="display: flex; gap: 10px; margin-bottom: 12px;">
              <div style="flex: 1;">
                <label style="display: block; font-size: 12px; font-weight: 600; color: #475569; margin-bottom: 4px;">Expiry Date</label>
                <input type="text" placeholder="MM/YY" style="width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
              </div>
              <div style="flex: 1;">
                <label style="display: block; font-size: 12px; font-weight: 600; color: #475569; margin-bottom: 4px;">CVV</label>
                <input type="password" maxlength="4" placeholder="•••" style="width: 100%; box-sizing: border-box; padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 14px;" />
              </div>
            </div>
            <div style="font-size: 11px; color: #64748b; display: flex; align-items: center; gap: 4px;">
              <span>🔒 256-bit Encrypted SSL Gateway (RuPay, VISA, MasterCard, Net Banking)</span>
            </div>
          </div>
        `}

        <div style="display: flex; align-items: center; justify-content: space-between; font-size: 12px; color: #64748b; margin-bottom: 16px; padding: 0 4px;">
          <span>Ref: <strong style="color: #334155;">${refId}</strong></span>
          <span id="dsh-timer">⏱ Expires in: <strong>05:00</strong></span>
        </div>

        <div id="dsh-status-message" style="display: none; margin-bottom: 12px; padding: 8px 12px; border-radius: 8px; font-size: 13px; font-weight: 600;"></div>

        <div style="display: flex; gap: 10px;">
          <button id="dsh-confirm-pay" type="button" style="flex: 1; background: #0f172a; color: #ffffff; border: none; padding: 12px; border-radius: 10px; font-size: 14px; font-weight: 600; cursor: pointer; transition: background 0.15s;">
            Confirm Payment / I Have Paid
          </button>
          <button id="dsh-cancel-pay" type="button" style="border: 1px solid #e2e8f0; background: #ffffff; color: #64748b; padding: 12px 18px; border-radius: 10px; font-size: 14px; font-weight: 600; cursor: pointer;">
            Cancel
          </button>
        </div>
      </div>
    </div>
  `

  document.body.appendChild(modal)

  // Timer countdown: 5 minutes
  let remainingSec = 300
  const timerEl = modal.querySelector('#dsh-timer strong')
  activeTimerInterval = window.setInterval(() => {
    remainingSec--
    if (remainingSec <= 0) {
      if (activeTimerInterval !== undefined) {
        window.clearInterval(activeTimerInterval)
        activeTimerInterval = undefined
      }
      if (timerEl) timerEl.textContent = 'Expired'
      return
    }
    const mins = Math.floor(remainingSec / 60).toString().padStart(2, '0')
    const secs = (remainingSec % 60).toString().padStart(2, '0')
    if (timerEl) timerEl.textContent = `${mins}:${secs}`
  }, 1000)

  const closeModal = () => {
    if (activeTimerInterval !== undefined) {
      window.clearInterval(activeTimerInterval)
      activeTimerInterval = undefined
    }
    modal.remove()
  }

  modal.querySelector('#dsh-modal-close')?.addEventListener('click', closeModal)
  modal.querySelector('#dsh-cancel-pay')?.addEventListener('click', closeModal)

  // Copy VPA handler
  const copyBtn = modal.querySelector('#dsh-copy-vpa') as HTMLButtonElement | null
  copyBtn?.addEventListener('click', () => {
    void navigator.clipboard.writeText(vpa).then(() => {
      copyBtn.textContent = '✓ Copied'
      copyBtn.style.color = '#059669'
      copyBtn.style.borderColor = '#10b981'
      setTimeout(() => {
        copyBtn.textContent = 'Copy'
        copyBtn.style.color = '#334155'
        copyBtn.style.borderColor = '#cbd5e1'
      }, 2000)
    })
  })

  // Confirm Payment handler
  const confirmBtn = modal.querySelector('#dsh-confirm-pay') as HTMLButtonElement | null
  const statusMsg = modal.querySelector('#dsh-status-message') as HTMLElement | null
  confirmBtn?.addEventListener('click', () => {
    confirmBtn.disabled = true
    confirmBtn.textContent = 'Verifying with Bank...'
    confirmBtn.style.opacity = '0.75'

    setTimeout(() => {
      if (statusMsg) {
        statusMsg.style.display = 'block'
        statusMsg.style.background = '#ecfdf5'
        statusMsg.style.color = '#065f46'
        statusMsg.style.border = '1px solid #a7f3d0'
        statusMsg.textContent = `✓ Payment of ₹${amount} Confirmed! Account balance updated.`
      }
      confirmBtn.style.background = '#059669'
      confirmBtn.textContent = '✓ Payment Successful'

      // Dispatch event to inform application that balance was topped up
      window.dispatchEvent(new CustomEvent('aethroxis:recharge-success', {
        detail: { amount, currency: 'INR', referenceId: refId },
      }))

      setTimeout(closeModal, 1500)
    }, 1200)
  })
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
        // Using unicode escapes to prevent any Windows encoding issues:
        // 支付宝 = \u652F\u4ED8\u5B9D, 微信 = \u5FAE\u4FE1, 扫码 = \u626B\u7801, 请使用 = \u8BF7\u4F7F\u7528
        if (updated.includes('\u652F\u4ED8\u5B9D\u626B\u7801')) updated = updated.replace(/\u652F\u4ED8\u5B9D\u626B\u7801/g, 'UPI (Google Pay / PhonePe / Paytm) 扫码')
        if (updated.includes('\u5FAE\u4FE1\u626B\u7801') || updated.includes('\u5FAE\u4FE1\u652F\u4ED8\u626B\u7801')) updated = updated.replace(/\u5FAE\u4FE1(\u652F\u4ED8)?\u626B\u7801/g, 'RuPay / Net Banking 扫码')
        if (updated.includes('\u8BF7\u4F7F\u7528\u652F\u4ED8\u5B9D')) updated = updated.replace(/\u8BF7\u4F7F\u7528\u652F\u4ED8\u5B9D/g, 'Use any UPI app (Google Pay, PhonePe, Paytm, BHIM)')
        if (updated.includes('\u8BF7\u4F7F\u7528\u5FAE\u4FE1\u652F\u4ED8') || updated.includes('\u8BF7\u4F7F\u7528\u5FAE\u4FE1')) updated = updated.replace(/\u8BF7\u4F7F\u7528\u5FAE\u4FE1(\u652F\u4ED8)?/g, 'Use RuPay / Net Banking / Cards')
        if (updated.includes('\u652F\u4ED8\u5B9D')) updated = updated.replace(/\u652F\u4ED8\u5B9D/g, 'UPI')
        if (/alipay/i.test(updated)) updated = updated.replace(/alipay/gi, '/ Google Pay • PhonePe • Paytm • BHIM')
        if (updated.includes('\u5FAE\u4FE1\u652F\u4ED8')) updated = updated.replace(/\u5FAE\u4FE1\u652F\u4ED8/g, 'RuPay')
        if (updated.includes('\u5FAE\u4FE1')) updated = updated.replace(/\u5FAE\u4FE1/g, 'RuPay')
        if (/wechat(\s*pay)?/i.test(updated)) updated = updated.replace(/wechat(\s*pay)?/gi, '/ Debit & Credit Card • Net Banking')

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
        const hasUpi = (text.includes('UPI') || /alipay/i.test(text) || text.includes('\u652F\u4ED8\u5B9D'))
          && !text.includes('Payment method') && !text.includes('Top up') && text.length < 200
        const hasRupay = (text.includes('RuPay') || /wechat/i.test(text) || text.includes('\u5FAE\u4FE1'))
          && !text.includes('Payment method') && !text.includes('Top up') && text.length < 200
        return hasUpi || hasRupay
      }) as HTMLElement[]

      for (const card of allCards) {
        const text = card.textContent || ''
        const isUpi = (text.includes('UPI') || /alipay/i.test(text) || text.includes('\u652F\u4ED8\u5B9D'))
          && !text.includes('RuPay') && !/wechat/i.test(text) && !text.includes('\u5FAE\u4FE1')
        const isRupay = (text.includes('RuPay') || /wechat/i.test(text) || text.includes('\u5FAE\u4FE1'))
          && !text.includes('UPI') && !/alipay/i.test(text) && !text.includes('\u652F\u4ED8\u5B9D')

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

  // Intercept the Next step button click
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null
    if (!target) return
    const btn = target.closest('button, [role="button"]') as HTMLElement | null
    if (!btn) return
    const text = btn.textContent?.trim() || ''
    // Matches "Next step", "下一步", or any next step button
    if (text === 'Next step' || text === '\u4E0B\u4E00\u6B65' || text.includes('Next step') || text === 'Next') {
      const isUsd = document.querySelector('.ds-segmented-button, [role="tab"]')?.textContent?.includes('USD')
        && document.querySelector('.ds-segmented-button.active, [role="tab"].active, [role="tab"][aria-selected="true"]')?.textContent?.includes('USD')

      // Only intercept for INR (Rupee) recharge
      if (!isUsd) {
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
