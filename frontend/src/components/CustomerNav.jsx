import { Ticket } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../lib/AuthSession'
import '../pages/Events.css'

export function CustomerNav({ skipLabel }) {
  const { user, logout } = useAuth()

  return <>
    <a className="skip" href="#customer-main">{skipLabel}</a>
    <header className="events-nav">
      <Link className="brand" to="/" aria-label="Stubs home"><Ticket aria-hidden="true"/>Stubs<span>.</span></Link>
      <nav aria-label="Customer navigation">
        <NavLink to="/events">Events</NavLink>
        <NavLink to="/my-bookings">My Bookings</NavLink>
      </nav>
      <div className="events-account">
        <details><summary aria-label={`User profile for ${user.name}`}>{user.name}</summary><div className="event-profile">
          <p>Signed in as {user.name}.</p><p>{user.email}</p>
        </div></details>
        <button className="event-secondary" onClick={logout}>Sign out</button>
      </div>
    </header>
  </>
}
