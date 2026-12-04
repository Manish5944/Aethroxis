/** Sidebar account launcher, CyberCore runtime toggle, and locally authoritative sign-out action. */
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  Toast, Menu, IconEllipsisOutlineMedium, IconSettingsOutlineMedium, IconUserOutlineMedium,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { AccountSectionInjected } from './AccountSection.tsx'
import { SignOutDialog } from './SignOutDialog.tsx'
import { SignInDialog } from './SignInDialog.tsx'
import { LogoutIcon } from './LogoutIcon.tsx'
import { AccountAvatar } from './AccountAvatar.tsx'
import { AccountNoticeStack } from './AccountNotice.tsx'
import { CyberCoreShieldGlyph } from './CyberCoreIcon.tsx'
import { getBoundCyberCoreForAccountStart, type CyberCoreStoreHandle } from './cybercore-store.ts'
import css from './AccountMenu.module.css'

/** CyberCore integration fields injected alongside account operations. */
export interface AccountMenuCyberCoreInjected {
  cybercore?: CyberCoreStoreHandle
}

/** Account launcher composed by the settings shell. */
export type AccountMenuProps = PropsRuntime<'settings.launcher'>
  & PropsLocale<'settings.account'>
  & InjectFace<AccountSectionInjected & AccountMenuCyberCoreInjected>

const NOOP_SUBSCRIBE = (): (() => void) => () => {}
const EMPTY_SNAPSHOT = (): null => null

/** The signed-in label stays empty while the profile loads.
 * @param props - sidebar geometry, settings navigation and account operations.
 * @returns account menu launcher.
 */
