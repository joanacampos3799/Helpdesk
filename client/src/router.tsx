import { createBrowserRouter } from 'react-router'
import { routes } from '@/routes'

/** The app's router. The route table is in routes.tsx (tests use it too). */
export const router = createBrowserRouter(routes)
