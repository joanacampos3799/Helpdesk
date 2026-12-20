import { QueryClient } from '@tanstack/react-query'

/**
 * The app's one TanStack Query cache. Route loaders fill it before a page
 * renders (`queryClient.query(...)`); components read the same query with
 * `useSuspenseQuery`, which refetches in the background once data is stale.
 * Cleared on sign in and sign out so one user never sees another's data.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // A 401 or 403 won't change by retrying; loaders handle those.
      retry: false,
    },
  },
})
