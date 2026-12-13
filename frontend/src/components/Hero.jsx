import { useEffect, useState } from 'react'
import { ExploreLink } from './ui/Button'

const headlines = [
  ['Event tickets', 'made simple'],
  ['Discover', 'live events'],
  ['Book your', 'next event'],
]

export function Hero() {
  const [active, setActive] = useState(0)
  const [paused, setPaused] = useState(false)
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)')
    const update = () => setReduced(media.matches)
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [])
  useEffect(() => {
    if (paused || reduced) return
    const timer = setInterval(() => setActive(value => (value + 1) % headlines.length), 4000)
    return () => clearInterval(timer)
  }, [paused, reduced])

  return <section className="hero" aria-label="Event ticket booking" onFocusCapture={() => setPaused(true)} onBlurCapture={() => setPaused(false)}>
    <picture>
      <source media="(max-width: 700px)" srcSet="/photos/hero-lecture-small.webp" />
      <img className="hero-image" src="/photos/hero-lecture.webp" alt="" fetchPriority="high" />
    </picture>
    <div className="hero-copy">
      <h1 aria-label={headlines[active].join(' ')}>{headlines.map(([first, second], index) =>
        <span className="headline" key={first} aria-hidden={index !== active}>{first}<br/><em>{second}</em></span>
      )}</h1>

      <ExploreLink />
    </div>
  </section>
}
