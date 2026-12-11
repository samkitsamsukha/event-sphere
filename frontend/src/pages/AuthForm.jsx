import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { ErrorState, Page } from '../components'
import { getErrorMessage } from '../eventUtils'
import { useAuth, usePageTitle, useToast } from '../hooks'

// Optional convenience buttons for locally seeded demo accounts. Only email
// addresses are bundled; passwords come from the local environment and are
// never committed to source control.
const DEMO_ACCOUNTS = [
  { label: 'Explorer', email: 'demo@eventsphere.example.com' },
  { label: 'Publisher', email: 'publisher@eventsphere.example.com' },
  { label: 'Admin', email: 'admin@eventsphere.example.com' },
]
const SHOW_DEMO_ACCOUNTS = import.meta.env.DEV || import.meta.env.VITE_SHOW_DEMO_ACCOUNTS === 'true'

const homeFor = (role) => (role === 'ADMIN' ? '/admin' : role === 'PUBLISHER' ? '/publisher' : '/home')

export default function AuthForm({ register = false }) {
  usePageTitle(register ? 'Create account' : 'Log in')
  const { user, login, register: signup } = useAuth()
  const { notify } = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'CUSTOMER' })
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const from = location.state?.from

  if (user && !submitting) return <Navigate to={from || homeFor(user.role)} replace />

  const update = (field) => (e) => setForm((current) => ({ ...current, [field]: e.target.value }))
  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const signedIn = register ? await signup(form) : await login(form.email, form.password)
      notify(register ? `Welcome to EventSphere, ${signedIn.name}!` : `Welcome back, ${signedIn.name}.`)
      navigate(from || homeFor(signedIn.role), { replace: true })
    } catch (requestError) {
      setError(getErrorMessage(requestError, 'Unable to continue. Please try again.'))
      setSubmitting(false)
    }
  }

  return <Page narrow>
    <div className="auth-card">
      <span className="eyebrow">{register ? 'WELCOME IN' : 'WELCOME BACK'}</span>
      <h1>{register ? 'Create your account.' : 'Sign in to explore.'}</h1>
      {register && <div className="role-picker" role="radiogroup" aria-label="Account type">
        {[{ value: 'CUSTOMER', title: 'Discover events', text: 'Get personalised picks' }, { value: 'PUBLISHER', title: 'Publish events', text: 'Host and promote' }].map((option) => (
          <button type="button" role="radio" aria-checked={form.role === option.value} key={option.value} className={form.role === option.value ? 'selected' : ''} onClick={() => setForm((current) => ({ ...current, role: option.value }))}>
            <strong>{option.title}</strong><span>{option.text}</span>
          </button>
        ))}
      </div>}
      <form onSubmit={submit}>
        {register && <label>Full name<input required minLength="2" maxLength="100" autoComplete="name" value={form.name} onChange={update('name')} /></label>}
        <label>Email address<input required type="email" autoComplete="email" value={form.email} onChange={update('email')} /></label>
        <label>Password
          <span className="password-field">
            <input required minLength="8" maxLength="128" type={showPassword ? 'text' : 'password'} autoComplete={register ? 'new-password' : 'current-password'} value={form.password} onChange={update('password')} />
            <button type="button" className="text-action" aria-pressed={showPassword} onClick={() => setShowPassword((value) => !value)}>{showPassword ? 'Hide' : 'Show'}</button>
          </span>
          {register && <small className="hint">At least 8 characters.</small>}
        </label>
        {error && <ErrorState message={error} />}
        <button className="button full" disabled={submitting}>{submitting ? 'Please wait…' : register ? 'Create account →' : 'Log in →'}</button>
      </form>
      {!register && SHOW_DEMO_ACCOUNTS && <div className="demo-accounts">
        <span className="eyebrow">DEMO ACCOUNTS</span>
        <div>{DEMO_ACCOUNTS.map((account) => <button type="button" key={account.email} onClick={() => setForm((current) => ({ ...current, email: account.email }))}>{account.label}</button>)}</div>
        <small className="hint">Fills the email address. Enter the demo password from your local environment.</small>
      </div>}
      <p className="auth-switch">{register ? 'Already a member?' : 'New to EventSphere?'} <Link to={register ? '/login' : '/register'} state={location.state}>{register ? 'Log in' : 'Create an account'}</Link></p>
    </div>
  </Page>
}
