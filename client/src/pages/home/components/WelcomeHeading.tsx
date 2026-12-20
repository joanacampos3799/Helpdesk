import { useCurrentUser } from '@/hooks/useCurrentUser'

/** "Welcome, <name>" for the signed-in user. */
export function WelcomeHeading() {
  const user = useCurrentUser()
  return <h1 className="text-2xl font-semibold">Welcome, {user.name}</h1>
}
