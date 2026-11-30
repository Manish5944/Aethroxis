/** Store for managing the bottom terminal panel visibility, tabs, and geometry. */

export interface BottomTab {
  readonly id: string
  readonly title: string
}

export interface BottomPanelState {
  readonly isOpen: boolean
  readonly height: number
  readonly tabs: readonly BottomTab[]
  readonly activeTabId: string
}

const listeners = new Set<() => void>()

let state: BottomPanelState = {
  isOpen: false,
  height: 280,
  tabs: [],
  activeTabId: '',
}

function emitChange(): void {
  for (const listener of listeners) {
    listener()
  }
}

function isWindowsPlatform(): boolean {
  if (typeof document !== 'undefined' && document.documentElement.dataset.platform === 'win32') return true
  if (typeof navigator !== 'undefined' && /win/i.test(navigator.platform)) return true
  return false
}

function defaultTabTitle(count = 1): string {
  const shell = isWindowsPlatform() ? 'cmd.exe' : 'terminal'
  return count > 1 ? `${shell} (${count})` : shell
}

export const bottomPanelStore = {
  getSnapshot(): BottomPanelState {
    return state
  },

  subscribe(listener: () => void): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },

  toggle(_cwd?: string): void {
    if (state.isOpen) {
      state = { ...state, isOpen: false }
    } else {
      const tabs = state.tabs.length > 0 ? state.tabs : [
        { id: 'bottom-term-1', title: defaultTabTitle(1) },
      ]
      const activeTabId = state.tabs.length > 0 && state.activeTabId ? state.activeTabId : (tabs[0]?.id ?? 'bottom-term-1')
      state = {
        ...state,
        isOpen: true,
        tabs,
        activeTabId,
      }
    }
    emitChange()
  },

  open(cwd?: string): void {
    if (!state.isOpen) {
      this.toggle(cwd)
    }
  },

  close(): void {
    if (state.isOpen) {
      state = { ...state, isOpen: false }
      emitChange()
    }
  },

  setHeight(h: number): void {
    const clamped = Math.max(140, Math.min(600, h))
    if (clamped !== state.height) {
      state = { ...state, height: clamped }
      emitChange()
    }
  },

  selectTab(id: string): void {
    if (state.activeTabId !== id && state.tabs.some(t => t.id === id)) {
      state = { ...state, activeTabId: id }
      emitChange()
    }
  },

  addTab(_cwd?: string): void {
    const nextNum = state.tabs.length + 1
    const newTab: BottomTab = {
      id: `bottom-term-${Date.now()}-${nextNum}`,
      title: defaultTabTitle(nextNum),
    }
    const tabs = [...state.tabs, newTab]
    state = {
      ...state,
      isOpen: true,
      tabs,
      activeTabId: newTab.id,
    }
    emitChange()
  },

  closeTab(id: string): void {
    const index = state.tabs.findIndex(t => t.id === id)
    if (index < 0) return
    const tabs = state.tabs.filter(t => t.id !== id)
    if (tabs.length === 0) {
      state = {
        ...state,
        isOpen: false,
        tabs: [],
        activeTabId: '',
      }
    } else {
      const nextActive = state.activeTabId === id
        ? ((tabs[index] ?? tabs[tabs.length - 1])?.id ?? '')
        : state.activeTabId
      state = {
        ...state,
        tabs,
        activeTabId: nextActive,
      }
    }
    emitChange()
  },
}
