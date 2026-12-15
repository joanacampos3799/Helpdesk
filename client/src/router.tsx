import { createBrowserRouter, redirect } from 'react-router'
import { Role } from '@helpdesk/shared'
import { AppLayout } from '@/components/AppLayout'
import { PageLoading } from '@/components/PageLoading'
import { ProtectedRoute } from '@/components/ProtectedRoute'
import { RouteError } from '@/components/RouteError'
import { HomePage } from '@/pages/HomePage'
import { LoginPage } from '@/pages/LoginPage'
import { UsersPage } from '@/pages/UsersPage'
import {
  APP_ROUTE_ID,
  loginAction,
  loginLoader,
  logoutAction,
  sessionLoader,
} from '@/routes/auth'
import { createUserAction, userAction, usersLoader } from '@/routes/users'

export const router = createBrowserRouter([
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
])
