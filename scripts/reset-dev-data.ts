/** Reset all local development user data, sessions, credentials, and cache. */

import { existsSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

const REPOSITORY_ROOT = resolve(import.meta.dirname, '..')
const DEV_HOME = join(REPOSITORY_ROOT, 'apps', 'desktop', '.desktop-build', 'development', 'home')
const DEV_USER_DATA = join(REPOSITORY_ROOT, 'apps', 'desktop', '.desktop-build', 'development', 'electron-user-data')
const USER_DSH = join(homedir(), '.aethroxis')

function safeRemove(path: string): void {
  if (existsSync(path)) {
    try {
      rmSync(path, { recursive: true, force: true })
      console.log(`[reset-data] Removed: ${path}`)
    } catch (err: unknown) {
      console.warn(`[reset-data] Could not remove ${path}:`, err)
    }
  }
}

console.log('Resetting development data...')

// 1. Remove development home data
for (const item of ['sessions', 'storages', 'attachments', 'cache', 'llm-deepseek', '.credentials.yaml', '.credentials.yaml.bak', '.anonymous-user-id']) {
  safeRemove(join(DEV_HOME, item))
}

// 2. Remove Electron user data
safeRemove(DEV_USER_DATA)

// 3. Remove user .dsh credentials and sessions
for (const item of ['sessions', 'storages', '.credentials.yaml', '.credentials.yaml.bak', '.anonymous-user-id']) {
  safeRemove(join(USER_DSH, item))
}

console.log('Reset complete! Next launch will prompt for fresh login.')
