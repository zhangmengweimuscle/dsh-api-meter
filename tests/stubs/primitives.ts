/**
 * Test stand-in for `@deepseek-ai/dsh-client-ui-primitives/client`.
 *
 * Since DSH 0.2.3-alpha.2 the package is a dynamic plugin row whose browser
 * artifact is a module-loader closure bundle, so it cannot be imported from
 * Node. The panel test only needs the two icons and the dismiss hook to exist;
 * the real package's behavior is covered by DSH's own suites.
 *
 * @module dsh-api-meter/tests/stubs/primitives
 */

/** Stub icon: the panel does not assert on icon artwork. */
export function IconApiOutlineRegular(_props: { size?: number }): null {
  return null
}

/** Stub icon: the panel does not assert on icon artwork. */
export function IconRefreshOutlineRegular(_props: { size?: number }): null {
  return null
}

/** Stub hook: outside-pointer dismissal is the primitive's own contract. */
export function useDismissOnOutsidePointer(): void {}
