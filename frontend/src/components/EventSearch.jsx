import { useEffect, useRef } from 'react'

export function EventSearch({ apply, live = false }) {
  const debounce = useRef(null)
  useEffect(() => () => clearTimeout(debounce.current), [])

  function search(value) {
    const q = value.trim()
    apply(q ? { q } : {})
  }

  function submit(event) {
    event.preventDefault()
    clearTimeout(debounce.current)
    search(event.currentTarget.elements.q.value)
  }

  function change(event) {
    if (!live) return
    clearTimeout(debounce.current)
    const { value } = event.target
    debounce.current = setTimeout(() => search(value), 300)
  }

  return <form className="event-search" role="search" aria-label="Event search" onSubmit={submit}>
    <input type="search" name="q" aria-label="Event name or venue" placeholder="Search by name or place" onChange={change}/>
    <button className="button">Search events</button>
  </form>
}
