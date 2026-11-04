/**
 * Modal dialog for configuring and adding a custom Model Context Protocol (MCP) server.
 * Connects external stdio commands or Streamable HTTP servers conforming to @deepseek-ai/dsh-mcp-client.
 */

import { useId, useMemo, useState, type ReactNode } from 'react'
import {
  Button,
  IconCheckOutlineRegular,
  IconChevronDownOutlineRegular,
  IconChevronUpOutlineRegular,
  IconCopyOutlineRegular,
  IconPlusOutlineRegular,
  IconTrashOutlineRegular,
  Modal,
  Switch,
} from '@deepseek-ai/dsh-client-ui-primitives'
import {
  formatMcpYaml,
  type CustomMcpServerConfig,
} from './custom-mcp-store.ts'
import type { Translate } from './presentation.ts'
import css from './CustomMcpModal.module.css'

/** Model Context Protocol logo icon. */
function IconMcpLogo({ size = 20 }: { readonly size?: number }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M13.85 0a4.16 4.16 0 0 0-2.95 1.217L1.456 10.66a.835.835 0 0 0 0 1.18.835.835 0 0 0 1.18 0l9.442-9.442a2.49 2.49 0 0 1 3.541 0a2.49 2.49 0 0 1 0 3.541L8.59 12.97l-.1.1a.835.835 0 0 0 0 1.18.835.835 0 0 0 1.18 0l.1-.098l7.03-7.034a2.49 2.49 0 0 1 3.542 0l.049.05a2.49 2.49 0 0 1 0 3.54l-8.54 8.54a1.96 1.96 0 0 0 0 2.755l1.753 1.753a.835.835 0 0 0 1.18 0a.835.835 0 0 0 0-1.18l-1.753-1.753a.266.266 0 0 1 0-.394l8.54-8.54a4.185 4.185 0 0 0 0-5.9l-.05-.05a4.16 4.16 0 0 0-2.95-1.218c-.2 0-.401.02-.6.048a4.17 4.17 0 0 0-1.17-3.552A4.16 4.16 0 0 0 13.85 0m0 3.333a.84.84 0 0 0-.59.245L6.275 10.56a4.186 4.186 0 0 0 0 5.902a4.186 4.186 0 0 0 5.902 0L19.16 9.48a.835.835 0 0 0 0-1.18.835.835 0 0 0-1.18 0l-6.985 6.984a2.49 2.49 0 0 1-3.54 0a2.49 2.49 0 0 1 0-3.54l6.983-6.985a.835.835 0 0 0 0-1.18.84.84 0 0 0-.59-.245" />
    </svg>
  )
}

const SERVER_NAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/

interface KeyValuePair {
  readonly id: string
  key: string
  value: string
}

export interface CustomMcpModalProps {
  readonly open: boolean
  readonly onClose: () => void
  readonly t: Translate
  readonly onSave: (server: CustomMcpServerConfig) => void
  readonly initialConfig?: CustomMcpServerConfig
}

/**
 * Dialog for adding or editing a custom MCP server.
 * @param props - modal visibility, localization, and save callback.
 */
