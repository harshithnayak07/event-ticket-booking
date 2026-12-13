const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

export class RegistrationError extends Error {
  constructor(kind, status = 0) {
    super(kind)
    this.name = 'RegistrationError'
    this.kind = kind
    this.status = status
  }
}

export async function registerCustomer({ name, email, password }) {
  let response
  try {
    response = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ name, email, password }),
    })
  } catch {
    throw new RegistrationError('network')
  }
  if (response.status === 201) {
    try {
      return await response.json()
    } catch {
      throw new RegistrationError('server', response.status)
    }
  }
  if (response.status === 409) throw new RegistrationError('duplicate', 409)
  if (response.status === 422) throw new RegistrationError('invalid', 422)
  throw new RegistrationError('server', response.status)
}
