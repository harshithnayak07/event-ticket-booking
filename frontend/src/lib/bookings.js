export async function listBookings(request, signal) {
  const response = await request('/api/bookings/me', { signal })
  if (!response.ok) throw new Error('Unable to load bookings.')
  return response.json()
}

export async function cancelBooking(request, id, signal) {
  const response = await request(`/api/bookings/${id}/cancel`, { method: 'POST', signal })
  if (response.ok) return { booking: await response.json() }
  if (response.status === 409) {
    return { error: 'This booking can no longer be cancelled. Check its latest status.' }
  }
  if (response.status === 403 || response.status === 404) {
    return { error: 'This booking is no longer available.' }
  }
  throw new Error('Unable to confirm cancellation.')
}
