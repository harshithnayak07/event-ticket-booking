import { useEffect, useState } from 'react'

export function useEventClock(startTimes) {
  const [now, setNow] = useState(Date.now)
  const nextStart = startTimes.reduce((nearest, value) => {
    const start = Date.parse(value)
    return start > now ? Math.min(nearest, start) : nearest
  }, Infinity)

  useEffect(() => {
    if (!Number.isFinite(nextStart)) return
    const delay = Math.min(Math.max(0, nextStart - Date.now()), 2_147_483_647)
    const timer = setTimeout(() => setNow(Date.now()), delay)
    return () => clearTimeout(timer)
  }, [nextStart, now])

  return now
}
