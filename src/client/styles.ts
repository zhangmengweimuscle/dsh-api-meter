/**
 * Plugin-owned stylesheet. The browser half injects one `<style>` tag for the
 * life of the plugin, so class names carry the plugin prefix instead of a
 * hashed CSS-module scope.
 *
 * The tag is marked with the plugin's own attribute rather than `data-plugin`:
 * since DSH 0.2.x `data-plugin` attributes the module system's slot anchors and
 * stylesheet ownership, which this hand-written sheet is not part of.
 *
 * @module dsh-api-meter/src/client/styles
 */

const PREFIX = 'dsh-api-meter'

/** Attribute marking the plugin's own stylesheet tag. */
export const STYLE_ATTRIBUTE = 'data-api-meter-style'

/** Injected tag's marker value. */
export const STYLE_PLUGIN_ID = PREFIX

/** Root class of the sidebar action. */
export const LAYER_CLASS = `${PREFIX}-layer`
/** Root class modifier for the collapsed rail. */
export const RAIL_CLASS = `${PREFIX}-is-rail`
/** Trigger button class. */
export const BADGE_CLASS = `${PREFIX}-badge`
/** Trigger label span class. */
export const BADGE_LABEL_CLASS = `${PREFIX}-badge-label`
/** Trigger figure span class. */
export const BADGE_COUNT_CLASS = `${PREFIX}-badge-count`
/** Popover surface class. */
export const PANEL_CLASS = `${PREFIX}-panel`
/** Popover header class. */
export const HEADER_CLASS = `${PREFIX}-header`
/** Popover title class. */
export const TITLE_CLASS = `${PREFIX}-title`
/** Header icon-button class. */
export const ICON_BUTTON_CLASS = `${PREFIX}-icon-button`
/** Scrolling body class. */
export const BODY_CLASS = `${PREFIX}-body`
/** Section wrapper class. */
export const SECTION_CLASS = `${PREFIX}-section`
/** Section heading class. */
export const SECTION_TITLE_CLASS = `${PREFIX}-section-title`
/** One label/value line. */
export const ROW_CLASS = `${PREFIX}-row`
/** Line value class. */
export const VALUE_CLASS = `${PREFIX}-value`
/** Per-model card class. */
export const MODEL_CLASS = `${PREFIX}-model`
/** Per-model card heading class. */
export const MODEL_HEAD_CLASS = `${PREFIX}-model-head`
/** Per-model bucket line class. */
export const MODEL_LINE_CLASS = `${PREFIX}-model-line`
/** Muted informational line class. */
export const NOTE_CLASS = `${PREFIX}-note`
/** Failure line class. */
export const ERROR_CLASS = `${PREFIX}-error`

const CSS = `
.${LAYER_CLASS} {
  position: relative;
  flex: none;
  display: flex;
  align-items: center;
  width: 100%;
  height: 42px;
  margin: 8px 0 0;
}
.${LAYER_CLASS}.${RAIL_CLASS} {
  width: 36px;
  height: 36px;
  margin: 0;
}
.${BADGE_CLASS} {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  width: calc(100% + 4px);
  height: 42px;
  margin: 0 -2px;
  padding: 0 10px 0 8px;
  border: none;
  border-radius: 12px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 14px;
  cursor: pointer;
  overflow: hidden;
}
.${BADGE_CLASS}:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.${RAIL_CLASS} .${BADGE_CLASS} {
  justify-content: center;
  gap: 0;
  width: 36px;
  height: 36px;
  padding: 0;
  border-radius: 50%;
  corner-shape: round;
}
.${BADGE_LABEL_CLASS} {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.${BADGE_COUNT_CLASS} {
  flex: none;
  margin-left: auto;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  line-height: 16px;
  font-variant-numeric: tabular-nums;
}
/* Fixed so the sidebar's overflow clip cannot cut the popover; the offsets are
   measured from the trigger before paint. */
.${PANEL_CLASS} {
  position: fixed;
  z-index: 30;
  display: flex;
  flex-direction: column;
  width: 380px;
  max-width: calc(100vw - 24px);
  max-height: 60vh;
  overflow: hidden;
  border-radius: 12px;
  background: var(--dsw-alias-bg-overlay);
  box-shadow: var(--dsw-elevation-prominent);
}
.${HEADER_CLASS} {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 44px;
  padding: 10px 12px;
  box-sizing: border-box;
}
.${TITLE_CLASS} {
  font-size: 14px;
  font-weight: 500;
  line-height: 20px;
  color: var(--dsw-alias-label-primary);
}
.${ICON_BUTTON_CLASS} {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: none;
  border-radius: 999px;
  corner-shape: round;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
.${ICON_BUTTON_CLASS}:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-secondary);
}
.${BODY_CLASS} {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0 12px 12px;
}
.${SECTION_CLASS} {
  margin: 0 0 10px;
}
.${SECTION_TITLE_CLASS} {
  margin: 8px 0;
  font-size: 11px;
  font-weight: 500;
  line-height: 16px;
  color: var(--dsw-alias-label-caption);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.${ROW_CLASS} {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-secondary);
}
.${VALUE_CLASS} {
  flex: none;
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}
.${MODEL_CLASS} {
  margin-bottom: 6px;
  padding: 8px 10px;
  border: 0.5px solid var(--dsw-alias-border-l4);
  border-radius: 10px;
}
.${MODEL_HEAD_CLASS} {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  color: var(--dsw-alias-label-primary);
}
.${MODEL_LINE_CLASS} {
  margin-top: 4px;
  font-size: 11px;
  line-height: 16px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.${NOTE_CLASS} {
  margin: 4px 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-label-tertiary);
}
.${ERROR_CLASS} {
  margin: 4px 0;
  font-size: 12px;
  line-height: 18px;
  color: var(--dsw-alias-state-error-primary);
}
`

/**
 * Inject the plugin stylesheet.
 * @returns the disposer removing this exact tag.
 */
export function installMeterStyles(): () => void {
  const tag = document.createElement('style')
  tag.setAttribute(STYLE_ATTRIBUTE, STYLE_PLUGIN_ID)
  tag.textContent = CSS
  document.head.appendChild(tag)
  return () => { tag.remove() }
}
