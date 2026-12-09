import { describe, expect, it } from 'vitest'
import { buildIcs, eventFormFromApi, eventFormToApi, getErrorMessage, getEventTimeError, getSpotsLeft, parseTags, toApiDateTime, toLocalDateTimeInput } from './eventUtils'

describe('event date-time conversion', () => {
  it('converts an event form value to an ISO timestamp', () => {
    expect(toApiDateTime('2026-03-04T15:30')).toBe(new Date('2026-03-04T15:30').toISOString())
  })

  it('formats an API timestamp for a local date-time input', () => {
    const timestamp = '2026-03-04T15:30:00.000Z'
    const date = new Date(timestamp)
    const expected = new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

    expect(toLocalDateTimeInput(timestamp)).toBe(expected)
  })

  it('returns an empty value for missing or invalid timestamps', () => {
    expect(toLocalDateTimeInput('')).toBe('')
    expect(toLocalDateTimeInput('not-a-date')).toBe('')
  })

  it('rejects equal, reversed, and invalid event time ranges', () => {
    expect(getEventTimeError('2026-03-04T15:30', '2026-03-04T15:30')).toBe('The end time must be after the start time.')
    expect(getEventTimeError('2026-03-04T15:30', '2026-03-04T15:00')).toBe('The end time must be after the start time.')
    expect(getEventTimeError('', '2026-03-04T15:30')).toBe('Enter valid start and end times.')
    expect(getEventTimeError('2026-03-04T15:00', '2026-03-04T15:30')).toBe('')
  })
})

describe('API error messages', () => {
  it('reads the backend error envelope', () => {
    const error = { response: { data: { error: { code: 409, message: 'Email already registered' } } } }
    expect(getErrorMessage(error, 'fallback')).toBe('Email already registered')
  })

  it('formats validation details with field names', () => {
    const error = { response: { data: { error: { code: 422, message: 'Request validation failed', details: [{ loc: ['body', 'password'], msg: 'String should have at least 8 characters' }] } } } }
    expect(getErrorMessage(error)).toBe('Password: String should have at least 8 characters')
  })

  it('explains network failures and falls back otherwise', () => {
    expect(getErrorMessage({ request: {} })).toMatch(/Cannot reach/)
    expect(getErrorMessage({ response: { data: {} } }, 'fallback')).toBe('fallback')
  })
})

describe('event helpers', () => {
  it('normalises comma-separated tags', () => {
    expect(parseTags(' AI, workshop,ai , ,Beginners ')).toEqual(['ai', 'workshop', 'beginners'])
  })

  it('computes spots left only when capacity is known', () => {
    expect(getSpotsLeft(10, 3)).toBe(7)
    expect(getSpotsLeft(2, 5)).toBe(0)
    expect(getSpotsLeft(null, 3)).toBeNull()
  })

  it('round-trips an event through the form', () => {
    const event = { title: 'T', description: 'D', category: null, location: null, capacity: null, tags: ['a', 'b'], start_time: '2026-03-04T15:30:00.000Z', end_time: '2026-03-04T17:30:00.000Z' }
    const payload = eventFormToApi(eventFormFromApi(event))
    expect(payload).toMatchObject({ title: 'T', category: null, location: null, capacity: null, tags: ['a', 'b'], start_time: event.start_time, end_time: event.end_time })
  })

  it('builds a valid calendar file', () => {
    const ics = buildIcs({ id: 7, title: 'Jazz, live', description: 'Line one', location: 'Hall; A', start_time: '2026-03-04T15:30:00Z', end_time: '2026-03-04T17:00:00Z' })
    expect(ics).toContain('DTSTART:20260304T153000Z')
    expect(ics).toContain('SUMMARY:Jazz\\, live')
    expect(ics).toContain('LOCATION:Hall\\; A')
  })
})
