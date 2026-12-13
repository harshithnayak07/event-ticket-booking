import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check } from 'lucide-react'
import { registerCustomer } from '../lib/api'
import { AuthTicket, PasswordInput } from '../components/AuthTicket'

const emptyForm = { name: '', email: '', password: '', confirm: '' }
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function validate({ name, email, password, confirm }) {
  const errors = {}
  if (!name.trim()) errors.name = 'Enter your full name.'
  else if (name.trim().length > 120) errors.name = 'Keep your name under 120 characters.'
  if (!email.trim()) errors.email = 'Enter your email address.'
  else if (!emailPattern.test(email.trim())) errors.email = 'Enter a valid email address.'
  if (!password) errors.password = 'Enter a password.'
  else if (password.length < 8) errors.password = 'Use at least 8 characters.'
  else if (password.length > 128) errors.password = 'Keep your password under 128 characters.'
  if (!confirm) errors.confirm = 'Re-enter your password.'
  else if (confirm !== password) errors.confirm = 'Passwords do not match.'
  return errors
}

const serverMessages = {
  invalid: "Some details weren't accepted. Check them and try again.",
  network: "Couldn't reach Stubs. Check your connection and try again.",
  server: 'Something went wrong on our side. Try again in a moment.',
}

export function RegisterPage() {
  const [values, setValues] = useState(emptyForm)
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [status, setStatus] = useState('idle')
  const formRef = useRef(null)
  const redirect = useRef(null)
  const navigate = useNavigate()

  useEffect(() => () => clearTimeout(redirect.current), [])

  function change(event) {
    const { name, value } = event.target
    setValues(current => ({ ...current, [name]: value }))
    setErrors(current => {
      if (!current[name]) return current
      const next = { ...current }
      delete next[name]
      return next
    })
  }

  function focusField(field) {
    formRef.current?.querySelector(`[name="${field}"]`)?.focus()
  }

  async function submit(event) {
    event.preventDefault()
    if (status === 'submitting') return
    const found = validate(values)
    setErrors(found)
    setFormError('')
    if (Object.keys(found).length) {
      focusField(Object.keys(found)[0])
      return
    }
    setStatus('submitting')
    try {
      await registerCustomer({
        name: values.name.trim(),
        email: values.email.trim(),
        password: values.password,
      })
      setStatus('success')
      redirect.current = setTimeout(() => navigate('/login', { replace: true }), 1200)
    } catch (error) {
      setStatus('idle')
      if (error.kind === 'duplicate') {
        setErrors({ email: 'This email is already registered.' })
        focusField('email')
      } else {
        setFormError(serverMessages[error.kind] ?? serverMessages.server)
      }
    }
  }

  const fieldProps = name => ({
    id: name,
    name,
    value: values[name],
    onChange: change,
    'aria-invalid': errors[name] ? 'true' : undefined,
    'aria-describedby': errors[name] ? `${name}-error` : undefined,
  })

  return <AuthTicket title="Your all-access pass." subtitle="One account. Countless experiences." linkTo="/login" linkLabel="Sign in">
    {status === 'success'
      ? <div className="ticket-success" role="status">
          <span className="success-mark"><Check aria-hidden="true"/></span>
          <h2>You're in.</h2>
          <p>Taking you to sign in…</p>
        </div>
      : <form ref={formRef} className="ticket-form" noValidate aria-busy={status === 'submitting'} onSubmit={submit}>
          {formError && <p className="form-error" role="alert">{formError}</p>}

          <div className={`field${errors.name ? ' field-invalid' : ''}`}>
            <label htmlFor="name">Full name</label>
            <input {...fieldProps('name')} type="text" autoComplete="name" />
            {errors.name && <p className="field-error" id="name-error">{errors.name}</p>}
          </div>

          <div className={`field${errors.email ? ' field-invalid' : ''}`}>
            <label htmlFor="email">Email address</label>
            <input {...fieldProps('email')} type="email" autoComplete="email" inputMode="email" spellCheck="false" />
            {errors.email && <p className="field-error" id="email-error">{errors.email}</p>}
          </div>

          <div className={`field${errors.password ? ' field-invalid' : ''}`}>
            <label htmlFor="password">Password</label>
            <PasswordInput {...fieldProps('password')} label="password" autoComplete="new-password" />
            {errors.password && <p className="field-error" id="password-error">{errors.password}</p>}
          </div>

          <div className={`field${errors.confirm ? ' field-invalid' : ''}`}>
            <label htmlFor="confirm">Confirm password</label>
            <PasswordInput {...fieldProps('confirm')} label="confirm password" autoComplete="new-password" />
            {errors.confirm && <p className="field-error" id="confirm-error">{errors.confirm}</p>}
          </div>

          <button className="submit" type="submit" disabled={status === 'submitting'}>
            {status === 'submitting' && <span className="spinner" aria-hidden="true"/>}
            Create account
          </button>
        </form>}
  </AuthTicket>
}
