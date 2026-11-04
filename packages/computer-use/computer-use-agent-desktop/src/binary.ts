/**
 * Locate and execute the native agent-desktop binary across platforms.
 * @module @deepseek-ai/dsh-computer-use-agent-desktop/binary
 */

import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

/** Standard JSON response envelope returned by all agent-desktop commands. */
export interface AgentDesktopEnvelope<T = unknown> {
  readonly version?: string
  readonly ok: boolean
  readonly command?: string
  readonly data?: T
  readonly error?: {
    readonly code: string
    readonly message: string
    readonly disposition?: {
      readonly delivery?: string
      readonly retry?: string
    }
    readonly details?: Record<string, unknown>
  }
}

/**
 * Locate the agent-desktop binary from environment, local node_modules, or PATH.
 * @returns Executable path or command name.
 */
export function resolveAgentDesktopBinary(): string {
  if (process.env.AGENT_DESKTOP_BIN && existsSync(process.env.AGENT_DESKTOP_BIN)) {
    return process.env.AGENT_DESKTOP_BIN
  }

  const isWindows = process.platform === 'win32'
  const binaryName = isWindows ? 'agent-desktop.cmd' : 'agent-desktop'

  // Candidate paths within the monorepo workspace
  const candidateDirs = [
    resolve(import.meta.dirname, '..', 'node_modules', '.bin'),
    resolve(import.meta.dirname, '..', '..', '..', 'node_modules', '.bin'),
    resolve(import.meta.dirname, '..', '..', '..', 'node_modules', 'agent-desktop', 'bin'),
  ]

  for (const dir of candidateDirs) {
    const candidate = join(dir, binaryName)
    if (existsSync(candidate)) {
      return candidate
    }
  }

  return 'agent-desktop'
}

/**
 * Execute an agent-desktop command and parse its JSON envelope.
 * @param args - Command line arguments passed to agent-desktop.
 * @param timeoutMs - Maximum execution time in milliseconds.
 * @returns Parsed JSON envelope.
 */
export async function runAgentDesktopCommand<T = unknown>(
  args: readonly string[],
  timeoutMs = 30_000,
): Promise<AgentDesktopEnvelope<T>> {
  const binary = resolveAgentDesktopBinary()
  const isWindows = process.platform === 'win32'

  try {
    const { stdout } = await execFileAsync(binary, args, {
      timeout: timeoutMs,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true,
      shell: isWindows,
    })

    const trimmed = stdout.trim()
    if (!trimmed) {
      return {
        ok: false,
        error: {
          code: 'EMPTY_OUTPUT',
          message: 'agent-desktop returned empty output',
        },
      }
    }

    return JSON.parse(trimmed) as AgentDesktopEnvelope<T>
  } catch (error: unknown) {
    const err = error as { stdout?: string; stderr?: string; message?: string }
    if (err.stdout && err.stdout.trim().startsWith('{')) {
      try {
        return JSON.parse(err.stdout.trim()) as AgentDesktopEnvelope<T>
      } catch {
        /* Fall through to generic error report */
      }
    }

    return {
      ok: false,
      error: {
        code: 'EXECUTION_FAILED',
        message: err.stderr?.trim() || err.message || String(error),
      },
    }
  }
}
