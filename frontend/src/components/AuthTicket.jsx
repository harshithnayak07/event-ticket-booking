import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, EyeOff, Ticket } from 'lucide-react'
import '../pages/Register.css'

export function AuthTicket({ title, subtitle, linkTo, linkLabel, children }) {
  return <div className="register-page">
    <header className="register-nav">
      <Link className="brand" to="/" aria-label="Stubs home"><Ticket aria-hidden="true"/>Stubs<span>.</span></Link>
      {linkTo && <Link className="register-signin" to={linkTo}>{linkLabel}</Link>}
    </header>
    <main className="register-main">
      <section className="ticket" aria-labelledby="auth-title">
        <div className="ticket-intro">
          <h1 id="auth-title">{title}</h1>
          {subtitle && <p className="ticket-sub">{subtitle}</p>}
        </div>
        <div className="ticket-perforation" aria-hidden="true">
          <span className="perf-line"/>
          <span className="notch notch-left"/>
          <span className="notch notch-right"/>
        </div>
        <div className="ticket-body">{children}</div>
      </section>
    </main>
  </div>
}

export function PasswordInput({ label, ...props }) {
  const [visible, setVisible] = useState(false)
  return <div className="field-control">
    <input {...props} type={visible ? 'text' : 'password'} />
    <button type="button" className="reveal" aria-pressed={visible}
      aria-label={`${visible ? 'Hide' : 'Show'} ${label}`} onClick={() => setVisible(!visible)}>
      {visible ? <EyeOff aria-hidden="true"/> : <Eye aria-hidden="true"/>}
    </button>
  </div>
}
