import { Context } from '@aethroxis/cordis'
import { onTestFinished } from 'vitest'
import SessionStore from '@aethroxis/session'
import FileSystem from '@aethroxis/fs-local'
import Subprocess from '@aethroxis/subprocess-local'
import Sandbox from '@aethroxis/sandbox-local'
import SandboxPolicy from '@aethroxis/sandbox-policy'
import SessionProjections from '@aethroxis/session-projection'
import type { SandboxMode } from '@aethroxis/sandbox'
import NodeRuntime from '../src/index.ts'
import type { Config } from '../src/index.ts'

export async function mountRuntime(ctx: Context, config: Config = {}, policy: { mode?: SandboxMode; workspaceRoot?: string } = {}) {
  onTestFinished(async () => { await ctx.fiber.dispose() })
  if (!ctx.get('sessions')) await ctx.plugin(SessionStore)
  if (!ctx.get('fs')) await ctx.plugin(FileSystem)
  if (!ctx.get('subprocess')) await ctx.plugin(Subprocess)
  if (!ctx.get('sandbox')) await ctx.plugin(Sandbox, {})
  if (!ctx.get('sessionProjections')) await ctx.plugin(SessionProjections)
  if (!ctx.get('sandboxPolicy')) await ctx.plugin(SandboxPolicy, { mode: 'danger-full-access', ...policy })
  const fiber = await ctx.plugin(NodeRuntime, config)
  return { runtime: ctx.ptcRuntime as NodeRuntime, fiber }
}
