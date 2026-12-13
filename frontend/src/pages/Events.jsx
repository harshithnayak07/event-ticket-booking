import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CalendarDays, MapPin, Ticket } from 'lucide-react'
import { BookingDialog } from '../components/BookingDialog'
import { useAuth } from '../lib/AuthSession'
import { formatPrice, listEvents } from '../lib/events'
import './Events.css'

const fields = [
  ['name', 'Event name', 'search'], ['venue', 'Venue', 'text'], ['category', 'Category', 'text'],
  ['start_date', 'From date', 'date'], ['end_date', 'To date', 'date'],
  ['min_price', 'Minimum price', 'number'], ['max_price', 'Maximum price', 'number'],
]
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

function Filters({ apply }) {
  const [error, setError] = useState('')
  function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries([...new FormData(event.currentTarget)]
      .map(([key, value]) => [key, value.trim()]).filter(([, value]) => value))
    const { start_date, end_date, min_price, max_price } = values
    if (start_date && end_date && start_date > end_date) {
      setError('The start date must be on or before the end date.')
    } else if (min_price && max_price && Number(min_price) > Number(max_price)) {
      setError('The minimum price must be at or below the maximum price.')
    } else {
      setError('')
      apply(values)
    }
  }
  return <form className="event-filters" aria-label="Search and filter events" onSubmit={submit}
    onReset={() => { setError(''); apply({}) }}>
    <div className="event-filter-fields">
      {fields.map(([name, label, type]) => <label key={name}>
        <span>{label}</span>
        <input name={name} type={type} {...(type === 'number' ? { min: '0', max: '9999999999.99', step: '0.01' } : {})} />
      </label>)}
    </div>
    <p className="event-muted">Date filters use UTC. Event times are shown in your local time zone.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="event-actions">
      <button className="button">Search events</button>
      <button className="event-secondary" type="reset">Clear filters</button>
    </div>
  </form>
}

function EventCard({ event, started, open }) {
  const date = new Date(event.event_datetime)
  const unavailable = started || event.seats_available === 0
  return <li className="event-card">
    <div className="event-card-main">
      <p className="event-category">{event.category}</p>
      <h3>{event.name}</h3>
      <p className="event-meta"><MapPin aria-hidden="true"/>{event.venue}</p>
      <p className="event-meta"><CalendarDays aria-hidden="true"/>
        <time dateTime={event.event_datetime}>{dateFormat.format(date)} · {timeFormat.format(date)}</time>
      </p>
    </div>
    <div className="event-card-footer">
      <dl><div><dt>Per ticket</dt><dd>{formatPrice(event.ticket_price)}</dd></div>
        <div><dt>Availability</dt><dd>{event.seats_available} {event.seats_available === 1 ? 'seat' : 'seats'} left</dd></div></dl>
      <button className="button" disabled={unavailable} onClick={e => open(event, e.currentTarget)}>
        {started ? 'Event started' : event.seats_available === 0 ? 'Sold out' : 'Book tickets'}
      </button>
    </div>
  </li>
}

export function EventsPage() {
  const { user, logout, authorizedFetch } = useAuth()
  const [filters, setFilters] = useState({})
  const [result, setResult] = useState({ events: [], status: 'loading' })
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState(null)
  const [now, setNow] = useState(Date.now)
  const trigger = useRef(null)
  const resultsTitle = useRef(null)
  const refresh = () => setRevision(value => value + 1)

  useEffect(() => {
    const controller = new AbortController()
    setResult(current => ({ ...current, status: 'loading' }))
    listEvents(authorizedFetch, filters, controller.signal).then(events => {
      if (!controller.signal.aborted) setResult({ events, status: 'ready' })
    }).catch(() => {
      if (!controller.signal.aborted) setResult(current => ({ ...current, status: 'error' }))
    })
    return () => controller.abort()
  }, [authorizedFetch, filters, revision])

  const starts = result.events.map(event => Date.parse(event.event_datetime)).filter(start => start > now)
  const nextStart = starts.reduce((nearest, start) => Math.min(nearest, start), Infinity)
  useEffect(() => {
    if (!Number.isFinite(nextStart)) return
    const timer = setTimeout(() => setNow(Date.now()), Math.min(Math.max(0, nextStart - Date.now()), 2_147_483_647))
    return () => clearTimeout(timer)
  }, [nextStart, now])

  function open(event, button) {
    if (Date.parse(event.event_datetime) <= Date.now()) {
      setNow(Date.now())
      return
    }
    trigger.current = button
    setSelected(event)
  }
  function close() {
    setSelected(null)
    requestAnimationFrame(() => {
      const button = trigger.current
      if (button?.isConnected && !button.disabled) button.focus()
      else resultsTitle.current?.focus()
    })
  }
  const searching = Object.keys(filters).length > 0
  const current = selected && (result.events.find(event => event.id === selected.id) ?? selected)
  const missing = selected && result.status === 'ready' && !result.events.some(event => event.id === selected.id)

  return <div className="events-page">
    <a className="skip" href="#events-main">Skip to events</a>
    <header className="events-nav">
      <Link className="brand" to="/" aria-label="Stubs home"><Ticket aria-hidden="true"/>Stubs<span>.</span></Link>
      <nav aria-label="Customer navigation">
        <Link to="/events" aria-current="page">Events</Link>
        <span aria-disabled="true" title="My Bookings is not available yet">My Bookings</span>
      </nav>
      <div className="events-account">
        <details><summary aria-label={`User profile for ${user.name}`}>{user.name}</summary><div className="event-profile">
          <p>Signed in as {user.name}.</p><p>{user.email}</p>
        </div></details>
        <button className="event-secondary" onClick={logout}>Sign out</button>
      </div>
    </header>
    <main id="events-main" tabIndex="-1" className="events-main">
      <h1>Find your event</h1>
      <Filters apply={setFilters}/>
      <section aria-labelledby="events-title">
        <h2 id="events-title" ref={resultsTitle} tabIndex="-1">{searching ? 'Search results' : 'Upcoming events'}</h2>
        {result.status === 'loading' && <p role="status">Loading events…</p>}
        {result.status === 'error' && <div className="event-state">
          <p role="alert">We couldn’t load events.</p>
          <button className="event-secondary" onClick={refresh}>Try again</button>
        </div>}
        {result.status === 'ready' && !result.events.length && <p className="event-state" role="status">
          {searching ? 'No events match your filters.' : 'No upcoming events are available.'}
        </p>}
        {result.status === 'ready' && result.events.length > 0 && <ul className="event-grid" role="list">
          {result.events.map(event => <EventCard key={event.id} event={event} open={open}
            started={Date.parse(event.event_datetime) <= now} />)}
        </ul>}
      </section>
    </main>
    {current && <BookingDialog key={current.id} event={current} request={authorizedFetch} refresh={refresh} close={close}
      started={Date.parse(current.event_datetime) <= now} blocked={missing || result.status !== 'ready'} />}
  </div>
}
