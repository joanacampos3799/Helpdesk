/** What a route may put in its `handle` for `AppLayout` to read. */
export interface RouteHandle {
  /**
   * Use the whole window width instead of the centred `max-w-7xl` column, so
   * the page lines up with the nav bar's edges (the ticket page's side column).
   */
  fullWidth?: boolean
}

/** Whether a route handle (any value, as `useMatches` returns it) asks for full width. */
export function isFullWidth(handle: unknown): boolean {
  return (
    typeof handle === 'object' &&
    handle !== null &&
    (handle as RouteHandle).fullWidth === true
  )
}