export function AccountMenu({
  subscribeSessionExpired, subscribeModelSignInRequired, wide, settingsShortcut, openSettings, openOnboarding, settingsOpen,
  useAccount, useTheme, signOut, hasRunningAccountTasks, refreshAccount, bonusNoticeShown, bonusNoticeDismissed,
  showLogin, start, cancel, avatarFailed, cybercore: injectedCybercore, t,
}: AccountMenuProps) {
  const boundCybercore = getBoundCyberCoreForAccountStart(start)
  const cybercore = injectedCybercore ?? boundCybercore?.cybercore
  const anchor = useRef<HTMLDivElement>(null)
  const cybercoreState = useSyncExternalStore(
    cybercore ? cybercore.subscribe : NOOP_SUBSCRIBE,
    cybercore ? cybercore.getSnapshot : EMPTY_SNAPSHOT,
    cybercore ? cybercore.getSnapshot : EMPTY_SNAPSHOT,
  )
  const [cybercoreNotice, setCybercoreNotice] = useState<{
    id: number
    key: 'cybercoreToastOn' | 'cybercoreToastOff' | 'cybercoreToggleFailed'
  } | null>(null)
  const noticeSeq = useRef(0)
  // The launcher outlives the panel, so a false-to-true edge is one Settings entry:
  // re-renders, section switches and tab switches inside one open must not read again.
  const settingsWasOpen = useRef(false)
  useEffect(() => {
    if (settingsOpen && !settingsWasOpen.current) void refreshAccount()
    settingsWasOpen.current = settingsOpen
  }, [refreshAccount, settingsOpen])
  const account = useAccount(state => state)
  const colorScheme = useTheme(snapshot => snapshot.active.colorScheme)
  const signedIn = account.view?.status === 'credential-stored'
  const [signInNotice, setSignInNotice] = useState(0)
  useEffect(() => subscribeModelSignInRequired?.(() => { setSignInNotice(value => value + 1) }), [subscribeModelSignInRequired])
  const [expiryNotice, setExpiryNotice] = useState(false)
  useEffect(() => subscribeSessionExpired?.(() => { setExpiryNotice(true) }), [subscribeSessionExpired])
  const profile = account.details?.profile
  const label = profile === undefined ? null : profile.status === 'ready'
    ? profile.value.name ?? profile.value.contact ?? t('signedIn') : t('signedIn')
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (cybercore && open) void cybercore.refresh()
  }, [cybercore, open])
  const trigger = useRef<HTMLButtonElement>(null)
  const [busy, setBusy] = useState(false)
  const [signOutImpact, setSignOutImpact] = useState<boolean | 'unknown'>()
  const requestSignOut = async () => {
    setBusy(true)
    try { setSignOutImpact(await hasRunningAccountTasks()); setOpen(false) }
    catch (_error) { setSignOutImpact('unknown'); setOpen(false) }
    finally { setBusy(false) }
  }
  // The plugin's start publishes `loginFailed` before it rejects, so the dialog owns the report.
  const beginSignIn = (): void => { setOpen(false); void start().catch(() => undefined) }
  const handleToggleCyberCore = async (): Promise<void> => {
    if (!cybercore) return
    const nextEnabled = !(cybercore.getSnapshot().status.enabled)
    const updated = await cybercore.toggle(nextEnabled)
    noticeSeq.current += 1
    if (updated === null) {
      setCybercoreNotice({ id: noticeSeq.current, key: 'cybercoreToggleFailed' })
      return
    }
    setCybercoreNotice({
      id: noticeSeq.current,
      key: updated.enabled ? 'cybercoreToastOn' : 'cybercoreToastOff',
    })
  }
  return <div ref={anchor} className={css.root}>
    {signInNotice > 0 && <Toast key={signInNotice} text={t('modelSignInRequired')} onDone={() => { setSignInNotice(0) }} />}
    {expiryNotice && <Toast text={t('sessionExpired')} onDone={() => { setExpiryNotice(false) }} />}
    {cybercoreNotice !== null && (
      <Toast key={cybercoreNotice.id} text={t(cybercoreNotice.key)} onDone={() => { setCybercoreNotice(null) }} />
    )}
    {signedIn && !account.desktopOnboardingVisible && !account.onboarding && account.notices && <AccountNoticeStack
      notices={account.notices}
      anchor={anchor} title={t('bonusNoticeTitle')} closeLabel={t('close')}
      onShown={bonusNoticeShown} onDismiss={bonusNoticeDismissed} />}
    <Menu open={open} side="top" portal autoFocus className={css.anchor} listClassName={signedIn ? undefined : css.signedOutMenu}
      anchor={<button ref={trigger} type="button" className={css.trigger} data-collapsed={!wide} data-signed-out={!signedIn} aria-label={t('menu')}
        aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen(value => !value) }}>
        {signedIn
          ? <span className={css.avatar} data-avatar-status={account.avatar?.status}>
            <AccountAvatar avatar={account.avatar} avatarFailed={avatarFailed} />
          </span>
          : <IconEllipsisOutlineMedium size={14} />}
        {wide && <span className={css.label}>{signedIn ? label : t('more')}</span>}
      </button>}
      items={[
        { id: 'settings', label: t('settings'), icon: <IconSettingsOutlineMedium size={16} />,
          ...(settingsShortcut === undefined ? {} : { shortcut: settingsShortcut }) },
        ...(cybercore !== undefined ? [
          { type: 'separator' as const, id: 'cybercore-separator' },
          {
            id: 'cybercore-toggle',
            label: (
              <span className={css.cybercoreMenuRow}>
                <span>{t('cybercoreLabel')}</span>
                <span
                  aria-hidden="true"
                  className={css.cybercoreSwitch}
                  data-cybercore-switch="true"
                  data-checked={cybercoreState?.status.enabled === true}
                  data-disabled={cybercoreState?.toggling === true}
                >
                  <span className={css.cybercoreSwitchThumb} />
                </span>
              </span>
            ),
            icon: <CyberCoreShieldGlyph size={16} active={cybercoreState?.status.enabled === true} />,
            disabled: cybercoreState?.toggling === true,
          },
          { type: 'separator' as const, id: 'account-separator' },
        ] : []),
        ...(signedIn ? [{ id: 'signout', label: t('signOut'), icon: <LogoutIcon />, disabled: busy }]
          : [{ id: 'signin', label: t('signIn'), icon: <IconUserOutlineMedium size={16} /> }]),
      ]}
      onClose={() => { setOpen(false) }}
      onSelect={(id) => {
        if (id === 'settings') { setOpen(false); trigger.current?.focus(); openSettings() }
        else if (id === 'cybercore-toggle') { void handleToggleCyberCore() }
        else if (id === 'signin') beginSignIn()
        else void requestSignOut()
      }} />
    {account.loginVisible && !account.onboarding && <SignInDialog account={account} colorScheme={colorScheme}
      start={start} cancel={cancel} t={t}
      close={() => { showLogin(false) }} useApiKey={() => { showLogin(false); openOnboarding('deepseek-official') }} />}
    {signedIn && signOutImpact !== undefined && <SignOutDialog running={signOutImpact} signOut={signOut}
      close={() => { setSignOutImpact(undefined) }} t={t} />}
  </div>
}
