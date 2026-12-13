import { Link } from 'react-router-dom'
import './Register.css'

export function LoginPlaceholder() {
  return <div className="register-page">
    <main className="register-main">
      <section className="ticket ticket-placeholder" aria-labelledby="login-title">
        <h1 id="login-title">Sign in is coming soon.</h1>
        <div className="placeholder-actions">
          <Link className="submit" to="/register">Create an account</Link>
          <Link className="text-link" to="/">Back to home</Link>
        </div>
      </section>
    </main>
  </div>
}
