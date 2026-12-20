import { useRouteLoaderData } from 'react-router'
import { APP_ROUTE_ID } from '@/helpers/session'
import type { Session, sessionLoader } from '@/helpers/session'

/** The logged-in user, for components rendered under the protected layout route. */
export function useCurrentUser(): Session['user'] {
  const session = useRouteLoaderData<typeof sessionLoader>(APP_ROUTE_ID)
  if (!session)
    throw new Error(
      'useCurrentUser must be used under the protected layout route',
    )
  return session.user
}
