import { Link } from 'react-router'
import { WelcomeHeading } from '@/pages/home/components/WelcomeHeading'
import { Button } from '@/ui/button'

export function HomePage() {
  return (
    <div className="flex flex-col items-start gap-4">
      <div className="flex flex-col gap-2">
        <WelcomeHeading />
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
