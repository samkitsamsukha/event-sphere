import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import { ErrorState, EventFields, LoadingSpinner, Page } from '../components'
import { eventFormFromApi, eventFormToApi, getErrorMessage, getEventTimeError } from '../eventUtils'
import { usePageTitle, useToast } from '../hooks'

export default function EditEvent({ backTo = '/publisher' }) {
  usePageTitle('Edit draft')
  const { id } = useParams()
  const navigate = useNavigate()
  const { notify } = useToast()
  const [form, setForm] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let active = true
    api.get('/events/mine').then(({ data }) => {
      if (!active) return
      const event = data.find((item) => item.id === Number(id))
      if (!event) setLoadError('Event not found, or you do not have permission to edit it.')
      else if (event.status !== 'DRAFT') setLoadError('Only draft events can be edited. Published and cancelled events are locked.')
      else setForm(eventFormFromApi(event))
    }).catch((error) => { if (active) setLoadError(getErrorMessage(error, 'Unable to load this event.')) })
    return () => { active = false }
  }, [id])

  const save = async (e) => {
    e.preventDefault()
    setSaveError('')
    const timeError = getEventTimeError(form.start_time, form.end_time)
    if (timeError) { setSaveError(timeError); return }
    setSaving(true)
    try {
      await api.put(`/events/${id}`, eventFormToApi(form))
      notify('Draft updated.')
      navigate(backTo)
    } catch (error) {
      setSaveError(getErrorMessage(error, 'Unable to save event.'))
      setSaving(false)
    }
  }

  return <Page narrow>
    <Link className="back" to={backTo}>← Back to events</Link>
    <div className="panel event-form edit-panel">
      <div><span className="eyebrow">EDIT DRAFT</span><h2>{form?.title || 'Edit event'}</h2></div>
      {loadError ? <ErrorState message={loadError} /> : !form ? <LoadingSpinner /> : <form onSubmit={save}>
        <EventFields form={form} setForm={setForm} />
        {saveError && <ErrorState message={saveError} />}
        <div className="form-actions"><Link className="button ghost" to={backTo}>Discard</Link><button className="button" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></div>
      </form>}
    </div>
  </Page>
}
