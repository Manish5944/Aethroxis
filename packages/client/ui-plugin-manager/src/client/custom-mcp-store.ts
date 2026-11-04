/**
 * Store and helpers for user-configured custom MCP servers.
 * Persists servers in localStorage and generates cordis.yml configuration snippets.
 */

export interface CustomMcpServerConfig {
  readonly id: string
  readonly serverName: string
  readonly transport: 'stdio' | 'streamable-http'
  readonly command?: string | undefined
  readonly args?: readonly string[] | undefined
  readonly env?: Readonly<Record<string, string>> | undefined
  readonly cwd?: string | undefined
  readonly url?: string | undefined
  readonly headers?: Readonly<Record<string, string>> | undefined
  readonly toolCallTimeoutMs?: number | undefined
  readonly failOnStartupError?: boolean | undefined
  readonly maxInstructionBytes?: number | undefined
  readonly reconnect?: {
    readonly enabled?: boolean | undefined
    readonly initialDelayMs?: number | undefined
    readonly maxDelayMs?: number | undefined
    readonly maxAttempts?: number | undefined
  } | undefined
  readonly enabled: boolean
  readonly createdAt: number
}

const STORAGE_KEY = 'dsh.custom_mcp_servers'

/**
 * Load all custom MCP servers from local storage.
 * @returns list of configured custom MCP servers.
 */
export function loadCustomMcpServers(): readonly CustomMcpServerConfig[] {
  if (typeof window === 'undefined' || !window.localStorage) return []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed as CustomMcpServerConfig[]
  } catch {
    return []
  }
}

/**
 * Persist custom MCP servers to local storage.
 * @param servers - updated server list.
 */
export function persistCustomMcpServers(servers: readonly CustomMcpServerConfig[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(servers))
  } catch {
    // Ignore storage quota or serialization errors
  }
}

/**
 * Add or update a custom MCP server.
 * @param server - server configuration to save.
 * @returns updated list of custom MCP servers.
 */
export function saveCustomMcpServer(server: CustomMcpServerConfig): readonly CustomMcpServerConfig[] {
  const current = loadCustomMcpServers()
  const exists = current.some(item => item.id === server.id || item.serverName === server.serverName)
  const updated = exists
    ? current.map(item => (item.id === server.id || item.serverName === server.serverName ? server : item))
    : [...current, server]
  persistCustomMcpServers(updated)
  return updated
}

/**
 * Remove a custom MCP server by id.
 * @param id - server id to remove.
 * @returns updated list of custom MCP servers.
 */
export function deleteCustomMcpServer(id: string): readonly CustomMcpServerConfig[] {
  const current = loadCustomMcpServers()
  const updated = current.filter(item => item.id !== id)
  persistCustomMcpServers(updated)
  return updated
}

/**
 * Toggle the enabled state of a custom MCP server.
 * @param id - server id.
 * @param enabled - whether the server is enabled.
 * @returns updated list of custom MCP servers.
 */
export function toggleCustomMcpServer(id: string, enabled: boolean): readonly CustomMcpServerConfig[] {
  const current = loadCustomMcpServers()
  const updated = current.map(item => (item.id === id ? { ...item, enabled } : item))
  persistCustomMcpServers(updated)
  return updated
}

/**
 * Format a custom MCP server as a valid cordis.yml plugin entry.
 * @param server - custom MCP server configuration.
 * @returns formatted YAML configuration string.
 */
export function formatMcpYaml(server: CustomMcpServerConfig): string {
  const lines: string[] = [
    `- id: mcp-${server.serverName}`,
    `  name: '@deepseek-ai/dsh-mcp-client'`,
    `  config:`,
    `    serverName: ${server.serverName}`,
    `    transport: ${server.transport}`,
  ]

  if (server.transport === 'stdio') {
    lines.push(`    command: ${server.command ?? ''}`)
    if (server.args && server.args.length > 0) {
      lines.push(`    args: [${server.args.map(a => JSON.stringify(a)).join(', ')}]`)
    }
    if (server.cwd && server.cwd.trim() !== '') {
      lines.push(`    cwd: ${server.cwd.trim()}`)
    }
    if (server.env && Object.keys(server.env).length > 0) {
      lines.push(`    env:`)
      for (const [key, val] of Object.entries(server.env)) {
        lines.push(`      ${key}: ${JSON.stringify(val)}`)
      }
    }
  } else {
    lines.push(`    url: ${server.url ?? ''}`)
    if (server.headers && Object.keys(server.headers).length > 0) {
      lines.push(`    headers:`)
      for (const [key, val] of Object.entries(server.headers)) {
        lines.push(`      ${key}: ${JSON.stringify(val)}`)
      }
    }
  }

  if (server.toolCallTimeoutMs !== undefined && server.toolCallTimeoutMs !== 60_000) {
    lines.push(`    toolCallTimeoutMs: ${server.toolCallTimeoutMs}`)
  }
  if (server.failOnStartupError) {
    lines.push(`    failOnStartupError: true`)
  }
  if (server.maxInstructionBytes !== undefined && server.maxInstructionBytes !== 32_768) {
    lines.push(`    maxInstructionBytes: ${server.maxInstructionBytes}`)
  }

  if (server.reconnect) {
    const r = server.reconnect
    const customReconnect = r.enabled === false
      || (r.initialDelayMs !== undefined && r.initialDelayMs !== 500)
      || (r.maxDelayMs !== undefined && r.maxDelayMs !== 30_000)
      || (r.maxAttempts !== undefined && r.maxAttempts !== 10)

    if (customReconnect) {
      lines.push(`    reconnect:`)
      if (r.enabled !== undefined) lines.push(`      enabled: ${r.enabled}`)
      if (r.initialDelayMs !== undefined) lines.push(`      initialDelayMs: ${r.initialDelayMs}`)
      if (r.maxDelayMs !== undefined) lines.push(`      maxDelayMs: ${r.maxDelayMs}`)
      if (r.maxAttempts !== undefined) lines.push(`      maxAttempts: ${r.maxAttempts}`)
    }
  }

  return lines.join('\n')
}
