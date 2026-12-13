import { useEffect, useRef, useState } from 'react'
import { changeAdminEvent } from '../lib/adminEvents'

const fields = [
  ['event_code', 'Event code', 'text'], ['name', 'Event name', 'text'], ['venue', 'Venue', 'text'],
  ['category', 'Category', 'text'], ['event_datetime', 'Event date and time', 'datetime-local'],
  ['ticket_price', 'Ticket price', 'number'], ['seats_available', 'Available seats', 'number'],
]
const titles = { create: 'Create event', edit: 'Edit event', delete: 'Delete event?', seats: 'Add seats' }

function localInput(value) {
  if (!value) return ''
  const time = new Date(value)
  const local = new Date(time.getTime() - time.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 23)
}

export function AdminEventDialog({ action, event, request, close, updated }) {
  const dialog = useRef(null)
  const active = useRef(null)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const removing = action === 'delete'
  const addingSeats = action === 'seats'

  useEffect(() => {
    const element = dialog.current
    element.showModal()
    return () => {
      active.current?.abort()
      element.close()
    }
  }, [])

  async function submit(e) {
    e.preventDefault()
    if (active.current) return
    setError('')
    const values = Object.fromEntries([...new FormData(e.currentTarget)].map(([key, value]) => [key, value.trim()]))
    let payload
    if (addingSeats) payload = { seats: Number(values.seats) }
    else if (!removing) {
      if (Object.values(values).some(value => !value)) {
        setError('Complete all event fields.')
        return
      }
      const unchangedTime = event && new Date(values.event_datetime).getTime() === new Date(localInput(event.event_datetime)).getTime()
      payload = {
        ...values,
        event_datetime: unchangedTime ? event.event_datetime : new Date(values.event_datetime).toISOString(),
        seats_available: Number(values.seats_available),
      }
    }

    const controller = new AbortController()
    active.current = controller
    setPending(true)
    try {
      await changeAdminEvent(request, action, event?.id, payload, controller.signal)
      if (!controller.signal.aborted) updated(action)
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof TypeError ? 'Connection lost. Check the current event data before retrying.' : failure.message)
      }
    } finally {
      active.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  return <dialog className="booking-dialog admin-dialog" ref={dialog} aria-labelledby="admin-dialog-title"
    onCancel={e => { e.preventDefault(); if (!pending) close() }}>
    <h2 id="admin-dialog-title">{titles[action]}</h2>
    <form onSubmit={submit} aria-busy={pending}>
      {removing ? <p>Permanently delete {event.name}?</p> : addingSeats ? <>
        <p>{event.name} currently has {event.seats_available} available seats.</p>
        <label>Seats to add<input name="seats" type="number" min="1" max="2147483647" step="1" required readOnly={pending}/></label>
      </> : <>
        <div className="admin-form-fields">
          {fields.map(([name, label, type]) => <label key={name}>
            {label}
            <input name={name} type={type} required readOnly={pending}
              defaultValue={name === 'event_datetime' ? localInput(event?.[name]) : event?.[name] ?? ''}
              {...(name === 'event_datetime' ? { step: '0.001' } : {})}
              {...(name === 'ticket_price' ? { min: '0', max: '9999999999.99', step: '0.01' } : {})}
              {...(name === 'seats_available' ? { min: '0', max: '2147483647', step: '1' } : {})}/>
          </label>)}
        </div>
        <p className="event-muted">Use your local time zone. Only upcoming events appear in customer listings.</p>
      </>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="event-actions">
        <button type="button" className="event-secondary" onClick={close} disabled={pending} autoFocus={removing}>Cancel</button>
        <button className="button" disabled={pending}>{pending ? 'Saving…' : removing ? 'Delete event' : action === 'edit' ? 'Save changes' : titles[action]}</button>
      </div>
    </form>
  </dialog>
}
