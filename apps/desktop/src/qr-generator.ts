/**
 * Compact, self-contained QR Code generator in TypeScript.
 * Generates standards-compliant QR Code SVGs for UPI payments (Version 1 to 6, Byte Mode, Ecc Low/Medium).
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
  const logX = GF256_LOG[x] ?? 0
  const logY = GF256_LOG[y] ?? 0
  return GF256_EXP[logX + logY] ?? 0
}

function rsCompute(data: Uint8Array, numEc: number): Uint8Array {
  const gen = new Uint8Array(numEc + 1)
  gen[0] = 1
  for (let i = 0; i < numEc; i++) {
    const root = GF256_EXP[i] ?? 0
    for (let j = i + 1; j > 0; j--) {
      const prevGen = gen[j - 1] ?? 0
      const currentGen = gen[j] ?? 0
      gen[j] = currentGen ^ gfMul(prevGen, root)
    }
  }

  const remainder = new Uint8Array(numEc)
  for (let i = 0; i < data.length; i++) {
    const dVal = data[i] ?? 0
    const rVal = remainder[0] ?? 0
    const factor = dVal ^ rVal
    for (let j = 0; j < numEc - 1; j++) {
      const rNext = remainder[j + 1] ?? 0
      const gNext = gen[j + 1] ?? 0
      remainder[j] = rNext ^ gfMul(gNext, factor)
    }
    const gLast = gen[numEc] ?? 0
    remainder[numEc - 1] = gfMul(gLast, factor)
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

const VERSION_SPECS: VersionSpec[] = [
  { ver: 1, total: 26, ec: 7, size: 21, align: [] },
  { ver: 2, total: 44, ec: 10, size: 25, align: [6, 18] },
  { ver: 3, total: 70, ec: 15, size: 29, align: [6, 22] },
  { ver: 4, total: 100, ec: 20, size: 33, align: [6, 26] },
  { ver: 5, total: 134, ec: 26, size: 37, align: [6, 30] },
  { ver: 6, total: 172, ec: 36, size: 41, align: [6, 34] },
]

export function generateQrSvg(text: string, pixelSize = 220): string {
  const encoder = new TextEncoder()
  const rawBytes = encoder.encode(text)
  const dataLen = rawBytes.length

  let spec: VersionSpec = VERSION_SPECS[0] ?? { ver: 1, total: 26, ec: 7, size: 21, align: [] }
  for (const v of VERSION_SPECS) {
    const dataCap = v.total - v.ec - 3
    if (dataCap >= dataLen) {
      spec = v
      break
    }
  }

  const numData = spec.total - spec.ec
  const buffer = new Uint8Array(numData)
  let bitIdx = 0

  function writeBits(val: number, len: number): void {
    for (let i = len - 1; i >= 0; i--) {
      const bit = (val >> i) & 1
      const byteOffset = bitIdx >> 3
      const currentByte = buffer[byteOffset] ?? 0
      buffer[byteOffset] = currentByte | (bit << (7 - (bitIdx & 7)))
      bitIdx++
    }
  }

  writeBits(0b0100, 4)
  writeBits(dataLen, 8)
  for (const b of rawBytes) writeBits(b, 8)
  const termLen = Math.min(4, numData * 8 - bitIdx)
  writeBits(0, termLen)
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

  const size = spec.size
  const matrix: boolean[][] = Array.from({ length: size }, () => Array.from({ length: size }, () => false))
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array.from({ length: size }, () => false))

  function setFinder(r0: number, c0: number): void {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const row = r0 + r
        const col = c0 + c
        if (row >= 0 && row < size && col >= 0 && col < size) {
          const fnRow = isFunction[row]
          const mRow = matrix[row]
          if (fnRow) fnRow[col] = true
          if (r >= 0 && r <= 6 && c >= 0 && c <= 6) {
            const isBorderOrCenter = r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4)
            if (mRow) mRow[col] = isBorderOrCenter
          } else if (mRow) {
            mRow[col] = false
          }
        }
      }
    }
  }

  setFinder(0, 0)
  setFinder(0, size - 7)
  setFinder(size - 7, 0)

  for (let i = 8; i < size - 8; i++) {
    const fnRow6 = isFunction[6]
    const mRow6 = matrix[6]
    const fnRowI = isFunction[i]
    const mRowI = matrix[i]
    if (fnRow6) fnRow6[i] = true
    if (mRow6) mRow6[i] = i % 2 === 0
    if (fnRowI) fnRowI[6] = true
    if (mRowI) mRowI[6] = i % 2 === 0
  }

  if (spec.align.length > 0) {
    const coords = spec.align
    for (const r of coords) {
      for (const c of coords) {
        const fnRowR = isFunction[r]
        if (fnRowR && fnRowR[c]) continue
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const fnR = isFunction[r + dr]
            const mR = matrix[r + dr]
            if (fnR) fnR[c + dc] = true
            if (mR) mR[c + dc] = Math.max(Math.abs(dr), Math.abs(dc)) !== 1
          }
        }
      }
    }
  }

  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      const fnRow8 = isFunction[8]
      const fnRowI = isFunction[i]
      if (fnRow8) fnRow8[i] = true
      if (fnRowI) fnRowI[8] = true
    }
  }
  for (let i = 0; i < 8; i++) {
    const fnRow8 = isFunction[8]
    const fnRowSize = isFunction[size - 1 - i]
    if (fnRow8) fnRow8[size - 1 - i] = true
    if (fnRowSize) fnRowSize[8] = true
  }
  const fnDark = isFunction[size - 8]
  if (fnDark) fnDark[8] = true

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
        const fnRow = isFunction[row]
        const mRow = matrix[row]
        if (fnRow && !fnRow[col] && mRow) {
          let bit = 0
          if (codewordIdx < fullCodewords.length) {
            const cw = fullCodewords[codewordIdx] ?? 0
            bit = (cw >> bitInCodeword) & 1
            bitInCodeword--
            if (bitInCodeword < 0) {
              bitInCodeword = 7
              codewordIdx++
            }
          }
          const mask = (row + col) % 2 === 0
          mRow[col] = (bit === 1) !== mask
        }
      }
    }
    goingUp = !goingUp
  }

  const formatBits = [0, 1, 0, 0, 0, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0]
  const mRow8 = matrix[8]
  const mRow7 = matrix[7]
  if (mRow8) {
    for (let i = 0; i <= 5; i++) mRow8[i] = formatBits[i] === 1
    mRow8[7] = formatBits[6] === 1
    mRow8[8] = formatBits[7] === 1
    for (let i = 0; i < 8; i++) mRow8[size - 1 - i] = formatBits[i] === 1
  }
  if (mRow7) mRow7[8] = formatBits[8] === 1
  for (let i = 0; i <= 5; i++) {
    const row = matrix[5 - i]
    if (row) row[8] = formatBits[9 + i] === 1
  }
  const mRowS7 = matrix[size - 7]
  if (mRowS7) mRowS7[8] = formatBits[8] === 1
  for (let i = 0; i < 6; i++) {
    const row = matrix[size - 6 + i]
    if (row) row[8] = formatBits[9 + i] === 1
  }
  const mRowS8 = matrix[size - 8]
  if (mRowS8) mRowS8[8] = true

  let path = ''
  for (let r = 0; r < size; r++) {
    const row = matrix[r]
    for (let c = 0; c < size; c++) {
      if (row && row[c]) {
        path += `M${c},${r}h1v1h-1z `
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${size + 4} ${size + 4}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges">
    <rect x="-2" y="-2" width="${size + 4}" height="${size + 4}" fill="#ffffff" rx="1"/>
    <path d="${path}" fill="#111827"/>
  </svg>`
}
