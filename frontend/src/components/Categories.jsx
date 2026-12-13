import { useRef } from 'react'

const categories = [
  ['music', 'Live music'], ['sports', 'Sports'], ['culture', 'Arts & culture'],
  ['food', 'Food & drink'], ['auditorium-small', 'Film'],
]

export function Categories() {
  const drag = useRef(null)
  function startDrag(event) {
    if (event.pointerType !== 'mouse' || event.button !== 0) return
    const rail = event.currentTarget
    drag.current = { x: event.clientX, offset: rail.scrollLeft }
    rail.setPointerCapture(event.pointerId)
  }
  function move(event) {
    if (drag.current) event.currentTarget.scrollLeft = drag.current.offset + drag.current.x - event.clientX
  }
  function navigate(event) {
    const rail = event.currentTarget
    const step = rail.querySelector('li').offsetWidth + parseFloat(getComputedStyle(rail.firstChild).gap)
    const positions = { ArrowRight: rail.scrollLeft + step, ArrowLeft: rail.scrollLeft - step, Home: 0, End: rail.scrollWidth }
    if (!(event.key in positions)) return
    event.preventDefault()
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches
    rail.scrollTo({ left: positions[event.key], behavior: smooth ? 'smooth' : 'auto' })
  }
  return <section id="categories" className="section categories" aria-labelledby="categories-title">
    <h2 id="categories-title">Find your event</h2>
    <div className="rail" role="region" aria-label="Event categories" tabIndex="0" onKeyDown={navigate}
      onPointerDown={startDrag} onPointerMove={move} onLostPointerCapture={() => { drag.current = null }}>
      <ul>{categories.map(([image, title]) => <li key={image}>
        <img src={`/photos/${image}.webp`} width="640" height="520" decoding="async" loading="lazy" draggable="false" alt=""/>
        <h3>{title}</h3>
      </li>)}</ul>
    </div>
  </section>
}
