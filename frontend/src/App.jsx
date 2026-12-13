import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Ticket, Search, CalendarDays, Tickets } from 'lucide-react'
import { Hero } from './components/Hero'
import { Categories } from './components/Categories'
import { ExploreLink } from './components/ui/Button'

const links = [['#categories','Categories'], ['#how','Lineup']]
function Brand() {
  return <a className="brand" href="#top" aria-label="Stubs home"><Ticket aria-hidden="true"/>Stubs<span>.</span></a>
}
function Header() {
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const update = () => {
      const hero = document.querySelector('.hero')
      setScrolled(!hero || hero.getBoundingClientRect().bottom < 96)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  return <header className={`navbar${scrolled ? ' is-scrolled' : ''}`}>
    <Brand/>
    <nav aria-label="Main navigation">
      {links.map(([url,label]) => <a key={url} href={url}>{label}</a>)}
      <Link className="nav-register" to="/register">Register</Link>
    </nav>
  </header>
}
function useSmoothWheel() {
  useEffect(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || matchMedia('(hover: none)').matches) return
    let target = window.scrollY
    let frame = 0
    const max = () => document.documentElement.scrollHeight - window.innerHeight
    const settle = () => {
      const delta = target - window.scrollY
      if (Math.abs(delta) < .5) {
        window.scrollTo({ top: target, behavior: 'instant' })
        frame = 0
        return
      }
      window.scrollTo({ top: window.scrollY + delta * .12, behavior: 'instant' })
      frame = requestAnimationFrame(settle)
    }
    const onWheel = (event) => {
      if (event.ctrlKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || event.target.closest?.('.rail')) return
      event.preventDefault()
      target = Math.max(0, Math.min(max(), target + event.deltaY))
      if (!frame) frame = requestAnimationFrame(settle)
    }
    const onScroll = () => { if (!frame) target = window.scrollY }
    window.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('wheel', onWheel)
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [])
}
const steps = [
  [Search, 'Follow your curiosity', 'Begin with a category — live music, sport, theatre or the talk everyone will be quoting on Monday.'],
  [CalendarDays, 'Know before you go', 'Date, venue, seat count and price settle in one glance, so saying yes feels like an easy call.'],
  [Tickets, 'Claim your place', 'Pick a quantity and confirm. Your tickets are reserved the moment the booking lands.'],
]
export function LandingPage() {
  useSmoothWheel()
  useEffect(() => {
    const id = window.location.hash.slice(1)
    if (id) requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView())
  }, [])
  return <div id="top">
    <a className="skip" href="#main">Skip to content</a>
    <Header/>
    <main id="main" tabIndex="-1">
      <Hero/><Categories/>
      <section className="section steps" id="how" aria-labelledby="steps-title">
        <h2 id="steps-title">Create your lineup</h2>
        <ol className="columns" aria-label="Booking steps">{steps.map(([Icon,title,body]) =>
          <li key={title}><Icon aria-hidden="true"/><h3>{title}</h3><p>{body}</p></li>
        )}</ol>
        <ExploreLink/>
      </section>
    </main>
    <footer><Brand/><nav aria-label="Footer navigation">{links.map(([url,label]) => <a key={url} href={url}>{label}</a>)}</nav><small>© Stubs</small></footer>
  </div>
}
