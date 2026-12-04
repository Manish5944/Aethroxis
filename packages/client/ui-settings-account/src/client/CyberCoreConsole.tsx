/**
 * Unified CyberCore Security Console mounted into Aethroxis's `main` slot while
 * CyberCore mode is ON.
 */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { Button, Input, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import { CyberCoreShieldGlyph } from './CyberCoreIcon.tsx'
import type { CyberCoreStoreHandle } from './cybercore-store.ts'
import css from './CyberCoreConsole.module.css'

export interface CyberCoreConsoleInjected {
  store: CyberCoreStoreHandle
  closeConsole: () => void
}

export type CyberCoreConsoleProps = InjectFace<CyberCoreConsoleInjected> & PropsLocale<'settings.account'>

interface FindingRecord {
  finding_id?: string
  title?: string
  severity?: string
  status?: string
  asset?: string
  source_tool?: string
  evidence_reference?: string
}

interface ApprovalRecord {
  id: string
  tool_id?: string
  action_type?: string
  target?: string
  reason?: string
  status?: string
}

function severityTone(severity: string | undefined): 'danger' | 'warning' | 'info' | 'neutral' {
  switch ((severity ?? '').toLowerCase()) {
    case 'critical':
    case 'high':
      return 'danger'
    case 'medium':
      return 'warning'
    case 'low':
      return 'info'
    default:
      return 'neutral'
  }
}

/**
 * Interactive Security Console for running unified assessments, reviewing prioritized
 * findings, approving HITL actions, exporting SARIF, and triggering Emergency Stop.
 */
export function CyberCoreConsole({ store, closeConsole, t }: CyberCoreConsoleProps): ReactNode {
  const client = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const [target, setTarget] = useState('')
  const [findings, setFindings] = useState<FindingRecord[]>([])
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([])
  const [assessOutput, setAssessOutput] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const loadConsoleData = async (): Promise<void> => {
    setLocalError(null)
    try {
      await store.refresh()
      const [findingsRes, approvalsRes] = await Promise.all([
        store.proxy<FindingRecord[]>('GET', '/api/findings'),
        store.proxy<ApprovalRecord[]>('GET', '/api/approvals'),
      ])
      setFindings(Array.isArray(findingsRes) ? findingsRes.slice(0, 20) : [])
      const pendingList = Array.isArray(approvalsRes)
        ? approvalsRes.filter(item => item.status === 'pending')
        : []
      setApprovals(pendingList)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err))
    }
  }

  useEffect(() => {
    if (client.status.enabled && client.status.backendHealthy) {
      void loadConsoleData()
    }
  }, [client.status.enabled, client.status.backendHealthy])

  const runUnifiedAssess = async (): Promise<void> => {
    const trimmed = target.trim()
    if (!trimmed) return
    setLocalError(null)
    setAssessOutput(null)
    try {
      const res = await store.proxy('POST', '/api/unified/assess', {
        target: trimmed,
        objective: `Unified CyberCore security assessment for ${trimmed}`,
        run_browser_inspect: false,
        run_network_scan: false,
      })
      setAssessOutput(JSON.stringify(res, null, 2))
      await loadConsoleData()
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err))
    }
  }

  const toggleEmergencyStop = async (): Promise<void> => {
    const emergencyStop = client.status.dashboard?.emergency_stop === true
    setLocalError(null)
    try {
      await store.proxy('POST', '/api/security/emergency-stop', {
        active: !emergencyStop,
        actor: 'aethroxis-operator',
      })
      await store.refresh()
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err))
    }
  }

  const decideApproval = async (id: string, approve: boolean): Promise<void> => {
    setLocalError(null)
    try {
      await store.proxy('POST', `/api/approvals/${encodeURIComponent(id)}/decide`, {
        decision: approve ? 'approved' : 'rejected',
        decided_by: 'aethroxis-operator',
        note: 'Decided from Aethroxis CyberCore Console',
      })
      await loadConsoleData()
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err))
    }
  }

  const exportSarif = async (): Promise<void> => {
    setLocalError(null)
    try {
      const sarif = await store.proxy('GET', '/api/reports/sarif')
      const blob = new Blob([JSON.stringify(sarif, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'cybercore-findings.sarif.json'
      anchor.click()
      URL.revokeObjectURL(url)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : String(err))
    }
  }

  const turnOffCyberCore = async (): Promise<void> => {
    await store.toggle(false)
    closeConsole()
  }

  const emergencyStop = client.status.dashboard?.emergency_stop === true
  const postureScore = client.status.dashboard?.security_posture?.score
  const totalFindings = client.status.dashboard?.security_posture?.total_findings ?? findings.length
  const pendingCount = client.status.dashboard?.pending_approvals_count ?? approvals.length

  return (
    <div className={css.page}>
      <header className={css.header}>
        <div className={css.titleGroup}>
          <div className={css.iconBadge}>
            <CyberCoreShieldGlyph size={20} active />
          </div>
          <div>
            <h1 className={css.title}>{t('cybercorePanelTitle')}</h1>
            <p className={css.subtitle}>{t('cybercoreSubtitle')}</p>
          </div>
        </div>
        <div className={css.headerActions}>
          <Button variant="outline" disabled={client.busyAction} onClick={() => { void loadConsoleData() }}>
            {t('cybercoreRefresh')}
          </Button>
          <Button variant="outline" disabled={client.busyAction || !client.status.backendHealthy} onClick={() => { void exportSarif() }}>
            {t('cybercoreExportSarif')}
          </Button>
          <Button
            variant={emergencyStop ? 'primary' : 'outline'}
            className={emergencyStop ? undefined : css.dangerButton}
            disabled={client.busyAction || !client.status.backendHealthy}
            onClick={() => { void toggleEmergencyStop() }}
          >
            {emergencyStop ? t('cybercoreEmergencyReset') : t('cybercoreEmergencyStop')}
          </Button>
          <Button variant="ghost" disabled={client.toggling} onClick={() => { void turnOffCyberCore() }}>
            {t('cybercoreTurnOff')}
          </Button>
        </div>
      </header>

      {(localError ?? client.actionError ?? client.status.lastError) !== null && (
        <div className={css.errorBox} role="alert">
          {localError ?? client.actionError ?? client.status.lastError}
        </div>
      )}

      <section className={css.statsGrid}>
        <div className={css.card}>
          <span className={css.cardLabel}>{t('cybercorePosture')}</span>
          <span className={css.cardValue}>{typeof postureScore === 'number' ? `${String(postureScore)} / 100` : '—'}</span>
          <div className={css.statusRow}>
            <StateDot state={client.status.backendHealthy ? 'done' : 'error'} />
            <span>{client.status.backendHealthy ? t('cybercoreBackendOnline') : t('cybercoreBackendOffline')}</span>
          </div>
        </div>

        <div className={css.card}>
          <span className={css.cardLabel}>{t('cybercoreToolsHeading')}</span>
          <span className={css.cardValue}>{String(client.status.registeredTools.length)}</span>
          <div className={css.statusRow}>
            <StateDot state={client.status.mcpConnected ? 'done' : 'warning'} />
            <span>{client.status.mcpConnected ? t('cybercoreMcpReady') : t('cybercoreMcpIdle')}</span>
          </div>
        </div>

        <div className={css.card}>
          <span className={css.cardLabel}>{t('cybercoreFindings')}</span>
          <span className={css.cardValue}>{String(totalFindings)}</span>
        </div>

        <div className={css.card}>
          <span className={css.cardLabel}>{t('cybercoreApprovals')}</span>
          <span className={css.cardValue}>{String(pendingCount)}</span>
          {emergencyStop && <Tag tone="danger">{t('cybercoreEmergencyActive')}</Tag>}
        </div>
      </section>

      <section className={css.panel}>
        <h2 className={css.panelTitle}>{t('cybercoreRunAssess')}</h2>
        <div className={css.formRow}>
          <Input
            {...(css.targetInput !== undefined ? { className: css.targetInput } : {})}
            value={target}
            onChange={(event) => { setTarget(event.target.value) }}
            placeholder={t('cybercoreTargetPlaceholder')}
            aria-label={t('cybercoreTargetLabel')}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void runUnifiedAssess()
            }}
          />
          <Button
            variant="primary"
            disabled={client.busyAction || !client.status.backendHealthy || target.trim().length === 0}
            onClick={() => { void runUnifiedAssess() }}
          >
            {client.busyAction ? t('cybercoreRunning') : t('cybercoreRunAssess')}
          </Button>
        </div>
        {assessOutput !== null && (
          <pre className={css.listItem}>{assessOutput}</pre>
        )}
      </section>

      <div className={css.splitGrid}>
        <section className={css.panel}>
          <h2 className={css.panelTitle}>{t('cybercoreFindings')}</h2>
          {findings.length === 0 ? (
            <span className={css.itemMeta}>{t('cybercoreNoFindings')}</span>
          ) : (
            <ul className={css.list}>
              {findings.map((finding, idx) => (
                <li key={finding.finding_id ?? String(idx)} className={css.listItem}>
                  <div className={css.itemTop}>
                    <span>{finding.title ?? finding.finding_id ?? t('cybercoreFindings')}</span>
                    <Tag tone={severityTone(finding.severity)}>{(finding.severity ?? 'info').toUpperCase()}</Tag>
                  </div>
                  {(finding.asset ?? finding.evidence_reference ?? finding.source_tool) !== undefined && (
                    <span className={css.itemMeta}>{finding.asset ?? finding.evidence_reference ?? finding.source_tool}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className={css.panel}>
          <h2 className={css.panelTitle}>{t('cybercoreApprovals')}</h2>
          {approvals.length === 0 ? (
            <span className={css.itemMeta}>{t('cybercoreNoApprovals')}</span>
          ) : (
            <ul className={css.list}>
              {approvals.map(item => (
                <li key={item.id} className={css.listItem}>
                  <div className={css.itemTop}>
                    <span>{item.action_type ?? item.tool_id ?? item.id}</span>
                    {item.tool_id && <Tag tone="warning">{item.tool_id}</Tag>}
                  </div>
                  {(item.target ?? item.reason) !== undefined && (
                    <span className={css.itemMeta}>{item.target ?? item.reason}</span>
                  )}
                  <div className={css.formRow}>
                    <Button variant="primary" size="sm" disabled={client.busyAction} onClick={() => { void decideApproval(item.id, true) }}>
                      {t('cybercoreApprove')}
                    </Button>
                    <Button variant="outline" size="sm" className={css.dangerButton} disabled={client.busyAction} onClick={() => { void decideApproval(item.id, false) }}>
                      {t('cybercoreReject')}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {client.status.registeredTools.length > 0 && (
        <section className={css.panel}>
          <h2 className={css.panelTitle}>{t('cybercoreToolsHeading')}</h2>
          <div className={css.toolGrid}>
            {client.status.registeredTools.map(toolName => (
              <Tag key={toolName} tone="outline">{toolName}</Tag>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
