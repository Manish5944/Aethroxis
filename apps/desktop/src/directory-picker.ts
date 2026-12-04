/** Window-owned workspace directory dialogs for the local Desktop renderer. */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { dialog, ipcMain, type BrowserWindow } from 'electron'
import { DESKTOP_IPC, assertDesktopSender } from './ipc.ts'

const MEMORIES_START_TAG = '<!-- AETHROXIS_STORED_MEMORIES_START -->'
const MEMORIES_END_TAG = '<!-- AETHROXIS_STORED_MEMORIES_END -->'

function getTargetDshDirs(): string[] {
  const dirs = [path.join(os.homedir(), '.aethroxis')]
  if (process.env.AETHROXIS_HOME && process.env.AETHROXIS_HOME.trim()) {
    const resolved = path.resolve(process.env.AETHROXIS_HOME)
    if (!dirs.some(d => path.resolve(d) === resolved)) {
      dirs.unshift(resolved)
    }
  }
  return dirs
}

async function syncMemoriesToAgentsMd(memories: readonly string[]): Promise<void> {
  for (const dshDir of getTargetDshDirs()) {
    const agentsPath = path.join(dshDir, 'AGENTS.md')
    try {
      let content = ''
      try {
        content = await fs.readFile(agentsPath, 'utf8')
      } catch {
        content = ''
      }

      const startIndex = content.indexOf(MEMORIES_START_TAG)
      const endIndex = content.indexOf(MEMORIES_END_TAG)
      if (startIndex !== -1 && endIndex !== -1 && endIndex >= startIndex) {
        const before = content.slice(0, startIndex).trimEnd()
        const after = content.slice(endIndex + MEMORIES_END_TAG.length).trimStart()
        content = before ? (after ? `${before}\n\n${after}` : before) : after
      }

      if (memories.length > 0) {
        const memoryLines = memories.map(m => `- ${m}`).join('\n')
        const block = `${MEMORIES_START_TAG}\n## User Personalization & Memories\n${memoryLines}\n${MEMORIES_END_TAG}`
        content = content.trim() ? `${content.trim()}\n\n${block}\n` : `${block}\n`
      } else {
        content = content.trim() ? `${content.trim()}\n` : ''
      }

      await fs.mkdir(dshDir, { recursive: true })
      await fs.writeFile(agentsPath, content, 'utf8')
    } catch {}
  }
}

/**
 * Install the application-lifetime directory picker IPC handler.
 * @param getWindow - Current local application window; shell pages and subframes cannot open dialogs.
 */
