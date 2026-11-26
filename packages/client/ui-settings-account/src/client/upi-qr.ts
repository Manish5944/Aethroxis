/**
 * Compact QR matrix encoder and local INR wallet persistence for UPI top-ups.
 */

const GF256_EXP = new Uint8Array(512)
const GF256_LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) {
  GF256_EXP[i] = x
  GF256_EXP[i + 255] = x
  GF256_LOG[x] = i
  x = (x << 1) ^ (x & 128 ? 0x11d : 0)
}

function gfMul(x: number, y: number): number {
  if (x === 0 || y === 0) return 0
  return GF256_EXP[(GF256_LOG[x] ?? 0) + (GF256_LOG[y] ?? 0)] ?? 0
}

function rsCompute(data: Uint8Array, numEc: number): Uint8Array {
  const gen = new Uint8Array(numEc + 1)
  gen[0] = 1
  for (let i = 0; i < numEc; i++) {
    const root = GF256_EXP[i] ?? 0
    for (let j = i + 1; j > 0; j--) {
      gen[j] = (gen[j] ?? 0) ^ gfMul(gen[j - 1] ?? 0, root)
    }
  }
  const remainder = new Uint8Array(numEc)
  for (let i = 0; i < data.length; i++) {
    const factor = (data[i] ?? 0) ^ (remainder[0] ?? 0)
    for (let j = 0; j < numEc - 1; j++) {
      remainder[j] = (remainder[j + 1] ?? 0) ^ gfMul(gen[j + 1] ?? 0, factor)
    }
    remainder[numEc - 1] = gfMul(gen[numEc] ?? 0, factor)
  }
  return remainder
}

interface VersionSpec {
  ver: number
  total: number
  ec: number
  size: number
  align: number[]
}

const FALLBACK_SPEC: VersionSpec = { ver: 7, total: 196, ec: 40, size: 45, align: [6, 22, 38] }

const VERSION_SPECS: VersionSpec[] = [
  { ver: 1, total: 26, ec: 7, size: 21, align: [] },
  { ver: 2, total: 44, ec: 10, size: 25, align: [6, 18] },
  { ver: 3, total: 70, ec: 15, size: 29, align: [6, 22] },
  { ver: 4, total: 100, ec: 20, size: 33, align: [6, 26] },
  { ver: 5, total: 134, ec: 26, size: 37, align: [6, 30] },
  { ver: 6, total: 172, ec: 36, size: 41, align: [6, 34] },
  FALLBACK_SPEC,
]

/** Encode a UTF-8 string into an SVG path (`M...`) and module size. */
export function encodeQrPath(text: string): { size: number; path: string } {
  const rawBytes = new TextEncoder().encode(text)
  const dataLen = rawBytes.length

  const spec = VERSION_SPECS.find(candidate => candidate.total - candidate.ec - 3 >= dataLen) ?? FALLBACK_SPEC

  const numData = spec.total - spec.ec
  const buffer = new Uint8Array(numData)
  let bitIdx = 0

  const writeBits = (val: number, len: number): void => {
    for (let i = len - 1; i >= 0; i--) {
      const bit = (val >> i) & 1
      const byteOffset = bitIdx >> 3
      if (byteOffset < buffer.length) {
        buffer[byteOffset] = (buffer[byteOffset] ?? 0) | (bit << (7 - (bitIdx & 7)))
      }
      bitIdx++
    }
  }

  writeBits(0b0100, 4)
  writeBits(Math.min(dataLen, numData - 3), 8)
  for (let i = 0; i < Math.min(dataLen, numData - 3); i++) {
    writeBits(rawBytes[i] ?? 0, 8)
  }
  const termLen = Math.min(4, numData * 8 - bitIdx)
  if (termLen > 0) writeBits(0, termLen)
  while (bitIdx % 8 !== 0) writeBits(0, 1)

  const pad = [0xec, 0x11]
  let padIdx = 0
  while (bitIdx < numData * 8) {
    writeBits(pad[padIdx % 2] ?? 0, 8)
    padIdx++
  }

  const ec = rsCompute(buffer, spec.ec)
  const fullCodewords = new Uint8Array(spec.total)
  fullCodewords.set(buffer)
  fullCodewords.set(ec, numData)

  const { size } = spec
  const matrix = new Uint8Array(size * size)
  const isFunction = new Uint8Array(size * size)
  const idx = (r: number, c: number): number => r * size + c
  const setModule = (r: number, c: number, dark: boolean, fn = false): void => {
    const pos = idx(r, c)
    if (fn) isFunction[pos] = 1
    matrix[pos] = dark ? 1 : 0
  }

  const setFinder = (r0: number, c0: number): void => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const row = r0 + r
        const col = c0 + c
        if (row >= 0 && row < size && col >= 0 && col < size) {
          const dark = r >= 0 && r <= 6 && c >= 0 && c <= 6
            && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4))
          setModule(row, col, dark, true)
        }
      }
    }
  }

  setFinder(0, 0)
  setFinder(0, size - 7)
  setFinder(size - 7, 0)

  for (let i = 8; i < size - 8; i++) {
    setModule(6, i, i % 2 === 0, true)
    setModule(i, 6, i % 2 === 0, true)
  }

  if (spec.align.length > 0) {
    for (const r of spec.align) {
      for (const c of spec.align) {
        if (isFunction[idx(r, c)]) continue
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            setModule(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1, true)
          }
        }
      }
    }
  }

  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      isFunction[idx(8, i)] = 1
      isFunction[idx(i, 8)] = 1
    }
  }
  for (let i = 0; i < 8; i++) {
    isFunction[idx(8, size - 1 - i)] = 1
    isFunction[idx(size - 1 - i, 8)] = 1
  }
  isFunction[idx(size - 8, 8)] = 1

  let codewordIdx = 0
  let bitInCodeword = 7
  let goingUp = true

  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right--
    const cols = [right, right - 1]
    const rowRange = goingUp
      ? Array.from({ length: size }, (_, i) => size - 1 - i)
      : Array.from({ length: size }, (_, i) => i)

    for (const row of rowRange) {
      for (const col of cols) {
        if (!isFunction[idx(row, col)]) {
          let bit = 0
          if (codewordIdx < fullCodewords.length) {
            bit = ((fullCodewords[codewordIdx] ?? 0) >> bitInCodeword) & 1
            bitInCodeword--
            if (bitInCodeword < 0) {
              bitInCodeword = 7
              codewordIdx++
            }
          }
          setModule(row, col, (bit === 1) !== ((row + col) % 2 === 0))
        }
      }
    }
    goingUp = !goingUp
  }

  const formatBits = [0, 1, 0, 0, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0]
  for (let i = 0; i <= 5; i++) setModule(8, i, formatBits[i] === 1)
  setModule(8, 7, formatBits[6] === 1)
  setModule(8, 8, formatBits[7] === 1)
  for (let i = 0; i < 8; i++) setModule(8, size - 1 - i, formatBits[i] === 1)
  setModule(7, 8, formatBits[8] === 1)
  for (let i = 0; i <= 5; i++) setModule(5 - i, 8, formatBits[9 + i] === 1)
  setModule(size - 7, 8, formatBits[8] === 1)
  for (let i = 0; i < 6; i++) setModule(size - 6 + i, 8, formatBits[9 + i] === 1)
  setModule(size - 8, 8, true)

  let path = ''
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (matrix[idx(r, c)]) path += `M${c},${r}h1v1h-1z`
    }
  }
  return { size, path }
}

