import { useCurrentUser } from '@/routes/auth'

export function HomePage() {
  const user = useCurrentUser()

  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-2xl font-semibold">Welcome, {user.name}</h1>
      <p className="text-muted-foreground">Tickets will appear here.</p>
    </div>
  )
}
