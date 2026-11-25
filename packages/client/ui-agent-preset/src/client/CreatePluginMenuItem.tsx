/** Create a plugin through the existing Creator flow from the Add plugin menu. */
import { useEffect } from 'react'
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-plugin-manager/client'
import { IconPluginPinwheelOutlineRegular, MenuItemButton } from '@deepseek-ai/dsh-client-ui-primitives'
import type { AgentPresetSettingsState } from './settings-store.ts'
import css from './CreatePluginMenuItem.module.css'

const PINWHEEL_PATH = 'M 49.51 7.32 L 54.08 7.48 L 56.54 7.73 L 58.68 7.93 L 59.5 8.18 L 60.53 8.34 L 61.1 8.59 L 62.05 8.79 L 62.95 9.17 L 64.52 9.58 L 65.67 10.07 L 67.11 10.57 L 68.47 11.31 L 70.81 12.42 L 72.37 13.4 L 73.97 14.27 L 75.25 15.29 L 76.81 16.32 L 78.5 17.8 L 80.1 19.12 L 82.07 21.09 L 83.22 22.49 L 84.38 23.76 L 84.95 24.67 L 85.78 25.61 L 86.35 26.6 L 87.18 27.67 L 87.59 28.49 L 87.96 28.98 L 88.12 29.48 L 88.37 29.81 L 88.53 30.3 L 88.78 30.63 L 88.94 31.13 L 89.27 31.62 L 89.6 32.48 L 90.21 33.63 L 90.67 34.99 L 91.24 36.3 L 91.66 37.87 L 92.03 38.77 L 92.23 39.76 L 92.48 40.42 L 92.64 41.57 L 92.89 42.39 L 93.05 43.83 L 93.3 45.07 L 93.46 47.37 L 93.63 49.09 L 93.59 51.93 L 93.34 54.07 L 93.01 57.15 L 92.68 58.72 L 92.48 60.16 L 92.23 60.82 L 92.15 62.13 L 91.74 62.13 L 90.92 65.83 L 90.09 66.65 L 90.09 61.31 L 90.5 61.31 L 90.34 59.95 L 90.17 58.71 L 90.01 56.37 L 89.76 54.89 L 89.56 53.08 L 89.23 51.93 L 88.82 50 L 88.33 48.6 L 87.59 46.3 L 86.72 44.53 L 85.57 42.02 L 84.67 40.63 L 84.05 39.47 L 83.27 38.61 L 82.61 37.62 L 81.46 36.35 L 80.55 35.2 L 79.2 33.84 L 78.05 32.94 L 76.64 31.7 L 75.25 30.8 L 73.56 29.52 L 71.92 28.62 L 70.81 27.84 L 69.86 27.43 L 69 26.93 L 67.97 26.6 L 67.07 26.15 L 66.16 25.9 L 65.59 25.61 L 64.84 25.45 L 64.35 25.2 L 63.61 25.04 L 63.11 24.79 L 62.13 24.71 L 62.13 24.3 L 60.9 24.3 L 60.9 24.71 L 62.75 25.24 L 64.02 25.94 L 66.12 26.93 L 67.6 27.88 L 69.16 28.7 L 71.18 30.3 L 73.65 32.32 L 77.47 35.98 L 79.61 38.36 L 81.29 40.3 L 81.79 41.2 L 82.2 41.73 L 82.36 42.23 L 82.61 42.55 L 82.77 43.05 L 83.1 43.54 L 83.51 44.69 L 84.25 46.34 L 84.91 48.56 L 85.41 49.87 L 85.65 51.19 L 85.98 51.44 L 85.98 53.91 L 85.57 53.91 L 85.16 52.67 L 84.34 52.26 L 82.98 50.37 L 80.72 48.15 L 78.91 46.71 L 77.1 45.27 L 75.78 44.53 L 74.92 43.87 L 74.26 43.59 L 73.73 43.21 L 72.86 42.88 L 71.71 42.27 L 70.52 41.86 L 69.45 41.32 L 68.18 40.91 L 66.7 40.21 L 64.64 39.47 L 63 38.69 L 61.43 38.11 L 60.16 37.42 L 58.15 36.47 L 56.58 35.44 L 54.81 34.41 L 53.21 33.1 L 51.89 32.11 L 51.07 31.13 L 50.16 30.1 L 49.59 28.99 L 48.89 27.8 L 48.56 26.73 L 48.23 25.99 L 48.07 24.67 L 47.9 23.27 L 47.9 20.8 L 48.15 19.36 L 48.15 17.72 L 48.56 17.72 L 48.97 15.66 L 53.87 16.07 L 56.37 16.24 L 59.95 16.86 L 62.25 17.55 L 65.13 18.38 L 66.7 19.03 L 68.26 19.57 L 69.45 20.23 L 71.47 21.17 L 72.82 22.04 L 74.14 22.69 L 74.88 23.27 L 75.62 23.64 L 76.11 24.3 L 76.93 24.3 L 77.76 25.12 L 77.76 24.3 L 76.11 22.65 L 75.12 22.2 L 73.77 21.01 L 72.45 20.15 L 70.93 18.95 L 69.61 18.21 L 68.75 17.56 L 68.09 17.27 L 67.56 16.9 L 66.7 16.57 L 65.63 15.99 L 64.39 15.58 L 63.33 15.09 L 61.72 14.59 L 60.73 14.18 L 59.58 13.94 L 58.92 13.69 L 57.85 13.53 L 57.03 13.28 L 54.85 13.12 L 52.3 12.95 L 47.7 12.95 L 45.15 13.12 L 42.8 13.32 L 41.65 13.65 L 39.72 14.06 L 38.32 14.55 L 35.93 15.33 L 34 16.28 L 31.04 17.68 L 29.19 18.87 L 27.38 19.94 L 25.78 21.34 L 24.01 22.82 L 21.63 25.21 L 20.31 26.77 L 19.2 28 L 18.66 28.9 L 17.88 29.85 L 17.31 30.92 L 16.73 31.66 L 16.45 32.32 L 16.07 32.85 L 15.74 33.72 L 15.13 34.87 L 14.63 36.31 L 13.98 37.79 L 13.4 39.76 L 12.95 40.99 L 12.71 42.39 L 12.45 43.21 L 12.29 44.73 L 12.04 46.13 L 11.96 49.13 L 11.96 51.77 L 12.29 55.72 L 12.62 57.69 L 12.99 59.66 L 13.49 60.98 L 14.35 63.61 L 15.38 65.75 L 16.73 68.63 L 17.97 70.52 L 18.75 71.92 L 20.02 73.35 L 21.59 75.16 L 24.38 77.96 L 26.11 79.44 L 27.3 80.51 L 28.12 80.97 L 29.03 81.71 L 30.1 82.28 L 30.84 82.85 L 31.49 83.14 L 32.03 83.51 L 32.89 83.84 L 34.04 84.46 L 35.52 84.95 L 37.09 85.61 L 39.19 86.19 L 40.42 86.64 L 41.73 86.88 L 42.56 87.13 L 44.41 87.34 L 46.3 87.59 L 49.8 87.75 L 52.1 87.67 L 54.81 87.54 L 56.13 87.29 L 57.85 87.05 L 59.25 86.59 L 61.55 86.02 L 63.03 85.45 L 64.72 84.87 L 66.24 84.05 L 68.96 82.73 L 70.97 81.42 L 73.03 80.02 L 74.71 78.42 L 75.66 77.26 L 76.36 76.4 L 76.73 75.49 L 77.27 74.47 L 77.68 72.53 L 77.97 70.56 L 78.01 67.35 L 77.8 65.54 L 77.55 63.9 L 77.1 62.95 L 76.69 61.84 L 75.86 60.69 L 74.8 59.17 L 73.36 57.65 L 72.29 56.79 L 71.55 56.17 L 70.97 55.92 L 70.44 55.55 L 69.33 55.18 L 67.77 54.52 L 64.6 53.91 L 64.6 53.5 L 62.95 53.5 L 62.58 55.22 L 61.56 56.29 L 60.2 57.85 L 58.02 59 L 56.29 60.03 L 54.11 61.02 L 52.8 61.88 L 51.56 62.54 L 50.45 63.41 L 49.47 63.98 L 48.56 65.01 L 46.67 65.5 L 46.09 67.07 L 38.41 64.89 L 33.39 62.42 L 26.23 60.98 L 22.86 59.99 L 20.19 59.66 L 20.19 58.84 L 19.78 58.84 L 19.78 56.37 L 20.19 56.37 L 20.19 55.55 L 22.53 55.39 L 21.83 54.73 L 37.05 54.73 L 37.05 45.68 L 21.42 45.68 L 19.78 44.45 L 19.78 41.57 L 21.01 40.34 L 31.95 39.72 L 35.41 38.16 L 38.04 35.57 L 40.26 34.46 L 46.5 33.76 L 48.56 36.22 L 49.13 36.22 L 50 36.97 L 50.99 37.5 L 52.22 38.4 L 54.07 39.31 L 56.13 40.46 L 59.25 41.9 L 60.86 43.09 L 61.92 44.08 L 62.17 44.94 L 62.46 45.52 L 62.62 46.3 L 62.95 46.5 L 62.95 48.15 L 65.34 48.15 L 66.65 48.6 L 68.54 48.93 L 69.53 49.26 L 70.81 49.63 L 71.96 50.29 L 73.97 51.27 L 75.58 52.42 L 77.06 53.49 L 78.66 55.14 L 79.73 56.54 L 80.92 58.06 L 81.5 59.17 L 82.12 60.2 L 82.48 61.47 L 83.02 62.87 L 83.43 65.21 L 83.72 67.19 L 83.76 70.07 L 83.59 71.63 L 83.39 73.31 L 83.06 74.3 L 82.65 75.9 L 82.12 77.01 L 81.5 78.45 L 80.88 79.32 L 80.47 80.14 L 79.73 81.01 L 78.82 82.16 L 77.22 83.76 L 76.07 84.67 L 75.08 85.49 L 74.18 85.98 L 73.15 86.76 L 72.33 87.17 L 71.84 87.54 L 71.34 87.71 L 71.02 87.96 L 70.52 88.12 L 70.19 88.37 L 69.7 88.53 L 69.2 88.86 L 68.34 89.19 L 67.27 89.76 L 66.04 90.17 L 64.97 90.67 L 62.99 91.25 L 61.27 91.82 L 58.51 92.4 L 56.87 92.81 L 54.36 93.05 L 52.14 93.22 L 48.23 93.22 L 45.93 93.05 L 43.25 92.81 L 41.53 92.4 L 38.69 91.82 L 36.8 91.2 L 34.5 90.54 L 33.18 89.97 L 31.82 89.52 L 30.79 88.94 L 29.11 88.16 L 27.92 87.38 L 26.56 86.68 L 25.53 85.9 L 24.22 85.12 L 22.57 83.68 L 20.47 81.87 L 17.31 78.7 L 15.58 76.73 L 14.22 75.21 L 13.61 74.14 L 12.66 72.86 L 12 71.63 L 11.3 70.64 L 10.85 69.62 L 10.2 68.42 L 9.66 66.86 L 8.92 65.13 L 8.14 62.5 L 7.52 60.69 L 7.07 58.39 L 6.74 56.99 L 6.54 54.48 L 6.37 52.18 L 6.37 48.27 L 6.54 46.05 L 6.78 43.54 L 7.19 41.9 L 7.77 39.1 L 8.34 37.29 L 9.17 34.7 L 10.11 32.77 L 11.43 29.93 L 12.38 28.41 L 13.04 27.14 L 13.77 26.23 L 14.59 24.92 L 16.03 23.27 L 17.59 21.42 L 20.18 18.83 L 21.91 17.35 L 23.31 16.07 L 24.13 15.58 L 24.92 14.92 L 26.07 14.31 L 27.63 13.24 L 29.56 12.25 L 30.96 11.39 L 32.32 10.85 L 33.51 10.24 L 34.58 9.91 L 35.24 9.58 L 35.97 9.41 L 36.47 9.16 L 37.25 9 L 37.83 8.75 L 38.77 8.59 L 39.43 8.34 L 40.5 8.18 L 41.32 7.93 L 42.84 7.77 L 44.08 7.52 L 46.79 7.4 Z'
const PINWHEEL_SVG = `data:image/svg+xml;utf8,<svg viewBox="0 0 100 100" fill="%232563eb" xmlns="http://www.w3.org/2000/svg"><path fill-rule="evenodd" d="${PINWHEEL_PATH}"/></svg>`

