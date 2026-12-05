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
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import clsx from 'clsx'
import {
  ConnectionIndicator, Tooltip, useModalLayer,
  IconAgentPresetOutlineMedium, IconArchiveOutlineMedium, IconCloseOutlineRegular, IconDataOutlineMedium,
  IconSettingsOutlineMedium, IconUserOutlineMedium, IconLightOutlineMedium,
  IconSearchOutlineRegular, IconKeyboardOutlineMedium, IconPluginPinwheelOutlineMedium,
  IconWrenchOutlineMedium,
} from '@aethroxis/client-ui-primitives'
import type { ConnectionIndicatorState } from '@aethroxis/client-ui-primitives'
import type { SettingsRootComponentProps, SettingsSectionRow } from './shell-contract.ts'
import { settingsPortalStore } from './settings-portal.ts'
import css from './SettingsRoot.module.css'
import { DesktopUpdateIndicator } from './DesktopUpdateIndicator.tsx'
import { IconMobilePhone } from './channels/channelIcons.tsx'
const RECOVERY_CONFIRMATION_MS = 2_000

/** Minimum visible time for the connecting pill; shorter attempts read as flicker. */
const CONNECTING_MIN_VISIBLE_MS = 800

/** Nav glyph by section id; unknown ids fall back to the settings gear. */
function navIcon(id: string) {
  if (id === 'account') return <IconUserOutlineMedium className={css.navIcon} size={20} />
  if (id === 'appearance') return <IconLightOutlineMedium className={css.navIcon} size={20} />
  if (id === 'models' || id === 'manage-models') return <IconDataOutlineMedium className={css.navIcon} size={20} />
  if (id === 'agent-presets') return <IconAgentPresetOutlineMedium className={css.navIcon} size={20} />
  if (id === 'plugins') return <IconPluginPinwheelOutlineMedium className={css.navIcon} size={20} />
  if (id === 'archived-sessions') return <IconArchiveOutlineMedium className={css.navIcon} size={20} />
  if (id === 'shortcuts') return <IconKeyboardOutlineMedium className={css.navIcon} size={20} />
  if (id === 'plugin-manager') return <IconPluginPinwheelOutlineMedium className={css.navIcon} size={20} />
  if (id === 'tools') return <IconWrenchOutlineMedium className={css.navIcon} size={20} />
  return <IconSettingsOutlineMedium className={css.navIcon} size={20} />
}

type PanelProps = {
  rows: readonly SettingsSectionRow[]
  renderSlot: SettingsRootComponentProps['renderSlot']
  activeId: string | undefined
  onSelect: (id: string) => void
  onClose: () => void
}

/**
 * Body-portaled modal layer: full-viewport mask + centered panel. Close paths: the
 * header button, a mask click, and document-level Escape (mounted only while
 * open, so the listener lifetime is the panel's).
 */
function SettingsPanel({ rows, renderSlot, activeId, onSelect, onClose }: PanelProps) {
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
            {active !== undefined && (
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
  footer,
}: {
  rows: readonly SettingsSectionRow[]
  activeId: string | undefined
  wide?: boolean
  onSelect: (id: string) => void
  onBack?: (() => void) | undefined
  t: SettingsRootComponentProps['t']
  footer?: ReactNode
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
        <div className={css.sidebarSearchWrap}>
          <span className={css.searchIcon} aria-hidden="true">
            <IconSearchOutlineRegular size={16} />
          </span>
          <input
            type="text"
            className={css.sidebarSearchField}
            value={search}
            onChange={(e) => { setSearch(e.target.value) }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filteredRows[0]) {
                onSelect(filteredRows[0].id)
              } else if (e.key === 'Escape') {
                setSearch('')
              }
            }}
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
      {footer && (
        <div className={css.sidebarNavFooter}>
          {footer}
        </div>
      )}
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

  const isSettingsOpen = Boolean(open || inSettings)

  const renderTriggerRow = () => (
    <div className={clsx(css.triggerRow, !wide && css.railRow)}>
      {renderSlot('settings.launcher', {
        wide, settingsOpen: isSettingsOpen, openSettings: inSettings ? () => { actions.select('account') } : (onOpenSettings ?? actions.open),
        ...(shortcut?.keys.length ? { settingsShortcut: { keys: shortcut.keys, aria: shortcut.aria } } : {}),
        openOnboarding: (id) => { close(); setRequestedOnboarding(id) },
      }, { fallback: <Tooltip disabled={isSettingsOpen} label={t('trigger')} shortcutKeys={shortcut?.keys}>
        <button
          type="button"
          className={clsx(css.trigger, !wide && css.rail)}
          aria-label={t('trigger')}
          aria-keyshortcuts={shortcut?.aria}
          aria-haspopup="dialog"
          aria-expanded={isSettingsOpen}
          onClick={() => {
            if (inSettings) actions.select('account')
            else if (onOpenSettings) onOpenSettings()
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
  )

  // When rendered in the sidebar during settings panel mode, render the sidebar nav
  // and portal the active settings section into the center main container.
  if (inSettings) {
    const sidebarRows = [...visibleRows].sort((a, b) => a.order - b.order)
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
          footer={renderTriggerRow()}
        />
        {portalTarget && createPortal(
          <div className={css.mainScrollArea}>
            <div className={css.mainContentInner}>
              {active !== 'general' && active !== 'appearance' && active !== 'models' && active !== 'shortcuts' && active !== 'archived-sessions' && active !== 'plugin-manager' && active !== 'tools' && (
                <div className={css.mainContentHeader}>
                  <div className={css.mainContentActions}>
                    {renderSlot('settings.action', {})}
                  </div>
                </div>
              )}
              {active !== undefined && (
                renderSlot('settings.section', { close: () => { if (onBack) onBack(); else actions.close() } }, { only: active })
              )}
            </div>
          </div>,
          portalTarget,
        )}
      </>
    )
  }

  const panelRows = [...visibleRows].sort((a, b) => a.order - b.order)

  return (
    <>
      {renderTriggerRow()}
      {open && (
        <SettingsPanel
          rows={panelRows}
          renderSlot={renderSlot}
          activeId={activeId}
          onSelect={actions.select}
          onClose={close}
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
    </>
  )
}
