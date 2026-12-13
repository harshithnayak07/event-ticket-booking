const number = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const formatPrice = price => number.format(price)

// Multiply in minor units to keep the estimate exact for large quantities.
export function totalPrice(price, quantity) {
  const [whole, fraction = ''] = String(price).split('.')
  const minor = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'))
  const total = minor * BigInt(quantity)
  return `${total / 100n}.${String(total % 100n).padStart(2, '0')}`
}

export async function listEvents(request, filters, signal) {
  const query = new URLSearchParams(filters).toString()
  const response = await request(query ? `/api/events/search?${query}&upcoming_only=true` : '/api/events', { signal })
  if (!response.ok) throw new Error('Unable to load events.')
  return response.json()
}

const conflicts = {
  'Event has already started': 'This event has already started.',
  'Not enough seats available': 'There are not enough seats for that quantity.',
  'Booking total exceeds the storage limit': 'The total is too high. Choose fewer tickets.',
}

export async function bookTickets(request, id, tickets, signal) {
  const response = await request(`/api/events/${id}/book`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tickets }), signal,
  })
  if (response.status === 201) return { booking: await response.json() }
  if (response.status === 409) {
    const problem = await response.json()
    return { error: conflicts[problem.detail] ?? 'Availability changed. Check the latest seats.', refresh: true }
  }
  if (response.status === 404) return { error: 'This event is no longer available.', refresh: true }
  if (response.status === 422) return { error: 'Enter a valid ticket quantity.' }
  throw new Error('Booking could not be confirmed.')
}
