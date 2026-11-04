/** Load xterm only after a terminal body or screen is mounted. */
import { lazy, Suspense, type ReactNode } from 'react'
import type { TerminalBodyProps } from './terminal.tsx'
import type { TerminalView, TerminalViewState } from '@deepseek-ai/dsh-api-terminal-controller/client'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'

const loadTerminal = () => import('./terminal.tsx')
const LoadedTerminalBody = lazy(async () => ({ default: (await loadTerminal()).TerminalBody }))
const LoadedTerminalScreen = lazy(async () => ({ default: (await loadTerminal()).TerminalScreen }))

/**
 * Suspend while the package-local terminal chunk arrives.
 * @param props - Terminal body props supplied by the sidebar slot.
 * @returns the deferred terminal renderer.
 */
export function LazyTerminalBody(props: TerminalBodyProps): ReactNode {
  return <Suspense fallback={null}><LoadedTerminalBody {...props} /></Suspense>
}

/**
 * Suspend while the package-local terminal chunk arrives.
 * @param props - Terminal screen props.
 * @returns the deferred terminal screen renderer.
 */
export function LazyTerminalScreen(props: {
  readonly state: TerminalViewState
  readonly model: TerminalView
  readonly visible: boolean
  readonly label: string
  readonly theme: ThemeSnapshot
}): ReactNode {
  return <Suspense fallback={null}><LoadedTerminalScreen {...props} /></Suspense>
}
