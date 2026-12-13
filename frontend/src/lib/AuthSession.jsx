import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { apiBaseUrl, authenticate, getIdentity } from './api'

const Session = createContext(null)
const KEY = 'stubs.accessToken'

function expiresAt(token) {
  try {
    const payload = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')
    const { exp } = JSON.parse(atob(payload))
    return Number.isFinite(exp) ? exp * 1000 : 0
  } catch {
    return 0
  }
}

export const rolePath = user => user.role === 'admin' ? '/admin' : '/events'
export const useAuth = () => useContext(Session)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => sessionStorage.getItem(KEY))
  const [user, setUser] = useState(null)
  const [notice, setNotice] = useState('')
  const [restoreError, setRestoreError] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

  const logout = useCallback(() => {
    sessionStorage.removeItem(KEY)
    setToken(null)
    setUser(null)
    setNotice('')
    setRestoreError(false)
  }, [])

  const expire = useCallback(() => {
    logout()
    setNotice('Your session expired. Sign in again.')
  }, [logout])

  useEffect(() => {
    if (!token) return
    const controller = new AbortController()
    let timer
    function checkExpiry() {
      const remaining = expiresAt(token) - Date.now()
      if (remaining <= 0) expire()
      else timer = setTimeout(checkExpiry, Math.min(remaining, 2_147_483_647))
    }
    checkExpiry()
    if (!user && expiresAt(token) > Date.now()) {
      getIdentity(token, controller.signal).then(identity => {
        if (!controller.signal.aborted) setUser(identity)
      }).catch(error => {
        if (controller.signal.aborted) return
        if (error.kind === 'expired') expire()
        else setRestoreError(true)
      })
    }
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [token, user, retryCount, expire])

  const authorizedFetch = useCallback(async (path, options) => {
    const response = await fetch(`${apiBaseUrl}${path}`, {
      ...options,
      headers: { ...options?.headers, Authorization: `Bearer ${token}` },
      cache: 'no-store',
    })
    if (response.status === 401 && !options?.signal?.aborted) expire()
    return response
  }, [token, expire])

  async function signIn(credentials, signal) {
    const accessToken = await authenticate(credentials, signal)
    const identity = await getIdentity(accessToken, signal)
    signal.throwIfAborted()
    if (expiresAt(accessToken) <= Date.now()) throw Object.assign(new Error('expired'), { kind: 'expired' })
    sessionStorage.setItem(KEY, accessToken)
    setToken(accessToken)
    setUser(identity)
    setNotice('')
  }

  function retry() {
    setRestoreError(false)
    setRetryCount(count => count + 1)
  }

  return <Session.Provider value={{ user, notice, signIn, logout, retry, authorizedFetch, restoreError, restoring: Boolean(token && !user && !restoreError) }}>
    {children}
  </Session.Provider>
}