export function CustomMcpModal({
  open,
  onClose,
  t,
  onSave,
  initialConfig,
}: CustomMcpModalProps): ReactNode {
  const dialogId = useId()
  const [serverName, setServerName] = useState(initialConfig?.serverName ?? '')
  const [serverNameError, setServerNameError] = useState<string | null>(null)
  const [transport, setTransport] = useState<'stdio' | 'streamable-http'>(initialConfig?.transport ?? 'stdio')

  // stdio fields
  const [command, setCommand] = useState(initialConfig?.command ?? '')
  const [commandError, setCommandError] = useState<string | null>(null)
  const [argsStr, setArgsStr] = useState((initialConfig?.args ?? []).join(' '))
  const [cwd, setCwd] = useState(initialConfig?.cwd ?? '')
  const [envPairs, setEnvPairs] = useState<readonly KeyValuePair[]>(() => {
    if (!initialConfig?.env) return []
    return Object.entries(initialConfig.env).map(([k, v], idx) => ({ id: `env-${idx}`, key: k, value: v }))
  })

  // streamable-http fields
  const [url, setUrl] = useState(initialConfig?.url ?? '')
  const [urlError, setUrlError] = useState<string | null>(null)
  const [headersPairs, setHeadersPairs] = useState<readonly KeyValuePair[]>(() => {
    if (!initialConfig?.headers) return []
    return Object.entries(initialConfig.headers).map(([k, v], idx) => ({ id: `hdr-${idx}`, key: k, value: v }))
  })

  // Advanced settings
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [timeoutSec, setTimeoutSec] = useState(Math.round((initialConfig?.toolCallTimeoutMs ?? 60_000) / 1000))
  const [failOnStartup, setFailOnStartup] = useState(initialConfig?.failOnStartupError ?? false)
  const [maxInstructions, setMaxInstructions] = useState(initialConfig?.maxInstructionBytes ?? 32_768)
  const [reconnectEnabled, setReconnectEnabled] = useState(initialConfig?.reconnect?.enabled ?? true)
  const [initialDelayMs, setInitialDelayMs] = useState(initialConfig?.reconnect?.initialDelayMs ?? 500)
  const [maxDelayMs, setMaxDelayMs] = useState(initialConfig?.reconnect?.maxDelayMs ?? 30_000)
  const [maxAttempts, setMaxAttempts] = useState(initialConfig?.reconnect?.maxAttempts ?? 10)
  const [copied, setCopied] = useState(false)

  // Construct current config object
  const currentConfig: CustomMcpServerConfig = useMemo(() => {
    const envObj: Record<string, string> = {}
    for (const pair of envPairs) {
      if (pair.key.trim() !== '') envObj[pair.key.trim()] = pair.value
    }

    const headersObj: Record<string, string> = {}
    for (const pair of headersPairs) {
      if (pair.key.trim() !== '') headersObj[pair.key.trim()] = pair.value
    }

    const parsedArgs = argsStr.trim() === '' ? [] : argsStr.split(/\s+/).filter(Boolean)

    return {
      id: initialConfig?.id ?? `mcp-${serverName.trim() || 'unnamed'}-${Date.now()}`,
      serverName: serverName.trim(),
      transport,
      ...(transport === 'stdio'
        ? {
            command: command.trim(),
            args: parsedArgs,
            cwd: cwd.trim() === '' ? undefined : cwd.trim(),
            env: Object.keys(envObj).length > 0 ? envObj : undefined,
          }
        : {
            url: url.trim(),
            headers: Object.keys(headersObj).length > 0 ? headersObj : undefined,
          }),
      toolCallTimeoutMs: timeoutSec * 1000,
      failOnStartupError: failOnStartup,
      maxInstructionBytes: maxInstructions,
      reconnect: {
        enabled: reconnectEnabled,
        initialDelayMs,
        maxDelayMs,
        maxAttempts,
      },
      enabled: initialConfig?.enabled ?? true,
      createdAt: initialConfig?.createdAt ?? Date.now(),
    }
  }, [
    serverName,
    transport,
    command,
    argsStr,
    cwd,
    envPairs,
    url,
    headersPairs,
    timeoutSec,
    failOnStartup,
    maxInstructions,
    reconnectEnabled,
    initialDelayMs,
    maxDelayMs,
    maxAttempts,
    initialConfig,
  ])

  const yamlSnippet = useMemo(() => formatMcpYaml(currentConfig), [currentConfig])

  const handleCopyYaml = (): void => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(yamlSnippet)
      setCopied(true)
      setTimeout(() => { setCopied(false) }, 2000)
    }
  }

  const addEnvPair = (): void => {
    setEnvPairs(prev => [...prev, { id: `env-${Date.now()}-${prev.length}`, key: '', value: '' }])
  }

  const updateEnvPair = (id: string, key: string, value: string): void => {
    setEnvPairs(prev => prev.map(p => (p.id === id ? { ...p, key, value } : p)))
  }

  const removeEnvPair = (id: string): void => {
    setEnvPairs(prev => prev.filter(p => p.id !== id))
  }

  const addHeaderPair = (): void => {
    setHeadersPairs(prev => [...prev, { id: `hdr-${Date.now()}-${prev.length}`, key: '', value: '' }])
  }

  const updateHeaderPair = (id: string, key: string, value: string): void => {
    setHeadersPairs(prev => prev.map(p => (p.id === id ? { ...p, key, value } : p)))
  }

  const removeHeaderPair = (id: string): void => {
    setHeadersPairs(prev => prev.filter(p => p.id !== id))
  }

  const handleSubmit = (event: React.FormEvent): void => {
    event.preventDefault()
    let valid = true

    const trimmedName = serverName.trim()
    if (!SERVER_NAME_PATTERN.test(trimmedName)) {
      setServerNameError(t('mcpServerNameInvalid'))
      valid = false
    } else {
      setServerNameError(null)
    }

    if (transport === 'stdio') {
      if (command.trim() === '') {
        setCommandError(t('mcpCommandRequired'))
        valid = false
      } else {
        setCommandError(null)
      }
    } else {
      if (url.trim() === '' || !url.trim().startsWith('http')) {
        setUrlError(t('mcpUrlRequired'))
        valid = false
      } else {
        setUrlError(null)
      }
    }

    if (!valid) return

    onSave(currentConfig)
    onClose()
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('addCustomMcpTitle')}
      closeLabel={t('close')}
      className={css.modal ?? ''}
      contentClassName={css.content ?? ''}
    >
      <form id={`${dialogId}-form`} className={css.form} onSubmit={handleSubmit} noValidate>
        <div className={css.header}>
          <div className={css.headerIcon} aria-hidden="true">
            <IconMcpLogo size={20} />
          </div>
          <div className={css.headerTexts}>
            <h2 className={css.title}>{t('addCustomMcpTitle')}</h2>
            <p className={css.description}>{t('addCustomMcpDescription')}</p>
          </div>
        </div>

        {/* Server Name / Namespace */}
        <div className={css.field}>
          <label className={css.label} htmlFor={`${dialogId}-name`}>
            <span>
              {t('mcpServerName')}
              <span className={css.required} aria-hidden="true">*</span>
            </span>
          </label>
          <input
            id={`${dialogId}-name`}
            type="text"
            className={css.textInput}
            value={serverName}
            placeholder={t('mcpServerNamePlaceholder')}
            aria-invalid={serverNameError !== null}
            onChange={(e) => {
              setServerName(e.target.value)
              if (serverNameError) setServerNameError(null)
            }}
          />
          {serverNameError !== null ? (
            <p className={css.errorText} role="alert">{serverNameError}</p>
          ) : (
            <p className={css.helpText}>{t('mcpServerNameHelp')}</p>
          )}
        </div>

        {/* Transport Selection */}
        <div className={css.field}>
          <label className={css.label}>
            <span>{t('mcpTransport')}</span>
          </label>
          <div className={css.transportSelector} role="radiogroup">
            <button
              type="button"
              role="radio"
              aria-checked={transport === 'stdio'}
              className={`${css.transportButton} ${transport === 'stdio' ? css.transportButtonActive : ''}`}
              onClick={() => { setTransport('stdio') }}
            >
              {t('mcpTransportStdio')}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={transport === 'streamable-http'}
              className={`${css.transportButton} ${transport === 'streamable-http' ? css.transportButtonActive : ''}`}
              onClick={() => { setTransport('streamable-http') }}
            >
              {t('mcpTransportHttp')}
            </button>
          </div>
        </div>

        {/* stdio Transport Fields */}
        {transport === 'stdio' ? (
          <>
            <div className={css.field}>
              <label className={css.label} htmlFor={`${dialogId}-command`}>
                <span>
                  {t('mcpCommand')}
                  <span className={css.required} aria-hidden="true">*</span>
                </span>
              </label>
              <input
                id={`${dialogId}-command`}
                type="text"
                className={css.textInput}
                value={command}
                placeholder={t('mcpCommandPlaceholder')}
                aria-invalid={commandError !== null}
                onChange={(e) => {
                  setCommand(e.target.value)
                  if (commandError) setCommandError(null)
                }}
              />
              {commandError !== null ? (
                <p className={css.errorText} role="alert">{commandError}</p>
              ) : null}
            </div>

            <div className={css.field}>
              <label className={css.label} htmlFor={`${dialogId}-args`}>
                <span>{t('mcpArgs')}</span>
              </label>
              <input
                id={`${dialogId}-args`}
                type="text"
                className={css.textInput}
                value={argsStr}
                placeholder={t('mcpArgsPlaceholder')}
                onChange={(e) => { setArgsStr(e.target.value) }}
              />
            </div>

            <div className={css.field}>
              <label className={css.label} htmlFor={`${dialogId}-cwd`}>
                <span>{t('mcpCwd')}</span>
              </label>
              <input
                id={`${dialogId}-cwd`}
                type="text"
                className={css.textInput}
                value={cwd}
                placeholder={t('mcpCwdPlaceholder')}
                onChange={(e) => { setCwd(e.target.value) }}
              />
            </div>

            {/* Environment Variables */}
            <div className={css.kvSection}>
              <div className={css.kvHeader}>
                <span>{t('mcpEnvVars')}</span>
                <button
                  type="button"
                  className={css.addPairButton}
                  onClick={addEnvPair}
                >
                  <IconPlusOutlineRegular size={12} aria-hidden="true" />
                  <span>{t('mcpAddPair')}</span>
                </button>
              </div>
              {envPairs.map((pair) => (
                <div key={pair.id} className={css.kvRow}>
                  <input
                    type="text"
                    className={css.kvInput}
                    placeholder={t('mcpKeyPlaceholder')}
                    value={pair.key}
                    onChange={(e) => { updateEnvPair(pair.id, e.target.value, pair.value) }}
                  />
                  <input
                    type="text"
                    className={css.kvInput}
                    placeholder={t('mcpValPlaceholder')}
                    value={pair.value}
                    onChange={(e) => { updateEnvPair(pair.id, pair.key, e.target.value) }}
                  />
                  <button
                    type="button"
                    className={css.removeButton}
                    aria-label={t('delete')}
                    onClick={() => { removeEnvPair(pair.id) }}
                  >
                    <IconTrashOutlineRegular size={14} />
                  </button>
                </div>
              ))}
            </div>
          </>
        ) : (
          /* streamable-http Transport Fields */
          <>
            <div className={css.field}>
              <label className={css.label} htmlFor={`${dialogId}-url`}>
                <span>
                  {t('mcpUrl')}
                  <span className={css.required} aria-hidden="true">*</span>
                </span>
              </label>
              <input
                id={`${dialogId}-url`}
                type="url"
                className={css.textInput}
                value={url}
                placeholder={t('mcpUrlPlaceholder')}
                aria-invalid={urlError !== null}
                onChange={(e) => {
                  setUrl(e.target.value)
                  if (urlError) setUrlError(null)
                }}
              />
              {urlError !== null ? (
                <p className={css.errorText} role="alert">{urlError}</p>
              ) : null}
            </div>

            {/* HTTP Headers */}
            <div className={css.kvSection}>
              <div className={css.kvHeader}>
                <span>{t('mcpHeaders')}</span>
                <button
                  type="button"
                  className={css.addPairButton}
                  onClick={addHeaderPair}
                >
                  <IconPlusOutlineRegular size={12} aria-hidden="true" />
                  <span>{t('mcpAddPair')}</span>
                </button>
              </div>
              {headersPairs.map((pair) => (
                <div key={pair.id} className={css.kvRow}>
                  <input
                    type="text"
                    className={css.kvInput}
                    placeholder={t('mcpKeyPlaceholder')}
                    value={pair.key}
                    onChange={(e) => { updateHeaderPair(pair.id, e.target.value, pair.value) }}
                  />
                  <input
                    type="text"
                    className={css.kvInput}
                    placeholder={t('mcpValPlaceholder')}
                    value={pair.value}
                    onChange={(e) => { updateHeaderPair(pair.id, pair.key, e.target.value) }}
                  />
                  <button
                    type="button"
                    className={css.removeButton}
                    aria-label={t('delete')}
                    onClick={() => { removeHeaderPair(pair.id) }}
                  >
                    <IconTrashOutlineRegular size={14} />
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {/* Collapsible Advanced Settings */}
        <div className={css.accordionSection}>
          <button
            type="button"
            className={css.accordionTrigger}
            aria-expanded={advancedOpen}
            onClick={() => { setAdvancedOpen(open => !open) }}
          >
            <span>{t('mcpAdvancedSettings')}</span>
            {advancedOpen ? <IconChevronUpOutlineRegular size={14} /> : <IconChevronDownOutlineRegular size={14} />}
          </button>
          {advancedOpen ? (
            <div className={css.accordionContent}>
              <div className={css.field}>
                <label className={css.label} htmlFor={`${dialogId}-timeout`}>
                  <span>{t('mcpTimeout')}</span>
                </label>
                <input
                  id={`${dialogId}-timeout`}
                  type="number"
                  min="5"
                  max="600"
                  className={css.textInput}
                  value={timeoutSec}
                  onChange={(e) => { setTimeoutSec(Number(e.target.value)) }}
                />
              </div>

              <div className={css.toggleRow}>
                <span className={css.toggleLabel}>{t('mcpFailOnStartup')}</span>
                <Switch
                  checked={failOnStartup}
                  label={t('mcpFailOnStartup')}
                  onChange={setFailOnStartup}
                />
              </div>

              <div className={css.field}>
                <label className={css.label} htmlFor={`${dialogId}-max-bytes`}>
                  <span>{t('mcpMaxInstructions')}</span>
                </label>
                <input
                  id={`${dialogId}-max-bytes`}
                  type="number"
                  min="1024"
                  max="524288"
                  className={css.textInput}
                  value={maxInstructions}
                  onChange={(e) => { setMaxInstructions(Number(e.target.value)) }}
                />
              </div>

              <div className={css.toggleRow}>
                <span className={css.toggleLabel}>{t('mcpReconnectEnabled')}</span>
                <Switch
                  checked={reconnectEnabled}
                  label={t('mcpReconnectEnabled')}
                  onChange={setReconnectEnabled}
                />
              </div>

              {reconnectEnabled ? (
                <>
                  <div className={css.field}>
                    <label className={css.label} htmlFor={`${dialogId}-reconnect-delay`}>
                      <span>{t('mcpInitialDelay')}</span>
                    </label>
                    <input
                      id={`${dialogId}-reconnect-delay`}
                      type="number"
                      min="100"
                      className={css.textInput}
                      value={initialDelayMs}
                      onChange={(e) => { setInitialDelayMs(Number(e.target.value)) }}
                    />
                  </div>
                  <div className={css.field}>
                    <label className={css.label} htmlFor={`${dialogId}-reconnect-max`}>
                      <span>{t('mcpMaxDelay')}</span>
                    </label>
                    <input
                      id={`${dialogId}-reconnect-max`}
                      type="number"
                      min="1000"
                      className={css.textInput}
                      value={maxDelayMs}
                      onChange={(e) => { setMaxDelayMs(Number(e.target.value)) }}
                    />
                  </div>
                  <div className={css.field}>
                    <label className={css.label} htmlFor={`${dialogId}-reconnect-attempts`}>
                      <span>{t('mcpMaxAttempts')}</span>
                    </label>
                    <input
                      id={`${dialogId}-reconnect-attempts`}
                      type="number"
                      min="1"
                      className={css.textInput}
                      value={maxAttempts}
                      onChange={(e) => { setMaxAttempts(Number(e.target.value)) }}
                    />
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Collapsible YAML Preview */}
        <div className={css.accordionSection}>
          <button
            type="button"
            className={css.accordionTrigger}
            aria-expanded={previewOpen}
            onClick={() => { setPreviewOpen(open => !open) }}
          >
            <span>{t('mcpConfigPreview')}</span>
            {previewOpen ? <IconChevronUpOutlineRegular size={14} /> : <IconChevronDownOutlineRegular size={14} />}
          </button>
          {previewOpen ? (
            <div className={css.accordionContent}>
              <div className={css.yamlPreviewBox}>
                <div className={css.yamlHeader}>
                  <span>{t('mcpConfigSnippetHint')}</span>
                  <button
                    type="button"
                    className={css.copyButton}
                    onClick={handleCopyYaml}
                  >
                    {copied ? (
                      <>
                        <IconCheckOutlineRegular size={12} aria-hidden="true" />
                        <span>{t('mcpCopied')}</span>
                      </>
                    ) : (
                      <>
                        <IconCopyOutlineRegular size={12} aria-hidden="true" />
                        <span>{t('mcpCopyYaml')}</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className={css.yamlCode}><code>{yamlSnippet}</code></pre>
              </div>
            </div>
          ) : null}
        </div>

        {/* Actions Footer */}
        <div className={css.footer}>
          <Button variant="outline" type="button" onClick={onClose}>
            {t('cancel')}
          </Button>
          <Button variant="primary" type="submit">
            {t('mcpSaveButton')}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
