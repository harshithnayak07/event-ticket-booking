import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Check, Eye, EyeOff, Ticket } from 'lucide-react'
import { registerCustomer } from '../lib/api'
import './Register.css'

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
  const [visible, setVisible] = useState({ password: false, confirm: false })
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

  return <div className="register-page">
    <header className="register-nav">
      <Link className="brand" to="/" aria-label="Stubs home"><Ticket aria-hidden="true"/>Stubs<span>.</span></Link>
      <Link className="register-signin" to="/login">Sign in</Link>
    </header>

    <main className="register-main">
      <section className="ticket" aria-labelledby="register-title">
        <span className="ticket-band" aria-hidden="true"/>
        <div className="ticket-intro">
          <h1 id="register-title">Your all-access pass.</h1>
          <p className="ticket-sub">One account. Countless experiences.</p>
        </div>

        <div className="ticket-perforation" aria-hidden="true">
          <span className="perf-line"/>
          <span className="notch notch-left"/>
          <span className="notch notch-right"/>
        </div>

        <div className="ticket-body">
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
                  <div className="field-control">
                    <input {...fieldProps('password')} type={visible.password ? 'text' : 'password'} autoComplete="new-password" />
                    <button type="button" className="reveal" aria-pressed={visible.password}
                      aria-label={visible.password ? 'Hide password' : 'Show password'}
                      onClick={() => setVisible(current => ({ ...current, password: !current.password }))}>
                      {visible.password ? <EyeOff aria-hidden="true"/> : <Eye aria-hidden="true"/>}
                    </button>
                  </div>
                  {errors.password && <p className="field-error" id="password-error">{errors.password}</p>}
                </div>

                <div className={`field${errors.confirm ? ' field-invalid' : ''}`}>
                  <label htmlFor="confirm">Confirm password</label>
                  <div className="field-control">
                    <input {...fieldProps('confirm')} type={visible.confirm ? 'text' : 'password'} autoComplete="new-password" />
                    <button type="button" className="reveal" aria-pressed={visible.confirm}
                      aria-label={visible.confirm ? 'Hide confirm password' : 'Show confirm password'}
                      onClick={() => setVisible(current => ({ ...current, confirm: !current.confirm }))}>
                      {visible.confirm ? <EyeOff aria-hidden="true"/> : <Eye aria-hidden="true"/>}
                    </button>
                  </div>
                  {errors.confirm && <p className="field-error" id="confirm-error">{errors.confirm}</p>}
                </div>

                <button className="submit" type="submit" disabled={status === 'submitting'}>
                  {status === 'submitting' && <span className="spinner" aria-hidden="true"/>}
                  Create account
                </button>
              </form>}
        </div>
      </section>
    </main>
  </div>
}
