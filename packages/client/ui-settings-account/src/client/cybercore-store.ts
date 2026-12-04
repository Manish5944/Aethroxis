/**
 * Reactive CyberCore runtime client store shared across AccountMenu, the
 * floating CyberCore overlay pill, and CyberCoreConsole.
 */

export interface CyberCoreDashboardSummary {
  emergency_stop?: boolean
  security_posture?: {
    score?: number
    total_findings?: number
  }
  pending_approvals_count?: number
  assets_count?: number
}

export interface CyberCoreStatusSnapshot {
  enabled: boolean
  home: string | null
  apiUrl: string
  backendHealthy: boolean
  managedBackend: boolean
  mcpConnected: boolean
  registeredTools: string[]
  lastError: string | null
  dashboard?: CyberCoreDashboardSummary
}

export interface CyberCoreClientState {
  loaded: boolean
  toggling: boolean
  busyAction: boolean
  actionError: string | null
  status: CyberCoreStatusSnapshot
}

export interface CyberCoreStoreHandle {
  getSnapshot: () => CyberCoreClientState
  subscribe: (listener: () => void) => () => void
  refresh: () => Promise<CyberCoreStatusSnapshot | null>
  toggle: (next?: boolean) => Promise<CyberCoreStatusSnapshot | null>
  proxy: <T = Record<string, unknown>>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ) => Promise<T>
  dispose: () => void
}

interface TransportGlobal {
  __AETHROXIS_TRANSPORT__?: { streamBaseUrl?: string }
}

const DEFAULT_STATUS: CyberCoreStatusSnapshot = {
  enabled: false,
  home: null,
  apiUrl: 'http://127.0.0.1:8000',
  backendHealthy: false,
  managedBackend: false,
  mcpConnected: false,
  registeredTools: [],
  lastError: null,
}

function resolveHostBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location.protocol === 'file:') {
    const transport = (globalThis as typeof globalThis & TransportGlobal).__AETHROXIS_TRANSPORT__
    const streamBase = transport?.streamBaseUrl
    if (typeof streamBase === 'string' && streamBase.length > 0) {
      try {
        return new URL(streamBase).origin
      } catch {
        return ''
      }
    }
  }
  return ''
}

function endpoint(path: string): string {
  const base = resolveHostBaseUrl()
  return `${base}${path}`
}

export interface BoundCyberCoreActions {
  cybercore: CyberCoreStoreHandle
  openCyberCoreConsole?: () => void
}

type AccountStartKey = (...args: never[]) => unknown

const OPERATIONS_CYBERCORE = new WeakMap<AccountStartKey, BoundCyberCoreActions>()

/** Attach CyberCore runtime controls to the shared account `start` operation key. */
export function bindCyberCoreToAccountStart(startFn: AccountStartKey, actions: BoundCyberCoreActions): void {
  OPERATIONS_CYBERCORE.set(startFn, actions)
}

/** Retrieve bound CyberCore controls when rendered from `ui-settings-account`'s `apply(ctx)`. */
export function getBoundCyberCoreForAccountStart(startFn: AccountStartKey | undefined): BoundCyberCoreActions | undefined {
  return startFn === undefined ? undefined : OPERATIONS_CYBERCORE.get(startFn)
}

/**
 * Create the client-side controller for CyberCore host integration.
 * @param onEnabledChange - fired whenever `status.enabled` flips between false and true.
 */
export function createCyberCoreStore(onEnabledChange?: (enabled: boolean) => void): CyberCoreStoreHandle {
  let state: CyberCoreClientState = {
    loaded: false,
    toggling: false,
    busyAction: false,
    actionError: null,
    status: DEFAULT_STATUS,
  }
  let previousEnabled: boolean | null = null
  const listeners = new Set<() => void>()
  let pollTimer: ReturnType<typeof setInterval> | null = null
  const lifecycle = { disposed: false }
  const isDisposed = (): boolean => lifecycle.disposed

  const emit = (): void => {
    for (const listener of listeners) listener()
  }

  const syncPolling = (enabled: boolean): void => {
    if (enabled && pollTimer === null && !isDisposed()) {
      pollTimer = setInterval(() => {
        void refresh()
      }, 6000)
    } else if (!enabled && pollTimer !== null) {
      clearInterval(pollTimer)
      pollTimer = null
    }
  }

  const applyStatus = (nextStatus: CyberCoreStatusSnapshot): void => {
    const prev = previousEnabled
    previousEnabled = nextStatus.enabled
    state = {
      ...state,
      loaded: true,
      actionError: null,
      status: nextStatus,
    }
    syncPolling(nextStatus.enabled)
    emit()
    if (prev !== nextStatus.enabled) {
      onEnabledChange?.(nextStatus.enabled)
    }
  }

  const refresh = async (): Promise<CyberCoreStatusSnapshot | null> => {
    if (isDisposed()) return null
    try {
      const res = await fetch(endpoint('/api/cybercore/status'), { method: 'GET' })
      if (!res.ok) throw new Error(`HTTP ${String(res.status)}`)
      const data = (await res.json()) as CyberCoreStatusSnapshot
      if (!isDisposed()) applyStatus(data)
      return data
    } catch (err) {
      if (!isDisposed()) {
        state = {
          ...state,
          loaded: true,
          actionError: err instanceof Error ? err.message : String(err),
        }
        emit()
      }
      return null
    }
  }

  const toggle = async (next?: boolean): Promise<CyberCoreStatusSnapshot | null> => {
    if (isDisposed()) return null
    state = { ...state, toggling: true, actionError: null }
    emit()
    try {
      const res = await fetch(endpoint('/api/cybercore/toggle'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(next === undefined ? {} : { enabled: next }),
      })
      const text = await res.text()
      let parsed: (CyberCoreStatusSnapshot & { error?: string }) | null = null
      try {
        parsed = text ? JSON.parse(text) as CyberCoreStatusSnapshot & { error?: string } : null
      } catch {
        parsed = null
      }
      if (!res.ok || parsed === null) {
        if (res.status === 404) {
          throw new Error('CyberCore host route not active yet; restart Aethroxis Desktop/Web host to load updated bridge.')
        }
        throw new Error(parsed?.error ?? `HTTP ${String(res.status)}`)
      }
      const data = parsed
      if (!isDisposed()) {
        state = { ...state, toggling: false }
        applyStatus(data)
      }
      return data
    } catch (err) {
      if (!isDisposed()) {
        state = {
          ...state,
          toggling: false,
          actionError: err instanceof Error ? err.message : String(err),
        }
        emit()
      }
      return null
    }
  }

  const proxy = async <T = Record<string, unknown>>(
    method: 'GET' | 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> => {
    state = { ...state, busyAction: true, actionError: null }
    emit()
    try {
      const res = await fetch(endpoint('/api/cybercore/proxy'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ method, path, ...(body === undefined ? {} : { body }) }),
      })
      const payload = (await res.json()) as T & { error?: string; detail?: string }
      if (!res.ok) {
        throw new Error(payload.error ?? payload.detail ?? `HTTP ${String(res.status)}`)
      }
      if (!isDisposed()) {
        state = { ...state, busyAction: false }
        emit()
      }
      return payload
    } catch (err) {
      if (!isDisposed()) {
        state = {
          ...state,
          busyAction: false,
          actionError: err instanceof Error ? err.message : String(err),
        }
        emit()
      }
      throw err
    }
  }

  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    refresh,
    toggle,
    proxy,
    dispose: () => {
      lifecycle.disposed = true
      if (pollTimer !== null) {
        clearInterval(pollTimer)
        pollTimer = null
      }
      listeners.clear()
    },
  }
}