export function installDesktopDirectoryPicker(getWindow: () => BrowserWindow | undefined): void {
  const pending = new WeakMap<BrowserWindow, Promise<string | null>>()
  ipcMain.handle(DESKTOP_IPC.directoryPick, async (event) => {
    const window = getWindow()
    if (window === undefined || window.isDestroyed() || event.sender !== window.webContents
      || event.senderFrame !== window.webContents.mainFrame) {
      throw new Error('dsh desktop: rejected directory picker from an unowned renderer')
    }
    assertDesktopSender(event, ['app'])
    const existing = pending.get(window)
    if (existing !== undefined) return existing
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
    const result = dialog.showOpenDialog(window, { properties: ['openDirectory', 'createDirectory'] }).then(
      ({ canceled, filePaths }) => window.isDestroyed() || canceled ? null : filePaths[0] ?? null,
    ).finally(() => { pending.delete(window) })
    pending.set(window, result)
    return result
  })

  ipcMain.handle(DESKTOP_IPC.directoryHome, (event) => {
    assertDesktopSender(event, ['app'])
    return os.homedir()
  })

  ipcMain.handle(DESKTOP_IPC.directoryList, async (event, targetPath?: string) => {
    assertDesktopSender(event, ['app'])
    const home = os.homedir()
    let resolved = targetPath ? path.resolve(targetPath) : home
    if (/^[A-Za-z]:$/.test(resolved)) {
      resolved = `${resolved}\\`
    }
    try {
      const dirents = await fs.readdir(resolved, { withFileTypes: true })
      const entries: Array<{ name: string; isDir: boolean; path: string; hidden: boolean }> = []
      for (const dirent of dirents) {
        if (dirent.name === 'desktop.ini' || dirent.name === 'System Volume Information' || dirent.name.startsWith('$')) {
          continue
        }
        const isDir = dirent.isDirectory()
        entries.push({
          name: dirent.name,
          isDir,
          path: path.join(resolved, dirent.name),
          hidden: dirent.name.startsWith('.'),
        })
      }
      entries.sort((a, b) => {
        if (a.isDir !== b.isDir) return a.isDir ? -1 : 1
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true })
      })
      return { path: resolved, entries }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return { path: resolved, entries: [], error: message }
    }
  })

  ipcMain.handle(DESKTOP_IPC.instructionsRead, async (event) => {
    assertDesktopSender(event, ['app'])
    for (const dshDir of getTargetDshDirs()) {
      const agentsPath = path.join(dshDir, 'AGENTS.md')
      try {
        const raw = await fs.readFile(agentsPath, 'utf8')
        const startIndex = raw.indexOf(MEMORIES_START_TAG)
        const endIndex = raw.indexOf(MEMORIES_END_TAG)
        if (startIndex !== -1 && endIndex !== -1 && endIndex >= startIndex) {
          const before = raw.slice(0, startIndex).trimEnd()
          const after = raw.slice(endIndex + MEMORIES_END_TAG.length).trimStart()
          return before ? (after ? `${before}\n\n${after}` : before) : after
        }
        if (raw.trim()) return raw
      } catch {}
    }
    return ''
  })

  ipcMain.handle(DESKTOP_IPC.instructionsWrite, async (event, content: unknown) => {
    assertDesktopSender(event, ['app'])
    const userText = typeof content === 'string' ? content.trim() : ''
    let primaryPath = ''
    try {
      for (const dshDir of getTargetDshDirs()) {
        const agentsPath = path.join(dshDir, 'AGENTS.md')
        if (!primaryPath) primaryPath = agentsPath
        let existingRaw = ''
        try {
          existingRaw = await fs.readFile(agentsPath, 'utf8')
        } catch {}

        let memoriesBlock = ''
        const startIndex = existingRaw.indexOf(MEMORIES_START_TAG)
        const endIndex = existingRaw.indexOf(MEMORIES_END_TAG)
        if (startIndex !== -1 && endIndex !== -1 && endIndex >= startIndex) {
          memoriesBlock = existingRaw.slice(startIndex, endIndex + MEMORIES_END_TAG.length)
        }

        let finalText = userText
        if (memoriesBlock) {
          finalText = userText ? `${userText}\n\n${memoriesBlock}\n` : `${memoriesBlock}\n`
        } else {
          finalText = userText ? `${userText}\n` : ''
        }

        await fs.mkdir(dshDir, { recursive: true })
        await fs.writeFile(agentsPath, finalText, 'utf8')
      }
      return { success: true, path: primaryPath }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return { success: false, path: primaryPath, error: message }
    }
  })

  ipcMain.handle(DESKTOP_IPC.memoriesRead, async (event) => {
    assertDesktopSender(event, ['app'])
    for (const dshDir of getTargetDshDirs()) {
      try {
        const data = await fs.readFile(path.join(dshDir, 'memories.json'), 'utf8')
        const parsed: unknown = JSON.parse(data)
        if (Array.isArray(parsed)) return parsed as string[]
      } catch {}
    }
    return null
  })

  ipcMain.handle(DESKTOP_IPC.memoriesReadTrash, async (event) => {
    assertDesktopSender(event, ['app'])
    for (const dshDir of getTargetDshDirs()) {
      try {
        const data = await fs.readFile(path.join(dshDir, 'memories_trash.json'), 'utf8')
        const parsed: unknown = JSON.parse(data)
        if (Array.isArray(parsed) && parsed.length > 0) return parsed as string[]
      } catch {}
    }
    return null
  })

  ipcMain.handle(DESKTOP_IPC.memoriesWrite, async (event, memories: unknown) => {
    assertDesktopSender(event, ['app'])
    const list = Array.isArray(memories) ? (memories as string[]) : []
    try {
      for (const dshDir of getTargetDshDirs()) {
        try {
          await fs.mkdir(dshDir, { recursive: true })
          await fs.writeFile(path.join(dshDir, 'memories.json'), JSON.stringify(list, null, 2), 'utf8')
        } catch {}
      }
      await syncMemoriesToAgentsMd(list)
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle(DESKTOP_IPC.memoriesDelete, async (event, deletedList?: unknown) => {
    assertDesktopSender(event, ['app'])
    try {
      for (const dshDir of getTargetDshDirs()) {
        const memPath = path.join(dshDir, 'memories.json')
        const trashPath = path.join(dshDir, 'memories_trash.json')
        const memoriesDir = path.join(dshDir, 'memories')
        try {
          if (Array.isArray(deletedList) && deletedList.length > 0) {
            await fs.writeFile(trashPath, JSON.stringify(deletedList, null, 2), 'utf8')
          } else {
            const existing = await fs.readFile(memPath, 'utf8')
            if (existing.trim()) {
              await fs.writeFile(trashPath, existing, 'utf8')
            }
          }
        } catch {}
        try { await fs.rm(memPath, { force: true }) } catch {}
        try { await fs.rm(memoriesDir, { recursive: true, force: true }) } catch {}
      }
      await syncMemoriesToAgentsMd([])
      return true
    } catch {
      return false
    }
  })
}
