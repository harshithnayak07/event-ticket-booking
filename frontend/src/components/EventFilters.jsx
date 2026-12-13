import { useState } from 'react'

const fields = [
  ['name', 'Event name', 'search'], ['venue', 'Venue', 'text'], ['category', 'Category', 'text'],
  ['start_date', 'From date', 'date'], ['end_date', 'To date', 'date'],
  ['min_price', 'Minimum price', 'number'], ['max_price', 'Maximum price', 'number'],
]
export function EventFilters({ apply }) {
  const [error, setError] = useState('')
  function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries([...new FormData(event.currentTarget)]
      .map(([key, value]) => [key, value.trim()]).filter(([, value]) => value))
    const { start_date, end_date, min_price, max_price } = values
    if (start_date && end_date && start_date > end_date) {
      setError('The start date must be on or before the end date.')
    } else if (min_price && max_price && Number(min_price) > Number(max_price)) {
      setError('The minimum price must be at or below the maximum price.')
    } else {
      setError('')
      apply(values)
    }
  }
  return <form className="event-filters" aria-label="Search and filter events" onSubmit={submit}
    onReset={() => { setError(''); apply({}) }}>
    <div className="event-filter-fields">
      {fields.map(([name, label, type]) => <label key={name}>
        <span>{label}</span>
        <input name={name} type={type} {...(type === 'number' ? { min: '0', max: '9999999999.99', step: '0.01' } : {})} />
      </label>)}
    </div>
    <p className="event-muted">Date filters use UTC. Event times are shown in your local time zone.</p>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="event-actions">
      <button className="button">Search events</button>
      <button className="event-secondary" type="reset">Clear filters</button>
    </div>
  </form>
}
