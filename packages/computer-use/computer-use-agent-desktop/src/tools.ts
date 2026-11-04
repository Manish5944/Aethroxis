/**
 * Tool definitions for the agent-desktop native computer-use provider.
 * @module @deepseek-ai/dsh-computer-use-agent-desktop/tools
 */

import { defineTool, type ToolDefinition } from '@deepseek-ai/dsh-tools'
import { runAgentDesktopCommand } from './binary.ts'

/**
 * Format an agent-desktop envelope result as formatted JSON string for model consumption.
 * @param result - Envelope from CLI execution.
 * @returns Serialized JSON string.
 */
function formatResult(result: unknown): string {
  return JSON.stringify(result, null, 2)
}

/**
 * Create and return all computer-use desktop tools.
 * @returns Array of Cordis tool definitions for native desktop automation.
 */
export function createDesktopTools(): ToolDefinition[] {
  const snapshotTool = defineTool({
    name: 'desktop_snapshot',
    description: 'Capture the accessibility tree of native desktop applications as structured JSON with unique @ref IDs. '
      + 'Use this to see what windows, buttons, text fields, and menus are currently available.',
    parameters: {
      app: {
        type: 'string',
        description: 'Target application name (e.g. "Google Chrome", "Calculator", "Code", "Notepad"). If omitted, captures active window.',
      },
      interactive: {
        type: 'boolean',
        description: 'Filter to only interactive elements (buttons, inputs, links). Defaults to true.',
      },
      compact: {
        type: 'boolean',
        description: 'Omit empty and decorative layout containers to reduce token overhead. Defaults to true.',
      },
      skeleton: {
        type: 'boolean',
        description: 'Take a shallow structural snapshot of dense applications to discover top-level sections first.',
      },
      root: {
        type: 'string',
        description: 'Drill into a specific subtree reference (e.g. "@s8f3k2p9:e3") from a previous skeleton snapshot.',
      },
    },
    output: {
      schema: { type: 'string', description: 'Structured JSON accessibility tree with qualified @ref IDs' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const cliArgs: string[] = ['snapshot']
      if (args.app) cliArgs.push('--app', args.app)
      if (args.interactive ?? true) cliArgs.push('-i')
      if (args.compact ?? true) cliArgs.push('--compact')
      if (args.skeleton) cliArgs.push('--skeleton')
      if (args.root) cliArgs.push('--root', args.root)

      const result = await runAgentDesktopCommand(cliArgs)
      return formatResult(result)
    },
  })

  const clickTool = defineTool({
    name: 'desktop_click',
    description: 'Click a native desktop UI element by its qualified @<snapshot_id>:eN reference (e.g. "@s8f3k2p9:e12"). '
      + 'Executes reliably through accessibility press actions without guessing pixel coordinates.',
    parameters: {
      ref: {
        type: 'string',
        required: true,
        description: 'The exact qualified element reference from the latest desktop_snapshot (e.g. "@s8f3k2p9:e5").',
      },
      headed: {
        type: 'boolean',
        description: 'Perform a physical mouse click instead of headless semantic delivery. Defaults to false.',
      },
    },
    output: {
      schema: { type: 'string', description: 'Action result envelope indicating delivery and post-state' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const cliArgs: string[] = ['click', args.ref]
      if (args.headed) cliArgs.push('--headed')

      const result = await runAgentDesktopCommand(cliArgs)
      return formatResult(result)
    },
  })

  const typeTool = defineTool({
    name: 'desktop_type',
    description: 'Insert text into a target desktop element or currently focused input field.',
    parameters: {
      text: {
        type: 'string',
        required: true,
        description: 'The text to type into the element.',
      },
      ref: {
        type: 'string',
        description: 'Optional qualified element ref (e.g. "@s8f3k2p9:e4") to type into directly.',
      },
      app: {
        type: 'string',
        description: 'Optional target application name to receive the typed text.',
      },
    },
    output: {
      schema: { type: 'string', description: 'Action result envelope' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const cliArgs: string[] = ['type', args.text]
      if (args.ref) cliArgs.push(args.ref)
      if (args.app) cliArgs.push('--app', args.app)

      const result = await runAgentDesktopCommand(cliArgs)
      return formatResult(result)
    },
  })

  const pressKeyTool = defineTool({
    name: 'desktop_press_key',
    description: 'Send a keyboard shortcut or key combination (e.g. "return", "escape", "tab", "space", "ctrl+c", "alt+f4").',
    parameters: {
      key: {
        type: 'string',
        required: true,
        description: 'Key or combination (return, escape, tab, space, delete, up, down, left, right, f1-f12, ctrl+c, alt+tab).',
      },
    },
    output: {
      schema: { type: 'string', description: 'Action result envelope' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const result = await runAgentDesktopCommand(['press', args.key])
      return formatResult(result)
    },
  })

  const launchAppTool = defineTool({
    name: 'desktop_launch_app',
    description: 'Launch a desktop application by name or path and bring its window to the foreground.',
    parameters: {
      app: {
        type: 'string',
        required: true,
        description: 'Application name or executable path (e.g. "Google Chrome", "Calculator", "Notepad", "Code").',
      },
      activate: {
        type: 'boolean',
        description: 'Wait until the application window is created and focused. Defaults to true.',
      },
    },
    output: {
      schema: { type: 'string', description: 'Launch result envelope with process info' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const cliArgs: string[] = ['launch', args.app]
      if (args.activate ?? true) cliArgs.push('--activate')

      const result = await runAgentDesktopCommand(cliArgs)
      return formatResult(result)
    },
  })

  const closeAppTool = defineTool({
    name: 'desktop_close_app',
    description: 'Gracefully quit or forcefully close a running desktop application.',
    parameters: {
      app: {
        type: 'string',
        required: true,
        description: 'Name of the application to quit.',
      },
      force: {
        type: 'boolean',
        description: 'Forcefully terminate the process if it does not exit gracefully.',
      },
    },
    output: {
      schema: { type: 'string', description: 'Close result envelope' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const cliArgs: string[] = ['close-app', args.app]
      if (args.force) cliArgs.push('--force')

      const result = await runAgentDesktopCommand(cliArgs)
      return formatResult(result)
    },
  })

  const listAppsTool = defineTool({
    name: 'desktop_list_apps',
    description: 'List all running GUI desktop applications and visible windows on this machine.',
    parameters: {
      app: {
        type: 'string',
        description: 'Optional filter by application name.',
      },
    },
    output: {
      schema: { type: 'string', description: 'List of running applications and windows in JSON' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const cliArgs: string[] = ['list-apps']
      if (args.app) cliArgs.push('--app', args.app)

      const result = await runAgentDesktopCommand(cliArgs)
      return formatResult(result)
    },
  })

  const waitTool = defineTool({
    name: 'desktop_wait',
    description: 'Wait for a specified duration in milliseconds or for a specific UI element/window change.',
    parameters: {
      timeMs: {
        type: 'number',
        description: 'Duration to wait in milliseconds (e.g. 1000).',
      },
      element: {
        type: 'string',
        description: 'Optional qualified element ref to wait for actionable state.',
      },
      timeoutMs: {
        type: 'number',
        description: 'Maximum timeout in milliseconds before giving up. Defaults to 5000.',
      },
    },
    output: {
      schema: { type: 'string', description: 'Wait result envelope' },
      render: (_args, value) => [{ type: 'text', text: value }],
    },
    async execute(args) {
      const cliArgs: string[] = ['wait']
      if (args.timeMs !== undefined) cliArgs.push(String(args.timeMs))
      if (args.element) cliArgs.push('--element', args.element, '--predicate', 'actionable')
      if (args.timeoutMs !== undefined) cliArgs.push('--timeout', String(args.timeoutMs))

      const result = await runAgentDesktopCommand(cliArgs, (args.timeoutMs ?? 5000) + 2000)
      return formatResult(result)
    },
  })

  return [
    snapshotTool,
    clickTool,
    typeTool,
    pressKeyTool,
    launchAppTool,
    closeAppTool,
    listAppsTool,
    waitTool,
  ]
}
