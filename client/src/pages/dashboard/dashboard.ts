import type { LoaderFunctionArgs } from 'react-router'
import { throwRouteError } from '@/helpers/api'
import { queryClient } from '@/helpers/query-client'
import { dashboardQuery } from '@/pages/dashboard/queries/dashboard'

/** Loader of /dashboard: fills the cache with the figures. */
export async function dashboardLoader({ request }: LoaderFunctionArgs) {
  try {
    await queryClient.query({ ...dashboardQuery, staleTime: 'static' })
  } catch (error) {
    throwRouteError(error, request)
  }
  return null
}
