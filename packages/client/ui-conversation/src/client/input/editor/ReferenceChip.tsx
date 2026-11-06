/**
 * Visual body of one inline reference chip: the DecoratorNode's React
 * face. Pure display — identity, invalidation, and lifecycle live on the
 * ReferenceChipNode; this component renders whatever the node carries.
 */
import clsx from 'clsx'
import type { ReactNode } from 'react'
import { ReferenceIconRegular } from '@deepseek-ai/dsh-client-ui-primitives'
import type { ReferenceIconKind } from '@deepseek-ai/dsh-client-ui-primitives'
import css from './ReferenceChip.module.css'
import referenceCss from './composer-editor.module.css'

/** Display inputs of one chip (the node's cached owner projections). */
export interface ReferenceChipProps {
  readonly label: string
  /** Domain glyph; absent renders the trigger marker instead of an icon. */
  readonly appearance?: ReferenceIconKind | 'platform' | undefined
  /** Custom logo icon URI (e.g. platform icon). */
  readonly iconUri?: string | undefined
  /** Owner-resolution failure styling bit. */
  readonly invalid: boolean
}

/**
 * Render one inline reference chip.
 * @param props - label, optional domain glyph, icon URI, and the invalid bit.
 * @returns the chip body (icon + truncating label).
 */
export function ReferenceChip({ label, appearance, iconUri, invalid }: ReferenceChipProps): ReactNode {
  let glyph: ReactNode
  if (iconUri !== undefined && iconUri.length > 0) {
    glyph = (
      <img
        src={iconUri}
        alt=""
        className={css.icon}
        style={{ width: 14, height: 14, objectFit: 'contain', flex: 'none', verticalAlign: '-1px' }}
      />
    )
  } else if (appearance === undefined || appearance === 'platform') {
    glyph = <span className={css.marker} aria-hidden>@</span>
  } else {
    glyph = <ReferenceIconRegular kind={appearance} size={14} className={css.icon} />
  }

  return (
    <span className={clsx(referenceCss.reference, css.chip, appearance === 'file' && !invalid && referenceCss.openable, invalid && css.invalid)} title={label}>
      {glyph}
      <span className={css.label}>{label}</span>
    </span>
  )
}
