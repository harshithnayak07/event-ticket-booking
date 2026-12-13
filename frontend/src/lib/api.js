export const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '')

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
    response = await fetch(`${apiBaseUrl}/api/auth/register`, {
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

async function authRequest(path, options, unauthorized) {
  let response
  try {
    response = await fetch(`${apiBaseUrl}/api/auth/${path}`, options)
  } catch (error) {
    if (options.signal?.aborted) throw error
    throw new RegistrationError('network')
  }
  if (response.status === 401) throw new RegistrationError(unauthorized, 401)
  if (response.status === 422) throw new RegistrationError('invalid', 422)
  if (!response.ok) throw new RegistrationError('server', response.status)
  return response.json()
}

export async function authenticate({ email, password }, signal) {
  const { access_token, token_type } = await authRequest('login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
    signal,
  }, 'credentials')
  if (token_type !== 'bearer' || typeof access_token !== 'string') throw new RegistrationError('server')
  return access_token
}

export async function getIdentity(token, signal) {
  const identity = await authRequest('me', {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
    signal,
  }, 'expired')
  if (!['customer', 'admin'].includes(identity.role)) throw new RegistrationError('server')
  return identity
}
