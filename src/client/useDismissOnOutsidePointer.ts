/**
 * Dismissal for the trigger-owned usage popover.
 *
 * The panel is not a modal dialog: it closes when the pointer goes down
 * outside the trigger/root, and Escape closes it from the keyboard.
 *
 * @module dsh-api-meter/src/client/useDismissOnOutsidePointer
 */

import { useEffect } from 'react'
import type { RefObject } from 'react'

/**
 * Close an open popover when a pointerdown lands outside its root element.
 * @param root - element containing both the trigger and the open surface.
 * @param open - whether the surface is showing; false detaches the listeners.
 * @param setOpen - state setter invoked with false on dismissal.
 * @param onEscape - optional extra cleanup, used to return focus to the trigger.
 */
export function useDismissOnOutsidePointer(
  root: RefObject<HTMLElement | null>,
  open: boolean,
  setOpen: (open: boolean) => void,
  onEscape?: () => void,
): void {
  useEffect(() => {
    if (!open) return
    const closeOutside = (event: PointerEvent): void => {
      if (event.target instanceof Node && root.current?.contains(event.target) !== true) {
        setOpen(false)
      }
    }
    const closeOnEscape = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      setOpen(false)
      onEscape?.()
    }
    document.addEventListener('pointerdown', closeOutside)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOutside)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [root, open, setOpen, onEscape])
}
