import { redirect } from 'react-router'
import type { RouteObject } from 'react-router'
import { Role } from '@helpdesk/shared'
import { AppLayout } from '@/ui/AppLayout'
import { PageLoading } from '@/ui/PageLoading'
import { ProtectedRoute } from '@/ui/ProtectedRoute'
import { RouteError } from '@/ui/RouteError'
import { DashboardPage } from '@/pages/dashboard/DashboardPage'
import { HomePage } from '@/pages/home/HomePage'
import { LoginPage } from '@/pages/login/LoginPage'
import { TicketPage } from '@/pages/ticket/TicketPage'
import { TicketsPage } from '@/pages/tickets/TicketsPage'
import { UsersPage } from '@/pages/users/UsersPage'
import type { RouteHandle } from '@/helpers/route-handle'
import { APP_ROUTE_ID, logoutAction, sessionLoader } from '@/helpers/session'
import { dashboardLoader } from '@/pages/dashboard/dashboard'
import { loginAction, loginLoader } from '@/pages/login/login'
import { ticketAction, ticketLoader } from '@/pages/ticket/ticket'
import { ticketsLoader } from '@/pages/tickets/tickets'
import { createUserAction, userAction, usersLoader } from '@/pages/users/users'

export const routes: RouteObject[] = [
  {
    // Pathless root: shown while the first loaders run, and for any error below.
    HydrateFallback: PageLoading,
    ErrorBoundary: RouteError,
    children: [
      {
        path: '/login',
        Component: LoginPage,
        loader: loginLoader,
        action: loginAction,
      },
      // Sign out is a POST from the nav bar; a GET here just goes home.
      { path: '/logout', action: logoutAction, loader: () => redirect('/') },
      {
        // Everything below needs a session: the loader redirects to /login first.
        id: APP_ROUTE_ID,
        loader: sessionLoader,
        Component: ProtectedRoute,
        children: [
          {
            Component: AppLayout,
            children: [
              { index: true, Component: HomePage },
              // Ticket figures: every signed-in user.
              {
                path: '/dashboard',
                Component: DashboardPage,
                loader: dashboardLoader,
              },
              // Tickets: every signed-in user (the API checks who may
              // assign whom).
              {
                path: '/tickets',
                Component: TicketsPage,
                loader: ticketsLoader,
              },
              {
                path: '/tickets/:ticketId',
                Component: TicketPage,
                loader: ticketLoader,
                action: ticketAction,
                handle: { fullWidth: true } satisfies RouteHandle,
              },
              {
                // Admin-only pages. This only hides them in the UI; the API
                // must check the role too.
                element: <ProtectedRoute roles={[Role.Admin]} />,
                children: [
                  {
                    path: '/users',
                    Component: UsersPage,
                    loader: usersLoader,
                    action: createUserAction,
                  },
                  // Action only: the edit (PATCH) and delete (DELETE)
                  // dialogs submit here. A GET (e.g. a typed URL) just goes
                  // back to the list.
                  {
                    path: '/users/:userId',
                    action: userAction,
                    loader: () => redirect('/users'),
                  },
                ],
              },
            ],
          },
        ],
      },
      { path: '*', loader: () => redirect('/') },
    ],
  },
]