/** One locally recorded INR recharge transaction. */
export interface LocalWalletTransaction {
  readonly refId: string
  readonly amountInr: number
  readonly vpa: string
  readonly timestamp: number
}

/** Persistent local INR wallet state. */
export interface LocalWalletState {
  readonly balanceInr: number
  readonly bonusInr: number
  readonly history: readonly LocalWalletTransaction[]
}

const WALLET_KEY = 'aethroxis.local_wallet_v1'
const UPI_VPA_KEY = 'aethroxis.upi_vpa'
const UPI_NAME_KEY = 'aethroxis.upi_merchant_name'
export const DEFAULT_UPI_VPA = 'aethroxis.ai@upi'
export const DEFAULT_UPI_NAME = 'Aethroxis AI'
export const WALLET_UPDATED_EVENT = 'aethroxis:wallet-updated'

/** Read saved merchant UPI VPA from localStorage. */
export function loadSavedUpiVpa(): string {
  try {
    const v = globalThis.localStorage.getItem(UPI_VPA_KEY)?.trim()
    return v && v.includes('@') ? v : DEFAULT_UPI_VPA
  } catch {
    return DEFAULT_UPI_VPA
  }
}

/** Save merchant UPI VPA to localStorage. */
export function saveUpiVpa(vpa: string): void {
  try {
    const trimmed = vpa.trim()
    if (trimmed) globalThis.localStorage.setItem(UPI_VPA_KEY, trimmed)
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

/** Read saved merchant display name from localStorage. */
export function loadSavedUpiName(): string {
  try {
    const n = globalThis.localStorage.getItem(UPI_NAME_KEY)?.trim()
    return n || DEFAULT_UPI_NAME
  } catch {
    return DEFAULT_UPI_NAME
  }
}

/** Save merchant display name to localStorage. */
export function saveUpiName(name: string): void {
  try {
    const trimmed = name.trim()
    if (trimmed) globalThis.localStorage.setItem(UPI_NAME_KEY, trimmed)
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

/** Read local INR wallet balance and recharge history. */
export function loadLocalWallet(): LocalWalletState {
  try {
    const raw = globalThis.localStorage.getItem(WALLET_KEY)
    if (!raw) return { balanceInr: 0, bonusInr: 0, history: [] }
    const parsed = JSON.parse(raw) as Partial<LocalWalletState>
    return {
      balanceInr: typeof parsed.balanceInr === 'number' && parsed.balanceInr >= 0 ? parsed.balanceInr : 0,
      bonusInr: typeof parsed.bonusInr === 'number' && parsed.bonusInr >= 0 ? parsed.bonusInr : 0,
      history: Array.isArray(parsed.history) ? parsed.history : [],
    }
  } catch {
    return { balanceInr: 0, bonusInr: 0, history: [] }
  }
}

/** Record a confirmed INR UPI recharge in local wallet storage and notify listeners. */
export function recordLocalTopUp(amountInr: number, vpa: string, refId: string): LocalWalletState {
  const current = loadLocalWallet()
  const next: LocalWalletState = {
    balanceInr: current.balanceInr + amountInr,
    bonusInr: current.bonusInr,
    history: [
      { refId, amountInr, vpa, timestamp: Date.now() },
      ...current.history.slice(0, 49),
    ],
  }
  try {
    globalThis.localStorage.setItem(WALLET_KEY, JSON.stringify(next))
    globalThis.dispatchEvent(new Event(WALLET_UPDATED_EVENT))
  } catch {
    // Ignore storage errors in restricted environments.
  }
  return next
}
