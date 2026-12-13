const methods = { create: 'POST', edit: 'PUT', delete: 'DELETE', seats: 'POST' }

export async function loadAdminEvents(request, filters, signal) {
  const query = new URLSearchParams(filters).toString()
  const response = await request(`/api/events/search${query ? `?${query}` : ''}`, { signal })
  if (!response.ok) throw new Error('We couldn’t load events.')
  return response.json()
}

export async function changeAdminEvent(request, action, id, payload, signal) {
  const path = action === 'create' ? '/api/events' : `/api/events/${id}${action === 'seats' ? '/add-seats' : ''}`
  const response = await request(path, {
    method: methods[action], signal,
    ...(payload && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) }),
  })
  if (response.ok) return
  if (response.status === 409) {
    const message = {
      create: 'That event code is already in use.',
      edit: 'That event code is already in use.',
      delete: 'This event has bookings and cannot be deleted.',
      seats: 'The seat total exceeds the supported limit.',
    }[action]
    throw new Error(message)
  }
  if (response.status === 422) throw new Error('Check the event fields and try again.')
  if (response.status === 404) throw new Error('This event is no longer available.')
  if (response.status === 403) throw new Error('Admin access is required.')
  throw new Error('The server could not confirm the change. Check the event before retrying.')
}
