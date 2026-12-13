import { useEffect, useRef, useState } from 'react'
import { cancelBooking } from '../lib/bookings'

export function CancelBookingDialog({ booking, eligible, request, refresh, close }) {
  const dialog = useRef(null)
  const heading = useRef(null)
  const submission = useRef(null)
  const [status, setStatus] = useState('idle')
  const [error, setError] = useState('')
  const pending = status === 'pending'
  const complete = status === 'complete'

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => {
      submission.current?.abort()
      element.close()
    }
  }, [])

  useEffect(() => {
    if (complete) heading.current?.focus()
  }, [complete])

  async function confirm(event) {
    event.preventDefault()
    if (submission.current || !eligible || Date.parse(booking.event.event_datetime) <= Date.now()) return

    const controller = new AbortController()
    submission.current = controller
    setStatus('pending')
    setError('')
    try {
      const result = await cancelBooking(request, booking.id, controller.signal)
      if (controller.signal.aborted) return
      if (result.booking) {
        setStatus('complete')
        refresh(result.booking)
        return
      }
      setError(result.error)
    } catch {
      if (controller.signal.aborted) return
      setError('We couldn’t confirm the cancellation. Check the latest booking status.')
    } finally {
      submission.current = null
    }
    setStatus('idle')
    refresh()
  }

  return <dialog className="booking-dialog" ref={dialog} aria-labelledby="cancel-title"
    onCancel={event => { event.preventDefault(); if (!pending) close() }}>
    <h2 id="cancel-title" tabIndex="-1" ref={heading}>{complete ? 'Booking cancelled' : 'Cancel booking?'}</h2>
    {complete ? <>
      <p role="status">Booking #{booking.id} was cancelled.</p>
      <button className="button" onClick={close}>Done</button>
    </> : <form onSubmit={confirm} aria-busy={pending}>
      <p>Cancel booking #{booking.id} for {booking.event.name}? This releases all {booking.tickets === 1 ? '1 ticket' : `${booking.tickets} tickets`}.</p>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="event-actions">
        <button className="event-secondary" type="button" onClick={close} disabled={pending} autoFocus>Keep booking</button>
        <button className="button" disabled={pending || !eligible}>{pending ? 'Cancelling…' : 'Confirm cancellation'}</button>
      </div>
    </form>}
  </dialog>
}
