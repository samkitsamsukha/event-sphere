export function toLocalDateTimeInput(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

export function toApiDateTime(value) {
  return new Date(value).toISOString()
}

export function getEventTimeError(startTime, endTime) {
  const start = Date.parse(startTime)
  const end = Date.parse(endTime)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return 'Enter valid start and end times.'
  if (end <= start) return 'The end time must be after the start time.'
  return ''
}
