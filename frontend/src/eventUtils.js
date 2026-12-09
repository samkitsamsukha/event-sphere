export const CATEGORIES = ['Technology', 'Music', 'Design', 'Education', 'Community', 'Business', 'Sports', 'Arts']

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

export const formatDate = (value) =>
  new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))

export function formatTimeRange(start, end) {
  const startDate = new Date(start)
  const endDate = new Date(end)
  const sameDay = startDate.toDateString() === endDate.toDateString()
  const time = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' })
  if (sameDay) return `${time.format(startDate)} – ${time.format(endDate)}`
  return `${formatDate(start)} – ${formatDate(end)}`
}

export function getDateBadge(value) {
  const date = new Date(value)
  return {
    month: new Intl.DateTimeFormat('en', { month: 'short' }).format(date).toUpperCase(),
    day: String(date.getDate()),
    weekday: new Intl.DateTimeFormat('en', { weekday: 'long' }).format(date),
  }
}

export const isPastEvent = (event, now = Date.now()) => Date.parse(event.end_time) < now

export function parseTags(value) {
  const seen = new Set()
  return String(value || '')
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag && !seen.has(tag) && seen.add(tag))
    .slice(0, 20)
}

export function getSpotsLeft(capacity, registeredCount) {
  if (capacity == null || registeredCount == null) return null
  return Math.max(0, capacity - registeredCount)
}

export const getInitials = (name = '') =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || '?'

function describeValidationIssue(issue) {
  const field = Array.isArray(issue?.loc) ? issue.loc.filter((part) => part !== 'body').at(-1) : null
  const message = issue?.msg?.replace(/^Value error, /, '') || 'is invalid'
  if (!field || typeof field !== 'string') return message
  const label = field.replace(/_/g, ' ')
  return `${label.charAt(0).toUpperCase()}${label.slice(1)}: ${message}`
}

/**
 * Turn an axios error into a message a person can act on.
 * The API returns errors as {"error": {"code", "message", "details"?}}.
 */
export function getErrorMessage(error, fallback = 'Something went wrong.') {
  const data = error?.response?.data
  const apiError = data?.error
  if (apiError) {
    if (Array.isArray(apiError.details) && apiError.details.length) {
      return apiError.details.map(describeValidationIssue).join('. ')
    }
    if (typeof apiError.message === 'string' && apiError.message) return apiError.message
  }
  if (typeof data?.detail === 'string') return data.detail
  if (Array.isArray(data?.detail)) return data.detail.map(describeValidationIssue).join('. ') || fallback
  if (error?.request && !error?.response) return 'Cannot reach the EventSphere server. Check your connection and try again.'
  if (error instanceof Error && !error.response && error.message) return error.message
  return fallback
}

const toIcsDate = (value) => new Date(value).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const escapeIcs = (value = '') => String(value).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')

export function buildIcs(event, url = '') {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//EventSphere//EN',
    'BEGIN:VEVENT',
    `UID:eventsphere-${event.id}@eventsphere`,
    `DTSTAMP:${toIcsDate(new Date())}`,
    `DTSTART:${toIcsDate(event.start_time)}`,
    `DTEND:${toIcsDate(event.end_time)}`,
    `SUMMARY:${escapeIcs(event.title)}`,
    `DESCRIPTION:${escapeIcs(event.description)}${url ? `\\n\\n${escapeIcs(url)}` : ''}`,
    `LOCATION:${escapeIcs(event.location || 'Online')}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n')
}

export const emptyEventForm = (overrides = {}) => ({
  title: '', description: '', category: '', location: '', start_time: '', end_time: '', capacity: '', tags: '', ...overrides,
})

export const eventFormFromApi = (event) => ({
  title: event.title,
  description: event.description,
  category: event.category || '',
  location: event.location || '',
  capacity: event.capacity ?? '',
  tags: (event.tags || []).join(', '),
  start_time: toLocalDateTimeInput(event.start_time),
  end_time: toLocalDateTimeInput(event.end_time),
})

export const eventFormToApi = (form) => ({
  title: form.title.trim(),
  description: form.description.trim(),
  category: form.category || null,
  location: form.location.trim() || null,
  tags: parseTags(form.tags),
  start_time: toApiDateTime(form.start_time),
  end_time: toApiDateTime(form.end_time),
  capacity: form.capacity ? Number(form.capacity) : null,
})
