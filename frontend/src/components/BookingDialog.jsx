import { useEffect, useRef, useState } from 'react'
import { bookTickets, formatPrice, totalPrice } from '../lib/events'

export function BookingDialog({ event, started, blocked, request, refresh, close }) {
  const dialog = useRef(null)
  const submission = useRef(null)
  const [quantity, setQuantity] = useState('1')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const [booking, setBooking] = useState(null)
  const confirmation = useRef(null)
  const tickets = Number(quantity)
  const valid = Number.isInteger(tickets) && tickets > 0 && tickets <= event.seats_available

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => { submission.current?.abort(); element.close() }
  }, [])
  useEffect(() => {
    if (booking) confirmation.current?.focus()
  }, [booking])

  async function confirm(e) {
    e.preventDefault()
    if (submission.current || blocked || started || Date.parse(event.event_datetime) <= Date.now() || uncertain) return
    if (!valid) {
      setError(`Choose a whole number between 1 and ${event.seats_available}.`)
      return
    }
    const controller = new AbortController()
    submission.current = controller
    setPending(true)
    setError('')
    try {
      const result = await bookTickets(request, event.id, tickets, controller.signal)
      if (controller.signal.aborted) return
      if (result.booking) setBooking(result.booking)
      else setError(result.error)
      if (result.booking || result.refresh) refresh()
    } catch {
      if (controller.signal.aborted) return
      setError('We could not confirm the booking. Check your booking status before trying again.')
      setUncertain(true)
      refresh()
    } finally {
      submission.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return <dialog ref={dialog} className="booking-dialog" aria-labelledby="booking-title"
    onCancel={e => { e.preventDefault(); if (!pending) close() }}>
    <h2 id="booking-title" tabIndex="-1" ref={confirmation}>{booking ? 'Booking confirmed' : 'Book tickets'}</h2>
    <p>{event.name}</p>
    {booking ? <>
      <p role="status">{booking.tickets} {booking.tickets === 1 ? 'ticket' : 'tickets'} booked. Total {formatPrice(booking.total_price)}.</p>
      <button className="button" onClick={close}>Done</button>
    </> : <form onSubmit={confirm} noValidate aria-busy={pending}>
      <p>{event.seats_available} {event.seats_available === 1 ? 'seat' : 'seats'} available</p>
      <label htmlFor="ticket-quantity">Ticket quantity</label>
      <input id="ticket-quantity" type="number" inputMode="numeric" min="1" max={event.seats_available} step="1"
        aria-invalid={error && !valid ? true : undefined}
        value={quantity} readOnly={pending} onChange={e => { setQuantity(e.target.value); setError('') }} />
      <p className="booking-total"><span>Estimated total</span><strong>{valid ? formatPrice(totalPrice(event.ticket_price, tickets)) : '—'}</strong></p>
      {error && <p className="form-error" role="alert">{error}</p>}
      {started && <p>This event has already started.</p>}
      <div className="event-actions">
        <button type="button" className="event-secondary" disabled={pending} onClick={close}>Cancel</button>
        <button className="button" disabled={pending || blocked || uncertain || started || event.seats_available === 0}>
          {pending ? 'Booking…' : 'Confirm booking'}
        </button>
      </div>
    </form>}
  </dialog>
}
