import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { useCurrentUser } from '@/routes/auth'

export function HomePage() {
  const user = useCurrentUser()

  return (
    <div className="flex flex-col items-start gap-4">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">Welcome, {user.name}</h1>
        <p className="text-muted-foreground">
          Find, assign and resolve student support tickets.
        </p>
      </div>
      <div className="flex gap-2">
        <Button asChild>
          <Link to="/tickets?assignee=me&status=open">My open tickets</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/tickets">All tickets</Link>
        </Button>
      </div>
    </div>
  )
}
