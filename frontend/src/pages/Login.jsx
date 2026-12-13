import { useEffect, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { AuthTicket, PasswordInput } from '../components/AuthTicket'
import { rolePath, useAuth } from '../lib/AuthSession'

const messages = {
  credentials: 'Invalid email or password.',
  invalid: 'Check your email and password and try again.',
  network: "Couldn't reach Stubs. Check your connection and try again.",
  expired: 'Your session expired. Sign in again.',
  server: 'Sign-in is temporarily unavailable. Try again in a moment.',
}

export function LoginPage() {
  const { user, notice, signIn, restoring, restoreError, retry, logout } = useAuth()
  const [errors, setErrors] = useState({})
  const [failure, setFailure] = useState('')
  const [pending, setPending] = useState(false)
  const request = useRef(null)
  useEffect(() => () => request.current?.abort(), [])

  async function submit(event) {
    event.preventDefault()
    if (request.current) return
    const form = event.currentTarget
    const email = form.elements.email.value.trim()
    const password = form.elements.password.value
    const next = {}
    if (!email || form.elements.email.validity.typeMismatch) next.email = 'Enter a valid email address.'
    if (!password) next.password = 'Enter your password.'
    else if ([...password].length > 1024) next.password = 'Use no more than 1024 characters.'
    setErrors(next)
    setFailure('')
    if (Object.keys(next).length) {
      form.elements[Object.keys(next)[0]].focus()
      return
    }
    const controller = new AbortController()
    request.current = controller
    setPending(true)
    try {
      await signIn({ email, password }, controller.signal)
    } catch (error) {
      if (!controller.signal.aborted) setFailure(messages[error.kind] ?? messages.server)
    } finally {
      request.current = null
      if (!controller.signal.aborted) setPending(false)
    }
  }

  function field(name) {
    return {
      id: name, name,
      'aria-invalid': errors[name] ? true : undefined,
      'aria-describedby': errors[name] ? `${name}-error` : undefined,
      onChange: () => setErrors(current => ({ ...current, [name]: undefined })),
    }
  }

  if (user) return <Navigate replace to={rolePath(user)} />
  return <AuthTicket title="Welcome back." subtitle="Your next experience awaits." linkTo="/register" linkLabel="Register">
    {restoring ? <p role="status">Checking your session…</p> : restoreError ? <>
      <p role="alert">Couldn't verify your session. Try again or sign in again.</p>
      <button className="submit" onClick={retry}>Try again</button>
      <button className="register-signin" onClick={logout}>Sign in again</button>
    </> : <form className="ticket-form" onSubmit={submit} noValidate aria-busy={pending}>
      {(failure || notice) && <p className="form-error" role="alert">{failure || notice}</p>}
      <div className={errors.email ? 'field field-invalid' : 'field'}>
        <label htmlFor="email">Email address</label>
        <input {...field('email')} type="email" autoComplete="username" required readOnly={pending} />
        {errors.email && <p className="field-error" id="email-error">{errors.email}</p>}
      </div>
      <div className={errors.password ? 'field field-invalid' : 'field'}>
        <label htmlFor="password">Password</label>
        <PasswordInput {...field('password')} label="password" autoComplete="current-password" required readOnly={pending} />
        {errors.password && <p className="field-error" id="password-error">{errors.password}</p>}
      </div>
      <button className="submit" type="submit" disabled={pending}>{pending ? 'Signing in…' : 'Sign in'}</button>
    </form>}
  </AuthTicket>
}

export function SignedInRoute({ role, children }) {
  const { user, logout, restoring, restoreError } = useAuth()
  if (restoring) return <AuthTicket title="Checking your session"><p role="status">Please wait…</p></AuthTicket>
  if (restoreError || !user) return <Navigate replace to="/login" />
  if (user.role !== role) return <Navigate replace to={rolePath(user)} />
  if (children) return children
  return <AuthTicket title={role === 'admin' ? 'Admin' : 'Events'}>
    <p>Signed in as {user.name}.</p>
    <button className="submit" onClick={logout}>Sign out</button>
    <Link className="register-signin" to="/">Back to home</Link>
  </AuthTicket>
}
