import { Router } from 'express'
import type { RequestHandler } from 'express'
import { dashboardQuerySchema } from '@helpdesk/shared'
import type { DashboardResponse } from '@helpdesk/shared'
import { getDashboardStats } from './dashboard.ts'
import type { Db } from './prisma.ts'
import { validate } from './validation.ts'

/**
 * Dashboard figures, mounted at /api/dashboard by `createApp()`. Every
 * signed-in user may read them: they are counts and averages, no ticket
 * contents.
 */
export function createDashboardRouter(db: Db, requireAuth: RequestHandler) {
  const router = Router()
  router.use(requireAuth)

  // GET /api/dashboard?timeZone=Europe/Lisbon
  router.get('/', async (req, res) => {
    const query = validate(dashboardQuerySchema, req.query, res)
    if (!query) return
    const body: DashboardResponse = await getDashboardStats(db, query)
    res.json(body)
  })

  return router
}
