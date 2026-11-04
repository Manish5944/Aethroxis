/**
 * Dedicated search bar rendered in the `sidebar.search` slot below New task:
 * wide state renders the expandable search control matching the 38px neutral pill;
 * rail state renders the 36px icon control on the shell's rail path.
 */
import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import {
  IconCloseFillRegular, IconSearchOutlineRegular, ShortcutKeys, Tooltip,
} from '@deepseek-ai/dsh-client-ui-primitives'
import type { SearchBarProps } from '../contract/slots.ts'
import { OmniSearchModal } from '../search/OmniSearchModal.tsx'
import css from './WorkspaceBrowser.module.css'

/** Column slide length (--ds-transition-duration-slow): rail-search focus waits it out. */
const EXPAND_SLIDE_MS = 300
/** `session.search` wire bound, measured in JavaScript UTF-16 code units. */
const SEARCH_QUERY_MAX_CODE_UNITS = 500

/** Keep controlled input and RPC payload inside the session.search wire contract. */
function sanitizeSearchQuery(value: string): string {
  const withoutNul = value.replaceAll('\0', '')
  if (withoutNul.length <= SEARCH_QUERY_MAX_CODE_UNITS) return withoutNul
  let end = SEARCH_QUERY_MAX_CODE_UNITS
  const last = withoutNul.charCodeAt(end - 1)
  const next = withoutNul.charCodeAt(end)
  if (last >= 0xD800 && last <= 0xDBFF && next >= 0xDC00 && next <= 0xDFFF) end--
  return withoutNul.slice(0, end)
}

/**
 * Render the dedicated search bar or rail search control.
 * @param props - composed slot props (owner share, injected actions, locale).
 * @returns search bar element.
 */
export function SearchBar({
  wide,
  expandSidebar,
  useWorkspaceShortcuts,
  useShortcuts,
  useSessions,
  requestSearch,
  setSearchQuery,
  setSearchExpanded,
  clearSearch,
  startSession,
  openSession,
  requestAddWorkspace,
  openSettingsSection,
  listDirectory,
  t,
}: SearchBarProps) {
  const query = useWorkspaceShortcuts(s => s.searchQuery)
  const searchExpanded = useWorkspaceShortcuts(s => s.searchExpanded)
  const searchRequest = useWorkspaceShortcuts(s => s.searchRequest)
  const shortcuts = useShortcuts(rows => rows)
  const searchShortcut = shortcuts.find(row => row.id === 'session.search')
  const sessionList = useSessions ? useSessions(s => s) : undefined

  const [modalOpen, setModalOpen] = useState(false)
  const previousRequest = useRef(searchRequest)

  const searchRoot = useRef<HTMLDivElement | null>(null)
  const searchInput = useRef<HTMLInputElement | null>(null)

  // Open modal on searchRequest increment (e.g. Ctrl+K) or custom event
  useEffect(() => {
    if (searchRequest > previousRequest.current) {
      previousRequest.current = searchRequest
      setModalOpen(true)
    }
    const handleOpen = () => { setModalOpen(true) }
    window.addEventListener('dsh:open-omni-search', handleOpen)
    return () => { window.removeEventListener('dsh:open-omni-search', handleOpen) }
  }, [searchRequest])

  // Focus search input when search is requested or expanded in wide mode.
  useEffect(() => {
    if (searchRequest === 0) return
    if (!wide) {
      expandSidebar()
    }
    const timer = window.setTimeout(() => {
      searchInput.current?.focus({ preventScroll: true })
    }, EXPAND_SLIDE_MS)
    return () => { window.clearTimeout(timer) }
  }, [searchRequest, wide, expandSidebar])

  useEffect(() => {
    if (!wide || !searchExpanded) return
    searchInput.current?.focus({ preventScroll: true })
  }, [wide, searchExpanded])

  // Outside-click dismissal when expanded and query is empty.
  useEffect(() => {
    if (!wide || !searchExpanded) return
    const onClick = (event: MouseEvent): void => {
      if (!(event.target instanceof Node) || searchRoot.current?.contains(event.target) === true) return
      searchInput.current?.blur()
      if (query.trim() !== '') return
      setSearchExpanded(false)
    }
    document.addEventListener('click', onClick)
    return () => { document.removeEventListener('click', onClick) }
  }, [query, wide, searchExpanded, setSearchExpanded])

  if (!wide) {
    return (
      <>
        <div className={css.search}>
          <Tooltip label={t('search')} shortcutKeys={searchShortcut?.keys}>
            <button
              type="button"
              className={css.searchButton}
              aria-label={t('search.sessions.aria')}
              aria-keyshortcuts={searchShortcut?.aria}
              onClick={() => {
                requestSearch()
                setModalOpen(true)
              }}
            >
              <IconSearchOutlineRegular size={20} />
            </button>
          </Tooltip>
        </div>
        <OmniSearchModal
          open={modalOpen}
          onClose={() => { setModalOpen(false) }}
          startSession={startSession}
          openSession={openSession}
          requestAddWorkspace={requestAddWorkspace}
          openSettingsSection={openSettingsSection}
          listDirectory={listDirectory}
          sessions={sessionList}
        />
      </>
    )
  }

  return (
    <>
      <div
        ref={searchRoot}
        className={clsx(css.searchBar, searchExpanded && css.searchBarExpanded)}
        onClick={() => {
          setModalOpen(true)
        }}
      >
        <Tooltip label={t('search')} shortcutKeys={searchShortcut?.keys} side="bottom" delayMs={500} disabled={searchExpanded}>
          <button
            type="button"
            className={css.searchBarButton}
            aria-label={t('search.sessions.aria')}
            aria-keyshortcuts={searchShortcut?.aria}
            aria-expanded={searchExpanded}
            onClick={(e) => {
              e.stopPropagation()
              requestSearch()
              setModalOpen(true)
            }}
          >
            <IconSearchOutlineRegular size={20} />
          </button>
        </Tooltip>
        {!searchExpanded && (
          <span className={css.searchBarLabel}>{t('search')}</span>
        )}
        <input
          ref={searchInput}
          className={css.searchBarInput}
          type="text"
          placeholder={t('search.placeholder')}
          maxLength={SEARCH_QUERY_MAX_CODE_UNITS}
          value={query}
          tabIndex={searchExpanded ? 0 : -1}
          onChange={(e) => { setSearchQuery(sanitizeSearchQuery(e.target.value)) }}
          onFocus={() => { setModalOpen(true) }}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return
            clearSearch()
          }}
        />
        {!searchExpanded && searchShortcut !== undefined && searchShortcut.keys.length > 0 && (
          <span className={css.searchBarShortcut} aria-hidden="true">
            <ShortcutKeys keys={searchShortcut.keys} />
          </span>
        )}
        {searchExpanded && (
          <button
            type="button"
            className={css.clearButton}
            aria-label={t('search.clear')}
            onClick={(e) => {
              e.stopPropagation()
              clearSearch()
            }}
          >
            <IconCloseFillRegular />
          </button>
        )}
      </div>
      <OmniSearchModal
        open={modalOpen}
        onClose={() => { setModalOpen(false) }}
        startSession={startSession}
        openSession={openSession}
        requestAddWorkspace={requestAddWorkspace}
        openSettingsSection={openSettingsSection}
        listDirectory={listDirectory}
        sessions={sessionList}
      />
    </>
  )
}
