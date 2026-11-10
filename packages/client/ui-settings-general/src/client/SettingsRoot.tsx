/**
 * Settings shell root: the sidebar-foot trigger row plus the centered modal
 * panel (figma 2552:26025, 760x500) with the section nav rail. The shell is
 * a pure composition face — slot-owned text (trigger label, panel title,
 * close label, sections) arrives from registrants through slots; accessible
 * names resolve from localized content (trigger: shell locale; dialog:
 * aria-labelledby the title node; close: visually-hidden slot text). Modal
 * open state and the active section id belong to the declared owner store;
 * the onboarding coordinator mounts exactly one ordered registrant while the
 * sessions-derived empty-Hero fact is active. Visible dialog chrome belongs
 * to the step, so a mounted-but-deciding step paints nothing here.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import {
  ConnectionIndicator, Tooltip, useModalLayer,
  IconAgentPresetOutlineMedium, IconArchiveOutlineMedium, IconCloseOutlineRegular, IconDataOutlineMedium,
  IconFolderCloseRegular,
  IconSettingsOutlineMedium, IconUserOutlineMedium,
  IconSearchOutlineRegular, IconKeyboardOutlineMedium, IconPluginPinwheelOutlineMedium,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { ConnectionIndicatorState } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SettingsRootComponentProps, SettingsSectionRow } from './shell-contract.ts'
import { settingsPortalStore } from './settings-portal.ts'
import css from './SettingsRoot.module.css'
import { DesktopUpdateIndicator } from './DesktopUpdateIndicator.tsx'
import { IconMobilePhone } from './channels/channelIcons.tsx'
import { StorageSection } from './StorageSection.tsx'
import { WorktreesSection } from './WorktreesSection.tsx'
import { MemorySection } from './MemorySection.tsx'
import { MiniPetsSection } from './MiniPetsSection.tsx'
import { DesktopMiniCompanion } from './DesktopMiniCompanion.tsx'
import { BRAIN_CIRCUIT_D } from './memoryIconData.ts'

const RECOVERY_CONFIRMATION_MS = 2_000

/** Minimum visible time for the connecting pill; shorter attempts read as flicker. */
const CONNECTING_MIN_VISIBLE_MS = 800

/** Worktrees branching icon matching settings navigation */
export function IconWorktrees({ size = 20, className }: { readonly size?: number | undefined; readonly className?: string | undefined }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M2.5 9.2h3c1.5 0 3.2-1.2 6-4.7" />
      <path d="M7.5 4.5h4v4" />
      <path d="M8 10.5l3.5 3.5" />
      <path d="M11.5 10.5v3.5h-3.5" />
    </svg>
  )
}

/** Exact AI Brain Circuit Network vector icon matching VectorStock 24535500 */
export function IconMemory({
  size = 20,
  className,
}: {
  readonly size?: number | undefined
  readonly className?: string | undefined
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      stroke="currentColor"
      strokeWidth={0.8}
      strokeLinejoin="round"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <path fillRule="evenodd" clipRule="evenodd" d={BRAIN_CIRCUIT_D} />
    </svg>
  )
}

/** Mini & Pets icon matching Codex robot / pet companion */
export function IconMiniPets({
  size = 20,
  className,
}: {
  readonly size?: number | undefined
  readonly className?: string | undefined
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="3" y="6" width="18" height="14" rx="4" />
      <path d="M12 2v4" />
      <circle cx="12" cy="2" r="1" fill="currentColor" />
      <circle cx="8.5" cy="12.5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="15.5" cy="12.5" r="1.2" fill="currentColor" stroke="none" />
      <path d="M10 16c1 0.8 3 0.8 4 0" />
    </svg>
  )
}

/** Nav glyph by section id; unknown ids fall back to the settings gear. */
function navIcon(id: string) {
  if (id === 'account') return <IconUserOutlineMedium className={css.navIcon} size={20} />
  if (id === 'models') return <IconDataOutlineMedium className={css.navIcon} size={20} />
  if (id === 'agent-presets') return <IconAgentPresetOutlineMedium className={css.navIcon} size={20} />
  if (id === 'plugins') return <IconPluginPinwheelOutlineMedium className={css.navIcon} size={20} />
  if (id === 'archived-sessions') return <IconArchiveOutlineMedium className={css.navIcon} size={20} />
  if (id === 'shortcuts') return <IconKeyboardOutlineMedium className={css.navIcon} size={20} />
  if (id === 'plugin-manager') return <IconPluginPinwheelOutlineMedium className={css.navIcon} size={20} />
  if (id === 'storage') return <IconFolderCloseRegular className={css.navIcon} size={20} />
  if (id === 'worktrees') return <IconWorktrees className={css.navIcon} size={20} />
  if (id === 'memory' || id === 'personalization') return <IconMemory className={css.navIcon} size={20} />
  if (id === 'mini-pets') return <IconMiniPets className={css.navIcon} size={20} />
  return <IconSettingsOutlineMedium className={css.navIcon} size={20} />
}

