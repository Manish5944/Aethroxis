/** Window-owned workspace directory dialogs for the local Desktop renderer. */

import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { dialog, ipcMain, type BrowserWindow } from 'electron'
import { DESKTOP_IPC, assertDesktopSender } from './ipc.ts'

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

  ipcMain.handle(DESKTOP_IPC.directoryHome, async (event) => {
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
    const agentsPath = path.join(os.homedir(), '.dsh', 'AGENTS.md')
    try {
      return await fs.readFile(agentsPath, 'utf8')
    } catch {
      return ''
    }
  })

  ipcMain.handle(DESKTOP_IPC.instructionsWrite, async (event, content: unknown) => {
    assertDesktopSender(event, ['app'])
    const text = typeof content === 'string' ? content : ''
    const dshDir = path.join(os.homedir(), '.dsh')
    const agentsPath = path.join(dshDir, 'AGENTS.md')
    try {
      await fs.mkdir(dshDir, { recursive: true })
      await fs.writeFile(agentsPath, text, 'utf8')
      if (process.env.DSH_HOME && path.resolve(process.env.DSH_HOME) !== path.resolve(dshDir)) {
        try {
          await fs.mkdir(process.env.DSH_HOME, { recursive: true })
          await fs.writeFile(path.join(process.env.DSH_HOME, 'AGENTS.md'), text, 'utf8')
        } catch {}
      }
      return { success: true, path: agentsPath }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return { success: false, path: agentsPath, error: message }
    }
  })

  ipcMain.handle(DESKTOP_IPC.memoriesRead, async (event) => {
    assertDesktopSender(event, ['app'])
    const memPath = path.join(os.homedir(), '.dsh', 'memories.json')
    try {
      const data = await fs.readFile(memPath, 'utf8')
      return JSON.parse(data) as string[]
    } catch {
      return null
    }
  })

  ipcMain.handle(DESKTOP_IPC.memoriesWrite, async (event, memories: unknown) => {
    assertDesktopSender(event, ['app'])
    const list = Array.isArray(memories) ? memories : []
    const dshDir = path.join(os.homedir(), '.dsh')
    const memPath = path.join(dshDir, 'memories.json')
    try {
      await fs.mkdir(dshDir, { recursive: true })
      await fs.writeFile(memPath, JSON.stringify(list, null, 2), 'utf8')
      if (process.env.DSH_HOME && path.resolve(process.env.DSH_HOME) !== path.resolve(dshDir)) {
        try {
          await fs.mkdir(process.env.DSH_HOME, { recursive: true })
          await fs.writeFile(path.join(process.env.DSH_HOME, 'memories.json'), JSON.stringify(list, null, 2), 'utf8')
        } catch {}
      }
      return true
    } catch {
      return false
    }
  })

  ipcMain.handle(DESKTOP_IPC.memoriesDelete, async (event) => {
    assertDesktopSender(event, ['app'])
    const dshDir = path.join(os.homedir(), '.dsh')
    const memPath = path.join(dshDir, 'memories.json')
    const memoriesDir = path.join(dshDir, 'memories')
    try {
      await fs.rm(memPath, { force: true })
      await fs.rm(memoriesDir, { recursive: true, force: true })
      if (process.env.DSH_HOME) {
        await fs.rm(path.join(process.env.DSH_HOME, 'memories.json'), { force: true })
        await fs.rm(path.join(process.env.DSH_HOME, 'memories'), { recursive: true, force: true })
      }
      return true
    } catch {
      return false
    }
  })
}
