import { Context } from '@aethroxis/cordis'
import Sandbox from '@aethroxis/sandbox-local'
import SandboxPolicy from '@aethroxis/sandbox-policy'
import SessionProjections from '@aethroxis/session-projection'
import { onTestFinished } from 'vitest'
import type { SandboxMode } from '@aethroxis/sandbox'

/** Mount the Python runtime's policy and confinement providers with owned teardown. */
export async function createRuntimeContext(policy: { mode?: SandboxMode; workspaceRoot?: string } = {}): Promise<Context> {
  const ctx = new Context()
  onTestFinished(async () => { await ctx.fiber.dispose() })
  await ctx.plugin(Sandbox, {})
  await ctx.plugin(SessionProjections)
  await ctx.plugin(SandboxPolicy, { mode: 'danger-full-access', ...policy })
  return ctx
}
