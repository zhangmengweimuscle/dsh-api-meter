/**
 * Plugin-owned, current-color icons.
 *
 * DSH Client packages are private runtime modules; a third-party plugin must
 * not load their implementation as a module. Keeping these two small glyphs
 * here leaves the browser half with baseline React as its only shared runtime
 * dependency.
 *
 * @module dsh-api-meter/src/client/icons
 */

/** Props shared by the two inline icons. */
interface MeterIconProps {
  /** Rendered square size in CSS pixels. */
  readonly size?: number
}

/** API prompt glyph used by the sidebar trigger. */
export function IconApiOutlineRegular({ size = 14 }: MeterIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      aria-hidden="true"
    >
      <path vectorEffect="non-scaling-stroke" d="M2 3L7 8L2 13" />
      <path vectorEffect="non-scaling-stroke" d="M9 13H14" />
    </svg>
  )
}

/** Circular refresh glyph used by the panel's balance refresh action. */
export function IconRefreshOutlineRegular({ size = 14 }: MeterIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1}
      aria-hidden="true"
    >
      <path
        vectorEffect="non-scaling-stroke"
        d="M14.5 8a6.5 6.5 0 1 1-1.9-4.6L14.5 5.1"
      />
      <path vectorEffect="non-scaling-stroke" d="M14.5 1.5v3.6h-3.6" />
    </svg>
  )
}
