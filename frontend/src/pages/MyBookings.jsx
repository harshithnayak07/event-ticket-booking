import { useEffect, useRef, useState } from 'react'
import { CalendarDays, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import { CancelBookingDialog } from '../components/CancelBookingDialog'
import { CustomerNav } from '../components/CustomerNav'
import { useAuth } from '../lib/AuthSession'
import { listBookings } from '../lib/bookings'
import { formatPrice } from '../lib/events'
import { useEventClock } from '../lib/useEventClock'
import './MyBookings.css'

const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const canCancel = (booking, now) => booking.status === 'confirmed' && Date.parse(booking.event.event_datetime) > now

function BookingTicket({ booking, now, open, ready }) {
  const { event } = booking
  const cancelled = booking.status === 'cancelled'
  return <li className="event-card booking-ticket">
    <div className="event-card-main">
      <div className="booking-ticket-top">
        <span className="event-category">{event.category}</span>
        <span className={cancelled ? 'booking-status' : 'booking-status booking-status-confirmed'}>
          {cancelled ? 'Cancelled' : 'Confirmed'}
        </span>
      </div>
      <h2>{event.name}</h2>
      <p className="event-meta"><MapPin aria-hidden="true"/>{event.venue}</p>
      <p className="event-meta"><CalendarDays aria-hidden="true"/>
        <time dateTime={event.event_datetime}>{dateTime.format(new Date(event.event_datetime))}</time>
      </p>
    </div>
    <div className="event-card-footer">
      <dl>
        <div><dt>Booking ID</dt><dd>#{booking.id}</dd></div>
        <div><dt>Tickets</dt><dd>{booking.tickets}</dd></div>
        <div><dt>Total price</dt><dd>{formatPrice(booking.total_price)}</dd></div>
        <div><dt>Booked on</dt><dd><time dateTime={booking.booked_at}>{date.format(new Date(booking.booked_at))}</time></dd></div>
      </dl>
      {canCancel(booking, now) && <button className="event-secondary booking-cancel" disabled={!ready}
        onClick={e => open(booking, e.currentTarget)}>Cancel booking</button>}
    </div>
  </li>
}

export function MyBookingsPage() {
  const { authorizedFetch } = useAuth()
  const [result, setResult] = useState({ bookings: [], status: 'loading' })
  const [revision, setRevision] = useState(0)
  const [selected, setSelected] = useState(null)
  const trigger = useRef(null)
  const heading = useRef(null)
  const now = useEventClock(result.bookings.map(booking => booking.event.event_datetime))

  useEffect(() => {
    const controller = new AbortController()
    listBookings(authorizedFetch, controller.signal).then(bookings => {
      if (!controller.signal.aborted) setResult({ bookings, status: 'ready' })
    }).catch(() => {
      if (!controller.signal.aborted) setResult(current => ({ ...current, status: 'error' }))
    })
    return () => controller.abort()
  }, [authorizedFetch, revision])

  function refresh(updated) {
    setResult(current => ({
      status: 'loading',
      bookings: updated
        ? current.bookings.map(booking => booking.id === updated.id ? { ...booking, ...updated } : booking)
        : current.bookings,
    }))
    setRevision(value => value + 1)
  }

  function open(booking, button) {
    if (!canCancel(booking, Date.now())) return
    trigger.current = button
    setSelected(booking)
  }

  function close() {
    setSelected(null)
    requestAnimationFrame(() => {
      const button = trigger.current
      if (button?.isConnected && !button.disabled) button.focus()
      else heading.current?.focus()
    })
  }

  const current = selected && result.bookings.find(booking => booking.id === selected.id)
  return <div className="events-page">
    <CustomerNav skipLabel="Skip to bookings"/>
    <main id="customer-main" className="events-main" tabIndex="-1">
      <header className="bookings-heading">
        <h1 tabIndex="-1" ref={heading}>My Bookings</h1>
        <Link className="event-secondary" to="/events">Back to Events</Link>
      </header>
      {result.status === 'loading' && <p role="status">Loading bookings…</p>}
      {result.status === 'error' && <div className="event-state">
        <p role="alert">We couldn’t load your bookings.</p>
        <button className="event-secondary" onClick={() => refresh()}>Try again</button>
      </div>}
      {result.status === 'ready' && !result.bookings.length && <p className="event-state" role="status">You haven’t booked any tickets yet.</p>}
      {result.bookings.length > 0 && <ul className="event-grid booking-grid" role="list">
        {result.bookings.map(booking => <BookingTicket key={booking.id} booking={booking} now={now}
          open={open} ready={result.status === 'ready'}/>)}
      </ul>}
    </main>
    {selected && <CancelBookingDialog booking={current ?? selected} request={authorizedFetch} refresh={refresh} close={close}
      eligible={Boolean(current && result.status === 'ready' && canCancel(current, now))}/>}
  </div>
}
