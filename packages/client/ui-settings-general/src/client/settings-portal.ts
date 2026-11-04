/** Simple reactive store for the main settings page container portal target. */
type Listener = () => void
let currentTarget: HTMLElement | null = null
const listeners = new Set<Listener>()

export const settingsPortalStore = {
  subscribe(listener: Listener): () => void {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  getSnapshot(): HTMLElement | null {
    return currentTarget
  },
  setTarget(target: HTMLElement | null): void {
    currentTarget = target
    for (const listener of listeners) {
      listener()
    }
  },
}