type PanelProps = {
  rows: readonly SettingsSectionRow[]
  renderSlot: SettingsRootComponentProps['renderSlot']
  activeId: string | undefined
  onSelect: (id: string) => void
  onClose: () => void
  t: SettingsRootComponentProps['t']
  useSessions?: SettingsRootComponentProps['useSessions']
}

/**
 * Body-portaled modal layer: full-viewport mask + centered panel. Close paths: the
 * header button, a mask click, and document-level Escape (mounted only while
 * open, so the listener lifetime is the panel's).
 */
function SettingsPanel({ rows, renderSlot, activeId, onSelect, onClose, t, useSessions }: PanelProps) {
  // Entries can unmount underneath the requested id, so the render-time
  // projection falls back to the first row when the id is gone.
  const active = rows.find(r => r.id === activeId)?.id ?? rows[0]?.id
  const titleId = useId()

  const panel = useRef<HTMLDivElement>(null)
  useModalLayer(panel, true, onClose)

  // Portalled beside #root like the Modal primitive: a covering surface mounted
  // inside the root would precede the columns' chrome in document order, so a
  // chrome row that declares window drag after it would override its subtraction.
  // Beside the root, base.css's `body > :not(#root)` rule subtracts it instead.
  return createPortal((
    <div className={css.overlay} role="presentation">
      <div className={css.mask} aria-hidden="true" onClick={onClose} />
      <div ref={panel} tabIndex={-1} data-shortcut-modal="settings" className={css.panel} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <nav className={css.nav}>
          <div className={css.navTitle} id={titleId} tabIndex={-1}
            data-modal-autofocus={active === undefined ? '' : undefined}>{renderSlot('settings.header', {})}</div>
          <div className={css.navList}>
            {rows.map(row => (
              <button
                key={row.id}
                type="button"
                className={clsx(css.navCell, row.id === active && css.active)}
                aria-current={row.id === active ? 'true' : undefined}
                data-modal-autofocus={row.id === active ? '' : undefined}
                onClick={() => { onSelect(row.id) }}
              >
                {navIcon(row.id)}
                <span className={css.navLabel}>{row.label}</span>
              </button>
            ))}
          </div>
        </nav>
        <div className={css.content}>
          <div className={css.header}>
            <div className={css.actions}>{renderSlot('settings.action', {})}</div>
            <button type="button" className={css.close} onClick={onClose}>
              <IconCloseOutlineRegular size={14} />
              <span className={css.hiddenLabel}>{renderSlot('settings.close', {})}</span>
            </button>
          </div>
          <div className={css.options}>
            {active === 'storage' && (
              <StorageSection t={t} onNavigate={onSelect} useSessions={useSessions} />
            )}
            {active === 'worktrees' && (
              <WorktreesSection t={t} />
            )}
            {active === 'memory' && (
              <MemorySection t={t} />
            )}
            {active === 'mini-pets' && (
              <MiniPetsSection t={t} />
            )}
            {active !== 'storage' && active !== 'worktrees' && active !== 'memory' && active !== 'mini-pets' && active !== undefined && (
              renderSlot('settings.section', { close: onClose }, { only: active })
            )}
          </div>
        </div>
      </div>
    </div>
  ), document.body)
}

/**
 * Dedicated settings navigation for the left sidebar when the settings panel is active.
 * Replaces the normal sidebar buttons with a back-to-workspace affordance, search, and sections.
 */
