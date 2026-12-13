import { useEffect, useRef, useState } from 'react'
import { CalendarDays, MapPin } from 'lucide-react'
import { BookingDialog } from '../components/BookingDialog'
import { useAuth } from '../lib/AuthSession'
import { formatPrice, listEvents } from '../lib/events'
import { CustomerNav } from '../components/CustomerNav'
import { useEventClock } from '../lib/useEventClock'

import { EventSearch } from '../components/EventSearch'

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

function EventCard({ event, started, open }) {
  const date = new Date(event.event_datetime)
  const unavailable = started || event.seats_available === 0
  return <li className="event-card">
    <div className="event-card-main">
      <p className="event-category">{event.category}</p>
      <h2>{event.name}</h2>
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
  const { authorizedFetch } = useAuth()
  const [filters, setFilters] = useState({})
  const [result, setResult] = useState({ events: [], status: 'loading' })
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState(null)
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

  const now = useEventClock(result.events.map(event => event.event_datetime))

  function open(event, button) {
    if (Date.parse(event.event_datetime) <= Date.now()) return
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
    <CustomerNav skipLabel="Skip to events"/>
    <main id="customer-main" tabIndex="-1" className="events-main">
      <EventSearch apply={setFilters}/>
      <section aria-labelledby="events-title">
        <h1 className="event-results-title" id="events-title" ref={resultsTitle}
          tabIndex="-1">{searching ? 'Search results' : 'Upcoming events'}</h1>
        {result.status === 'loading' && <p role="status">Loading events…</p>}
        {result.status === 'error' && <div className="event-state">
          <p role="alert">We couldn’t load events.</p>
          <button className="event-secondary" onClick={refresh}>Try again</button>
        </div>}
        {result.status === 'ready' && !result.events.length && <p className="event-state" role="status">
          {searching ? 'No upcoming events match your search.' : 'No upcoming events are available.'}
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
