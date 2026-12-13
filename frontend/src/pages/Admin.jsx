import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Ticket } from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import { AdminEventDialog } from '../components/AdminEventDialog'
import { EventSearch } from '../components/EventSearch'
import { useAuth } from '../lib/AuthSession'
import { loadAdminEvents } from '../lib/adminEvents'
import { formatPrice } from '../lib/events'
import './Events.css'
import './Admin.css'

const time = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const announcements = { create: 'Event created.', edit: 'Event updated.', delete: 'Event deleted.', seats: 'Seats added.' }

export function AdminPage() {
  const { user, logout, authorizedFetch } = useAuth()
  const [filters, setFilters] = useState({})
  const [result, setResult] = useState({ events: [], status: 'loading' })
  const [revision, setRevision] = useState(0)
  const [dialog, setDialog] = useState(null)
  const [notice, setNotice] = useState('')
  const trigger = useRef(null)
  const createButton = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    setResult(current => ({ ...current, status: 'loading' }))
    loadAdminEvents(authorizedFetch, filters, controller.signal).then(events => {
      if (!controller.signal.aborted) setResult({ events, status: 'ready' })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ events: [], status: 'error' })
    })
    return () => controller.abort()
  }, [authorizedFetch, filters, revision])

  function open(action, event, button) {
    trigger.current = button
    setNotice('')
    setDialog({ action, event })
  }

  function close() {
    setDialog(null)
    requestAnimationFrame(() => {
      const target = trigger.current?.isConnected ? trigger.current : createButton.current
      target?.focus()
    })
  }

  function updated(action) {
    setNotice(announcements[action])
    setRevision(value => value + 1)
    trigger.current = createButton.current
    close()
  }

  return <div className="admin-shell">
    <a className="skip" href="#admin-main">Skip to event management</a>
    <aside className="admin-sidebar">
      <Link className="brand" to="/" aria-label="Stubs home"><Ticket aria-hidden="true"/>Stubs<span>.</span></Link>
      <nav aria-label="Admin navigation">
        <NavLink to="/admin"><CalendarDays aria-hidden="true"/>Events</NavLink>
      </nav>
      <div className="admin-account">
        <p>Signed in as {user.name}.</p>
        <button className="event-secondary" onClick={logout}>Sign out</button>
      </div>
    </aside>
    <main id="admin-main" className="admin-main" tabIndex="-1">
      <header className="admin-heading">
        <h1>Manage events</h1>
        <button className="button" ref={createButton} onClick={e => open('create', null, e.currentTarget)}>Create event</button>
      </header>
      <EventSearch apply={setFilters} live/>
      {notice && <p className="admin-feedback" role="status">{notice}</p>}
      {result.status === 'loading' && <p className="admin-feedback" role="status">Loading events…</p>}
      {result.status === 'error' && <div className="event-state admin-feedback">
        <p role="alert">We couldn’t load events.</p>
        <button className="event-secondary" onClick={() => setRevision(value => value + 1)}>Try again</button>
      </div>}
      {result.status === 'ready' && !result.events.length && <p className="event-state admin-feedback" role="status">
        {Object.keys(filters).length ? 'No events match your search.' : 'No events have been created.'}
      </p>}
      {result.status === 'ready' && result.events.length > 0 && <div className="admin-table-wrap" role="region" aria-label="Event management table" tabIndex="0">
        <table aria-label="Events" className="admin-table">
          <thead><tr>{['Event', 'Venue', 'Date and time', 'Ticket price', 'Seats', 'Actions'].map(label =>
            <th key={label} scope="col">{label}</th>
          )}</tr></thead>
          <tbody>{result.events.map(event => <tr key={event.id}>
            <th scope="row"><strong>{event.name}</strong><span>{event.event_code} · {event.category}</span></th>
            <td>{event.venue}</td>
            <td><time dateTime={event.event_datetime}>{time.format(new Date(event.event_datetime))}</time></td>
            <td>{formatPrice(event.ticket_price)}</td><td>{event.seats_available}</td>
            <td><div className="admin-row-actions">
              <button className="event-secondary" onClick={e => open('edit', event, e.currentTarget)}>Edit</button>
              <button className="event-secondary" onClick={e => open('seats', event, e.currentTarget)}>Add seats</button>
              <button className="event-secondary admin-delete" onClick={e => open('delete', event, e.currentTarget)}>Delete</button>
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </main>
    {dialog && <AdminEventDialog {...dialog} request={authorizedFetch} close={close} updated={updated}/>}
  </div>
}
