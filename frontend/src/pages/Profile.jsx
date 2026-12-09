import { useEffect, useState } from 'react'
import { api } from '../api'
import { ErrorState, LoadingSpinner, Page } from '../components'
import { CATEGORIES, getErrorMessage, getInitials } from '../eventUtils'
import { useAuth, usePageTitle, useToast } from '../hooks'

const PRESETS = [
  { name: 'Technology', category: 'Technology' }, { name: 'Music', category: 'Music' },
  { name: 'Design', category: 'Design' }, { name: 'Education', category: 'Education' },
  { name: 'Community', category: 'Community' }, { name: 'Startups', category: 'Technology' },
  { name: 'Business', category: 'Business' }, { name: 'Sports', category: 'Sports' },
  { name: 'Arts', category: 'Arts' }, { name: 'AI', category: 'Technology' },
]
const ROLE_LABELS = { CUSTOMER: 'Explorer', PUBLISHER: 'Publisher', ADMIN: 'Administrator' }

export default function Profile() {
  usePageTitle('Profile')
  const { user, updateUser } = useAuth()
  const { notify } = useToast()
  const [interests, setInterests] = useState(null)
  const [name, setName] = useState(user.name)
  const [custom, setCustom] = useState({ name: '', category: 'Technology' })
  const [saving, setSaving] = useState(false)
  const [pending, setPending] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api.get('/users/me/interests')
      .then(({ data }) => { if (active) setInterests(data) })
      .catch((requestError) => { if (active) { setInterests([]); setError(getErrorMessage(requestError, 'Unable to load your interests.')) } })
    return () => { active = false }
  }, [])

  const syncInterests = (next) => { setInterests(next); updateUser((current) => (current ? { ...current, interests: next } : current)) }

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    try {
      const { data } = await api.put('/users/me', { name: name.trim() })
      updateUser(data)
      setName(data.name)
      notify('Profile updated.')
    } catch (requestError) {
      notify(getErrorMessage(requestError, 'Unable to save profile.'), 'error')
    } finally { setSaving(false) }
  }

  const toggleInterest = async (interest) => {
    const existing = interests.find((item) => item.name.toLowerCase() === interest.name.toLowerCase())
    setPending(interest.name)
    setError('')
    try {
      if (existing) {
        await api.delete(`/users/me/interests/${existing.id}`)
        syncInterests(interests.filter((item) => item.id !== existing.id))
      } else {
        const { data } = await api.post('/users/me/interests', interest)
        syncInterests([...interests, data])
      }
      return true
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to update interests.'))
      return false
    } finally { setPending('') }
  }

  const addCustom = async (e) => {
    e.preventDefault()
    const value = custom.name.trim()
    if (!value) return
    if (interests.some((item) => item.name.toLowerCase() === value.toLowerCase())) { setError(`“${value}” is already one of your interests.`); return }
    if (await toggleInterest({ name: value, category: custom.category })) setCustom((current) => ({ ...current, name: '' }))
  }

  const customInterests = (interests || []).filter((item) => !PRESETS.some((preset) => preset.name.toLowerCase() === item.name.toLowerCase()))

  return <Page>
    <div className="profile-header">
      <span className="avatar large" aria-hidden="true">{getInitials(user.name)}</span>
      <div><span className="eyebrow">{ROLE_LABELS[user.role] || user.role}</span><h1>{user.name}</h1><p className="muted">{user.email} · Member since {new Date(user.created_at).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p></div>
    </div>
    <div className="profile-layout">
      <form className="panel" onSubmit={save}>
        <span className="eyebrow">ABOUT YOU</span><h2>Profile</h2>
        <label>Display name<input required minLength="2" maxLength="100" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Email<input disabled value={user.email} /><small className="hint">Email changes are not available yet.</small></label>
        <button className="button full" disabled={saving || name.trim() === user.name || name.trim().length < 2}>{saving ? 'Saving…' : 'Save changes'}</button>
      </form>
      <div className="panel interest-panel">
        <div className="section-heading"><div><span className="eyebrow">YOUR TASTE</span><h2>What should we surface?</h2></div><span className="event-count">{interests?.length ?? 0} selected</span></div>
        <p className="muted">Your picks shape recommendations and search ranking. Choose as many as you like.</p>
        {interests === null ? <LoadingSpinner /> : <>
          <div className="interest-picker">
            {PRESETS.map((item) => {
              const selected = interests.some((selectedItem) => selectedItem.name.toLowerCase() === item.name.toLowerCase())
              return <button type="button" key={item.name} className={selected ? 'selected' : ''} aria-pressed={selected} disabled={pending === item.name} onClick={() => toggleInterest(item)}><span>{item.name}</span><b aria-hidden="true">{selected ? '✓' : '+'}</b></button>
            })}
          </div>
          {customInterests.length > 0 && <div className="tags custom-interests">{customInterests.map((item) => <button type="button" className="tag removable" key={item.id} onClick={() => toggleInterest(item)} aria-label={`Remove ${item.name}`}>{item.name} ×</button>)}</div>}
          <form className="custom-interest" onSubmit={addCustom}>
            <input aria-label="Custom interest" maxLength="100" placeholder="Add your own, e.g. Photography" value={custom.name} onChange={(e) => setCustom((current) => ({ ...current, name: e.target.value }))} />
            <select aria-label="Custom interest category" value={custom.category} onChange={(e) => setCustom((current) => ({ ...current, category: e.target.value }))}>{CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
            <button className="button small" disabled={!custom.name.trim() || Boolean(pending)}>Add</button>
          </form>
        </>}
        {error && <ErrorState message={error} />}
      </div>
    </div>
  </Page>
}
