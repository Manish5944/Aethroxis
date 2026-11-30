import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { ClientTerminals } from '@deepseek-ai/dsh-api-terminal-controller/client'
import type { ThemeSnapshot } from '@deepseek-ai/dsh-client-ui-theme/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { LazyTerminalScreen } from './LazyTerminalBody.tsx'
import { bottomPanelStore, type BottomTab } from './bottom-panel-store.ts'
import { TerminalIcon } from './TerminalIcon.tsx'
import css from './BottomTerminalPanel.module.css'

export interface BottomTerminalPanelProps {
  readonly webTerminals: ClientTerminals
  readonly theme: ThemeSnapshot
  readonly getSessionId: () => SessionId | undefined
  readonly getCwd: () => string | undefined
  readonly getTheme: () => ThemeSnapshot
  readonly subscribeTheme: (listener: (theme: ThemeSnapshot) => void) => () => void
}

function BottomTabChip({
  tab,
  active,
  sessionId,
  webTerminals,
  onSelect,
  onClose,
}: {
  readonly tab: BottomTab
  readonly active: boolean
  readonly sessionId: SessionId | undefined
  readonly webTerminals: ClientTerminals
  readonly onSelect: () => void
  readonly onClose: () => void
}): ReactNode {
  const model = useMemo(() => {
    if (sessionId === undefined) return undefined
    return webTerminals.view(sessionId, tab.id, tab.id)
  }, [sessionId, tab.id, webTerminals])

  const liveTitle = useSyncExternalStore(
    cb => model?.state.subscribe(cb) ?? (() => {}),
    () => model?.state.getSnapshot().info?.title ?? model?.state.getSnapshot().title,
  )

  const title = liveTitle ?? tab.title

  return (
    <div
      role="button"
      tabIndex={0}
      className={`${css.tab} ${active ? css.tabActive : ''}`}
      onClick={onSelect}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onSelect() }}
    >
      <span className={css.tabIcon} aria-hidden="true">
        <TerminalIcon />
      </span>
      <span className={css.tabTitle} title={title}>
        {title}
      </span>
      <button
        type="button"
        className={css.tabCloseBtn}
        aria-label={`Close ${title}`}
        onClick={(e) => {
          e.stopPropagation()
          onClose()
        }}
      >
        <svg width="10" height="10" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8">
          <line x1="2" y1="2" x2="10" y2="10" />
          <line x1="10" y1="2" x2="2" y2="10" />
        </svg>
      </button>
    </div>
  )
}

function TabScreen({
  tab,
  sessionId,
  webTerminals,
  theme,
  visible,
}: {
  readonly tab: BottomTab
  readonly sessionId: SessionId | undefined
  readonly webTerminals: ClientTerminals
  readonly theme: ThemeSnapshot
  readonly visible: boolean
}): ReactNode {
  const model = useMemo(() => {
    if (sessionId === undefined) return undefined
    return webTerminals.view(sessionId, tab.id, tab.id)
  }, [sessionId, tab.id, webTerminals])

  useEffect(() => model?.mount(), [model])

  const state = useSyncExternalStore(
    cb => model?.state.subscribe(cb) ?? (() => {}),
    () => model?.state.getSnapshot() ?? { phase: 'idle' as const, writable: false },
  )

  if (model === undefined) {
    return (
      <div className={css.screenMessage}>
        <span>Session initializing...</span>
      </div>
    )
  }

  if (state.info === undefined && (state.phase === 'loading' || state.phase === 'creating' || state.phase === 'idle')) {
    return (
      <div className={css.screenMessage}>
        <span>Starting terminal...</span>
      </div>
    )
  }

  const label = state.info?.title ?? state.title ?? tab.title

  return (
    <LazyTerminalScreen
      state={state}
      model={model}
      visible={visible}
      label={label}
      theme={theme}
    />
  )
}

export function BottomTerminalPanel({
  webTerminals,
  getSessionId,
  getCwd,
  getTheme,
  subscribeTheme,
}: BottomTerminalPanelProps): ReactNode {
  const panelState = useSyncExternalStore(
    cb => bottomPanelStore.subscribe(cb),
    () => bottomPanelStore.getSnapshot(),
  )
  const [theme, setTheme] = useState(getTheme)

  useEffect(() => subscribeTheme((next) => { setTheme(next) }), [subscribeTheme])

  const sessionId = getSessionId()
  const cwd = getCwd()

  // Window holds synchronization so processes aren't killed while bottom panel is open
  useEffect(() => {
    if (!panelState.isOpen || sessionId === undefined || panelState.tabs.length === 0) return
    webTerminals.retainTabs(panelState.tabs.map(t => ({
      sessionId,
      tabId: t.id,
      contentId: t.id,
    })))
  }, [panelState.isOpen, panelState.tabs, sessionId, webTerminals])

  // Drag-to-resize handling
  const draggingRef = useRef(false)
  const startYRef = useRef(0)
  const startHeightRef = useRef(0)

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    draggingRef.current = true
    startYRef.current = e.clientY
    startHeightRef.current = panelState.height
  }, [panelState.height])

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    const dy = startYRef.current - e.clientY // dragging up increases height
    bottomPanelStore.setHeight(startHeightRef.current + dy)
  }, [])

  const onPointerUp = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return
    draggingRef.current = false
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
  }, [])

  if (!panelState.isOpen) return null

  return (
    <section className={css.panel} style={{ height: panelState.height }} data-bottom-terminal-panel>
      <div
        className={css.resizeHandle}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      />
      <header className={css.header}>
        <div className={css.tabBar}>
          {panelState.tabs.map(tab => (
            <BottomTabChip
              key={tab.id}
              tab={tab}
              active={tab.id === panelState.activeTabId}
              sessionId={sessionId}
              webTerminals={webTerminals}
              onSelect={() => { bottomPanelStore.selectTab(tab.id) }}
              onClose={() => {
                if (sessionId !== undefined) {
                  webTerminals.close(sessionId, tab.id, tab.id)
                }
                bottomPanelStore.closeTab(tab.id)
              }}
            />
          ))}
          <button
            type="button"
            className={css.addBtn}
            aria-label="New terminal"
            title="New terminal tab"
            onClick={() => { bottomPanelStore.addTab(cwd) }}
          >
            <svg width="13" height="13" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8">
              <line x1="6" y1="2" x2="6" y2="10" />
              <line x1="2" y1="6" x2="10" y2="6" />
            </svg>
          </button>
        </div>
        <div className={css.actions}>
          <button
            type="button"
            className={css.collapseBtn}
            aria-label="Hide bottom panel"
            title="Hide bottom panel (Ctrl+J)"
            onClick={() => { bottomPanelStore.close() }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
        </div>
      </header>
      <div className={css.body}>
        {panelState.tabs.map(tab => (
          <div
            key={tab.id}
            className={css.screenWrap}
            style={{ display: tab.id === panelState.activeTabId ? 'block' : 'none' }}
          >
            <TabScreen
              tab={tab}
              sessionId={sessionId}
              webTerminals={webTerminals}
              theme={theme}
              visible={tab.id === panelState.activeTabId}
            />
          </div>
        ))}
      </div>
    </section>
  )
}

/**
 * Slot component representing the bottom panel.
 * @param props - Injected terminal and theme context.
 * @returns React node for the bottom terminal panel.
 */
export function BottomTerminalSlot(props: BottomTerminalPanelProps): ReactNode {
  return <BottomTerminalPanel {...props} />
}
