import { describe, expect, it } from 'vitest'
import { getEventTimeError, toApiDateTime, toLocalDateTimeInput } from './eventUtils'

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