function SidebarSettingsNav({
  rows,
  activeId,
  wide = true,
  onSelect,
  onBack,
  t,
}: {
  rows: readonly SettingsSectionRow[]
  activeId: string | undefined
  wide?: boolean
  onSelect: (id: string) => void
  onBack?: (() => void) | undefined
  t: SettingsRootComponentProps['t']
}) {
  const [search, setSearch] = useState('')
  const active = rows.find(r => r.id === activeId)?.id ?? rows[0]?.id
  const query = search.trim().toLowerCase()
  const filteredRows = query
    ? rows.filter(r => r.label.toLowerCase().includes(query) || r.id.toLowerCase().includes(query))
    : rows

  return (
    <nav className={css.sidebarNav} aria-label={t('title')}>
      <div className={css.sidebarNavHeader}>
        <button
          type="button"
          className={css.sidebarBackButton}
          onClick={onBack}
          aria-label={t('backToWorkspace')}
        >
          <svg className={css.backArrow} width="20" height="20" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M13 8H3M7 4L3 8l4 4" />
          </svg>
          {wide && <span className={css.backText}>{t('backToWorkspace')}</span>}
        </button>
      </div>
      {wide && (
        <div
          className={css.sidebarSearchWrap}
          onClick={() => {
            window.dispatchEvent(new CustomEvent('dsh:open-omni-search'))
          }}
        >
          <span className={css.searchIcon} aria-hidden="true">
            <IconSearchOutlineRegular size={20} />
          </span>
          <input
            type="text"
            className={css.sidebarSearchField}
            value={search}
            onClick={(e) => {
              e.stopPropagation()
              window.dispatchEvent(new CustomEvent('dsh:open-omni-search'))
            }}
            onChange={(e) => { setSearch(e.target.value) }}
            placeholder={t('search')}
            aria-label={t('search')}
          />
          {search && (
            <button
              type="button"
              className={css.searchClear}
              onClick={() => { setSearch('') }}
              aria-label={t('close')}
            >
              <IconCloseOutlineRegular size={12} />
            </button>
          )}
        </div>
      )}
      <div className={css.sidebarNavList}>
        {filteredRows.map(row => (
          <Tooltip key={row.id} label={row.label} disabled={wide}>
            <button
              type="button"
              className={clsx(css.navCell, row.id === active && css.active)}
              aria-current={row.id === active ? 'true' : undefined}
              onClick={() => { onSelect(row.id) }}
            >
              {navIcon(row.id)}
              {wide && <span className={css.navLabel}>{row.label}</span>}
            </button>
          </Tooltip>
        ))}
      </div>
    </nav>
  )
}

/**
 * Render the settings trigger, sidebar nav, or portalled main content.
 * @param props - composed slot props (contract/slots.ts).
 * @returns the settings shell element tree.
 */
