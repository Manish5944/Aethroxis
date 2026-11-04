import type { IconProps } from './icons/props.ts'
import { FISH_LOGO_PATH } from './FishLogo.tsx'

/** Display options for the official brand wordmark. */
export interface BrandWordmarkProps extends IconProps {
  /** Whether to include the leading vortex mark; defaults to true. */
  includeMark?: boolean | undefined
}

/**
 * Render the full Aethroxis brand wordmark.
 * @param props.size - height in px (default 24; width follows the selected artwork).
 * @param props.className - extra class for layout placement.
 * @param props.includeMark - whether to include the leading brand mark.
 * @returns the wordmark svg (aria-hidden decorative brand art).
 */
export function BrandWordmark({ size = 24, className, includeMark = true }: BrandWordmarkProps) {
  const width = includeMark ? 140 : 108
  return (
    <svg
      width={(size * width) / 24}
      height={size}
      className={className}
      viewBox={includeMark ? '0 0 140 24' : '32 0 108 24'}
      fill="none"
      aria-hidden="true"
    >
      {includeMark && (
        <g transform="translate(0, 0) scale(0.24)">
          <path d={FISH_LOGO_PATH} fill="currentColor" fillRule="evenodd" />
        </g>
      )}
      <text
        x="32"
        y="17.5"
        fill="currentColor"
        fontFamily="system-ui, -apple-system, 'Segoe UI', Roboto, Inter, sans-serif"
        fontSize="17"
        fontWeight="650"
        letterSpacing="0.02em"
      >
        Aethroxis
      </text>
    </svg>
  )
}