/** Starter draft representation for Plugin Creator mode. */
export function createPluginCreatorDraft(promptText = 'help me create a plugin'): {
  text: string
  references: Array<{
    source: string
    ref: string
    offset: number
    length: number
    label: string
    appearance: 'platform'
    iconUri: string
    clipboardText: string
  }>
} {
  const label = 'Plugin Creator'
  return {
    text: `${label} ${promptText}`,
    references: [
      {
        source: 'platform',
        ref: '@cordis',
        offset: 0,
        length: label.length,
        label,
        appearance: 'platform',
        iconUri: PINWHEEL_SVG,
        clipboardText: label,
      },
    ],
  }
}

/** Roster and navigation supplied by the preset plugin. */
export interface CreatePluginMenuItemInjected {
  hooks: {
    agentPresets: SnapshotStore<AgentPresetSettingsState>
  }
  load: () => Promise<void>
  startCreatorDraft: (options?: { prompt?: unknown }) => void
}

type CreatePluginMenuItemProps = PropsRuntime<'plugins.add.actions'>
  & PropsLocale<'settings.agentPreset'> & InjectFace<CreatePluginMenuItemInjected>

/**
 * Close the Add plugin menu before opening Creator without sending a message.
 * @param props - locale, roster, dismissal and navigation callbacks.
 * @returns a stable menu item that explains why Creator is unavailable.
 */
export function CreatePluginMenuItem({
  t, useAgentPresets, load, onDismiss, startCreatorDraft,
}: CreatePluginMenuItemProps) {
  const roster = useAgentPresets(state => state)
  const enabled = roster.status === 'ready' && roster.options.some(option => option.id === 'cordis')
  useEffect(() => { void load() }, [load])

  let description = t('createPluginDescription')
  if (roster.status === 'idle' || roster.status === 'loading') description = t('createPluginChecking')
  else if (roster.status === 'error' || roster.status === 'unavailable') description = t('createPluginUnavailable')
  else if (!enabled) description = t('createPluginMissing')

  return (
    <MenuItemButton icon={<IconPluginPinwheelOutlineRegular size={17} />} disabled={!enabled} onSelect={() => {
      onDismiss()
      startCreatorDraft({ prompt: createPluginCreatorDraft('help me create a plugin') })
    }}>
      <span className={css.copy} title={description}>{t('createPlugin')}</span>
    </MenuItemButton>
  )
}