export function SettingsRoot(props: SettingsRootComponentProps) {
  const {
    wide, inSettings, onBack, onOpenSettings, onOpenChannels,
    channelsActive, reconnect, useConnectionState, useSections,
    useOnboardingSteps, useSessions, renderSlot, t,
    useDesktopUpdate, openDesktopUpdate, useStore, actions, useShortcuts,
  } = props
  const { open, activeId } = useStore(state => state)
  const shortcut = useShortcuts(rows => rows.find(row => row.id === 'settings.open'))
  const { close, openSection } = actions
  const [requestedOnboarding, setRequestedOnboarding] = useState<string | undefined>()
  const [completedOnboarding, setCompletedOnboarding] = useState<ReadonlySet<string>>(() => new Set())
  const [showRecovery, setShowRecovery] = useState(false)
  const [holdConnecting, setHoldConnecting] = useState(false)
  const connectingShownAt = useRef<number | undefined>(undefined)

  const portalTarget = useSyncExternalStore(
    useCallback(cb => settingsPortalStore.subscribe(cb), []),
    useCallback(() => settingsPortalStore.getSnapshot(), []),
  )

  // The ledger tick keeps the nav rows fresh: registrants re-register with
  // freshly localized text on locale change, and the trigger/header/close
  // seats re-render through their own outlets' subscriptions.
  const rows = useSections(s => s)
  const visibleRows = rows.filter(r => r.id !== 'plugins' && r.id !== 'agent-presets')
  const desktopUpdate = useDesktopUpdate(state => state)
  const connectionState = useConnectionState(state => state)
  const previousConnectionState = useRef(connectionState)
  const onboardingSteps = useOnboardingSteps(s => s)
  const onboardingActive = useSessions((state) => {
    const main = Object.values(state.byId)
      .find(session => (session.retainedBy.mainView ?? 0) > 0)
    return state.phase === 'ready' && (main === undefined || main.blank)
  })
  const onboardingStep = requestedOnboarding !== undefined
    ? onboardingSteps.find(step => step.id === requestedOnboarding)
    : onboardingActive
      ? onboardingSteps.find(step => !completedOnboarding.has(step.id))
      : undefined

  useEffect(() => {
    if (onboardingActive) return
    setCompletedOnboarding(new Set())
  }, [onboardingActive])

  const onboardingStepSeen = useRef(onboardingStep)
  // An onboarding step owns the viewport and marks `#root` inert. The panel portals
  // beside `#root`, outside that mark, so a step that appears while the panel is open
  // takes the panel down rather than leaving it focusable behind the onboarding mask.
  useEffect(() => {
    const appeared = onboardingStepSeen.current === undefined && onboardingStep !== undefined
    onboardingStepSeen.current = onboardingStep
    if (appeared && open) close()
  }, [onboardingStep, open, close])

  useLayoutEffect(() => {
    const previous = previousConnectionState.current
    previousConnectionState.current = connectionState
    if (connectionState !== 'connected') {
      setShowRecovery(false)
      return
    }
    if (previous !== 'disconnected' && previous !== 'connecting') return
    setShowRecovery(true)
  }, [connectionState])

  // The confirmation window starts when the recovered pill becomes visible,
  // which the connecting minimum-visible hold can delay past the transition.
  useLayoutEffect(() => {
    if (!showRecovery || holdConnecting) return
    const timeout = window.setTimeout(() => { setShowRecovery(false) }, RECOVERY_CONFIRMATION_MS)
    return () => { window.clearTimeout(timeout) }
  }, [showRecovery, holdConnecting])

  useLayoutEffect(() => {
    if (connectionState === 'connecting') {
      connectingShownAt.current = Date.now()
      return
    }
    const shownAt = connectingShownAt.current
    if (shownAt === undefined) return
    connectingShownAt.current = undefined
    const remaining = CONNECTING_MIN_VISIBLE_MS - (Date.now() - shownAt)
    if (remaining <= 0) return
    setHoldConnecting(true)
    const timeout = window.setTimeout(() => { setHoldConnecting(false) }, remaining)
    return () => {
      window.clearTimeout(timeout)
      setHoldConnecting(false)
    }
  }, [connectionState])

  const completeOnboardingStep = useCallback((id: string) => {
    setRequestedOnboarding(undefined)
    setCompletedOnboarding((previous) => {
      if (previous.has(id)) return previous
      return new Set([...previous, id])
    })
  }, [])

  let connectionIndicator: ConnectionIndicatorState | undefined
  if (connectionState === 'connecting' || holdConnecting) {
    connectionIndicator = 'connecting'
  } else if (connectionState === 'disconnected') {
    connectionIndicator = 'disconnected'
  } else if (showRecovery) {
    connectionIndicator = 'recovered'
  }

  // When rendered in the sidebar during settings panel mode, render the sidebar nav
  // and portal the active settings section into the center main container.
  if (inSettings) {
    const sidebarRows = [...visibleRows]
    if (!sidebarRows.some(r => r.id === 'storage')) {
      sidebarRows.push({ id: 'storage', order: 36, label: t('storage.nav') })
    }
    if (!sidebarRows.some(r => r.id === 'worktrees')) {
      sidebarRows.push({ id: 'worktrees', order: 37, label: t('worktrees.nav') })
    }
    if (!sidebarRows.some(r => r.id === 'memory')) {
      sidebarRows.push({ id: 'memory', order: 38, label: t('memory.nav') })
    }
    if (!sidebarRows.some(r => r.id === 'mini-pets')) {
      sidebarRows.push({ id: 'mini-pets', order: 39, label: t('miniPets.nav') })
    }
    sidebarRows.sort((a, b) => a.order - b.order)
    const active = sidebarRows.find(r => r.id === activeId)?.id ?? sidebarRows[0]?.id
    return (
      <>
        <SidebarSettingsNav
          rows={sidebarRows}
          activeId={activeId}
          wide={wide}
          onSelect={actions.select}
          onBack={onBack}
          t={t}
        />
        {portalTarget && createPortal(
          <div className={css.mainScrollArea}>
            <div className={css.mainContentInner}>
              {active !== 'general' && active !== 'models' && active !== 'shortcuts' && active !== 'archived-sessions' && active !== 'plugin-manager' && active !== 'storage' && active !== 'worktrees' && active !== 'memory' && active !== 'mini-pets' && (
                <div className={css.mainContentHeader}>
                  <div className={css.mainContentActions}>
                    {renderSlot('settings.action', {})}
                  </div>
                </div>
              )}
              {active === 'storage' && (
                <StorageSection t={t} onNavigate={actions.select} useSessions={useSessions} />
              )}
              {active === 'worktrees' && (
                <WorktreesSection t={t} />
              )}
              {active === 'memory' && (
                <MemorySection t={t} />
              )}
              {active === 'mini-pets' && (
                <MiniPetsSection t={t} />
              )}
              {active !== 'storage' && active !== 'worktrees' && active !== 'memory' && active !== 'mini-pets' && active !== undefined && (
                renderSlot('settings.section', { close: () => { if (onBack) onBack(); else actions.close() } }, { only: active })
              )}
            </div>
          </div>,
          portalTarget,
        )}
        <DesktopMiniCompanion />
      </>
    )
  }

  const panelRows = (() => {
    const list = [...visibleRows]
    if (!list.some(r => r.id === 'storage')) {
      list.push({ id: 'storage', order: 36, label: t('storage.nav') })
    }
    if (!list.some(r => r.id === 'worktrees')) {
      list.push({ id: 'worktrees', order: 37, label: t('worktrees.nav') })
    }
    if (!list.some(r => r.id === 'memory')) {
      list.push({ id: 'memory', order: 38, label: t('memory.nav') })
    }
    if (!list.some(r => r.id === 'mini-pets')) {
      list.push({ id: 'mini-pets', order: 39, label: t('miniPets.nav') })
    }
    list.sort((a, b) => a.order - b.order)
    return list
  })()

  return (
    <>
      <div className={clsx(css.triggerRow, !wide && css.railRow)}>
        {renderSlot('settings.launcher', {
          wide, settingsOpen: open, openSettings: onOpenSettings ?? actions.open,
          ...(shortcut?.keys.length ? { settingsShortcut: { keys: shortcut.keys, aria: shortcut.aria } } : {}),
          openOnboarding: (id) => { close(); setRequestedOnboarding(id) },
        }, { fallback: <Tooltip disabled={open} label={t('trigger')} shortcutKeys={shortcut?.keys}>
          <button
            type="button"
            className={clsx(css.trigger, !wide && css.rail)}
            aria-label={t('trigger')}
            aria-keyshortcuts={shortcut?.aria}
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => {
              if (onOpenSettings) onOpenSettings()
              else actions.open()
            }}
          >
            {renderSlot('settings.trigger', { wide })}
          </button>
        </Tooltip> })}
        {onOpenChannels && (
          <button
            type="button"
            className={clsx(css.mobileButton, channelsActive && css.mobileButtonActive, !wide && css.mobileButtonRail)}
            aria-label={t('channels.title')}
            aria-pressed={channelsActive}
            onClick={onOpenChannels}
          >
            <IconMobilePhone size={22} />
          </button>
        )}
        <ConnectionIndicator
          state={wide && desktopUpdate.presentation?.phase !== 'installing' ? connectionIndicator : undefined}
          disconnectedLabel={t('connection.error')}
          connectingLabel={t('connection.connecting')}
          recoveredLabel={t('connection.connected')}
          reconnectActionLabel={t('connection.reconnect')}
          restartActionLabel={t('connection.restart')}
          onReconnect={reconnect}
        />
        <DesktopUpdateIndicator wide={wide} hidden={connectionIndicator !== undefined && desktopUpdate.presentation?.phase !== 'installing'}
          t={t} view={desktopUpdate} onOpen={openDesktopUpdate} />
      </div>
      {open && (
        <SettingsPanel
          rows={panelRows}
          renderSlot={renderSlot}
          activeId={activeId}
          onSelect={actions.select}
          onClose={close}
          t={t}
          useSessions={useSessions}
        />
      )}
      {/* Dialog chrome and `#root` inert ownership live inside each step's
          visible branch. A step still deciding (private facts loading)
          renders null, so nothing paints or blocks while it decides. */}
      {onboardingStep !== undefined && renderSlot('settings.onboarding', {
        stepId: onboardingStep.id,
        explicit: requestedOnboarding !== undefined,
        complete: () => { completeOnboardingStep(onboardingStep.id) },
        openSection,
      }, { only: onboardingStep.id })}
      <DesktopMiniCompanion />
    </>
  )
}
