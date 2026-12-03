import { useEffect, useState } from 'react'
import { BriefcaseBusiness, CreditCard, Store } from 'lucide-react'
import { Link as RouterLink } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import { invalidateBusinessEntitlements } from '../hooks/useEntitlements'
import DashboardSidebar from './DashboardSidebar'
import DashboardHeader from './DashboardHeader'
import DashboardFooter from './DashboardFooter'
import '../../css/dashboard.css'

const sections = [
  { label: 'Business Profile', description: 'Basic information about your business', icon: BriefcaseBusiness },
  { label: 'Plan & Billing', description: 'Manage your subscription', icon: CreditCard },
]

function formatDate(value) {
  if (!value) return ''
  return new Date(value).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })
}

export default function Settings() {
  const { user, session } = useAuth()
  const [form, setForm] = useState({ name: '', business_type: '', business_size: '', role: '' })
  const [businessId, setBusinessId] = useState('')
  const [selectedSection, setSelectedSection] = useState('Business Profile')
  const [subscription, setSubscription] = useState(null)
  const [loading, setLoading] = useState(true)
  const [subscriptionLoading, setSubscriptionLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [confirmCancellation, setConfirmCancellation] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [subscriptionError, setSubscriptionError] = useState('')

  useEffect(() => {
    let active = true
    async function loadBusiness() {
      const { data, error: queryError } = await supabase
        .from('businesses')
        .select('*')
        .eq('owner_id', user.id)
        .limit(1)
        .single()

      if (!active) return
      if (data) {
        setBusinessId(data.id)
        setForm({
          name: data.name || '',
          business_type: data.business_type || '',
          business_size: data.business_size || '',
          role: data.role || '',
        })
      }
      setError(queryError?.message || '')
      setLoading(false)
    }

    loadBusiness()
    return () => { active = false }
  }, [user.id])

  useEffect(() => {
    if (!businessId || !session?.access_token) {
      setSubscriptionLoading(false)
      return undefined
    }

    let active = true
    setSubscriptionLoading(true)
    setSubscriptionError('')
    fetch(`/api/subscription-status?business_id=${encodeURIComponent(businessId)}`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load subscription details')
        return data
      })
      .then((data) => {
        if (active) setSubscription(data.subscription)
      })
      .catch((requestError) => {
        if (active) setSubscriptionError(requestError.message)
      })
      .finally(() => {
        if (active) setSubscriptionLoading(false)
      })

    return () => { active = false }
  }, [businessId, session?.access_token])

  async function saveSettings(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')
    const { error: updateError } = await supabase
      .from('businesses')
      .update({ ...form, name: form.name.trim(), updated_at: new Date().toISOString() })
      .eq('id', businessId)
      .eq('owner_id', user.id)
    if (updateError) setError(updateError.message)
    else setMessage('Settings saved.')
    setSaving(false)
  }

  async function cancelSubscription() {
    setCancelling(true)
    setSubscriptionError('')
    setMessage('')
    try {
      const response = await fetch('/api/cancel-subscription', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ business_id: businessId }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not cancel subscription')
      setSubscription((current) => current ? { ...current, cancel_at_period_end: true } : current)
      setConfirmCancellation(false)
      setMessage('Subscription cancelled. Your plan remains active until the end of the current billing period.')
      invalidateBusinessEntitlements(businessId, user.id)
    } catch (requestError) {
      setSubscriptionError(requestError.message)
    } finally {
      setCancelling(false)
    }
  }

  const isPaidPlan = subscription?.plans?.slug !== 'free'
  const canCancel = isPaidPlan &&
    ['active', 'authenticated'].includes(subscription?.status) &&
    subscription?.payment_provider === 'razorpay' &&
    !subscription?.is_admin_granted &&
    !subscription?.cancel_at_period_end

  return <main className="dashboard-page">
    <div className="dashboard-workspace">
      <DashboardSidebar />
      <section className="dashboard-main">
        <DashboardHeader />
        <div className="dashboard-content dashboard-content-hero">
          <div className="settings-page-heading">
            <h1>Settings</h1>
            <p>Manage your business settings and preferences.</p>
          </div>
          <div className="settings-layout">
            <aside className="settings-menu" aria-label="Settings sections">
              {sections.map(({ label, description, icon: Icon }) => {
                return <button
                  type="button"
                  className={`settings-menu-item ${selectedSection === label ? 'is-active' : ''}`}
                  key={label}
                  aria-current={selectedSection === label ? 'page' : undefined}
                  onClick={() => setSelectedSection(label)}
                >
                  <Icon size={16} strokeWidth={1.8} />
                  <span><strong>{label}</strong><small>{description}</small></span>
                </button>
              })}
            </aside>
            {loading ? <p>Loading settings...</p> : selectedSection === 'Plan & Billing' ? <section className="settings-panel">
              <div className="settings-panel-header">
                <div>
                  <h2>Plan &amp; Billing</h2>
                  <p>See your current business plan, compare plans, or stop future renewals.</p>
                </div>
                <RouterLink className="management-primary-button" to="/pricing">Upgrade plan</RouterLink>
              </div>
              {subscriptionLoading ? <p className="settings-plan-message">Loading your subscription...</p> : subscriptionError ? null : <>
                <div className="settings-plan-card">
                  <div className="settings-plan-card-heading">
                    <div>
                      <span className="settings-plan-label">CURRENT BUSINESS PLAN</span>
                      <h3>{subscription?.plans?.name || 'Free'}</h3>
                    </div>
                    <span className={`settings-plan-status ${subscription?.cancel_at_period_end ? 'is-cancelling' : ''}`}>
                      {subscription?.cancel_at_period_end ? 'Cancels at period end' : (subscription?.status || 'Active')}
                    </span>
                  </div>
                  {subscription?.plans?.description && <p>{subscription.plans.description}</p>}
                  {subscription?.current_end && <p className="settings-plan-period">
                    {subscription.cancel_at_period_end ? 'Access ends' : 'Next billing date'}: {formatDate(subscription.current_end)}
                  </p>}
                  {subscription?.is_admin_granted && <p className="settings-plan-period">This plan is provided by an administrator. Contact your administrator to make changes.</p>}
                </div>
                {subscription?.cancel_at_period_end && <p className="settings-plan-message" role="status">
                  Your plan will remain active until the end of the current billing period.
                </p>}
                {confirmCancellation && <div className="settings-cancel-confirmation" role="group" aria-label="Confirm subscription cancellation">
                  <p>Cancel future renewals? You will keep access to this plan until {formatDate(subscription?.current_end) || 'the end of your current billing period'}.</p>
                  <button type="button" className="settings-danger-button" onClick={cancelSubscription} disabled={cancelling}>
                    {cancelling ? 'Cancelling...' : 'Confirm cancellation'}
                  </button>
                  <button type="button" className="settings-secondary-button" onClick={() => setConfirmCancellation(false)} disabled={cancelling}>
                    Keep subscription
                  </button>
                </div>}
                {!confirmCancellation && canCancel && <div className="settings-plan-actions">
                  <p>Cancellation stops future renewals. Your current plan stays available through the billing period.</p>
                  <button type="button" className="settings-danger-button" onClick={() => setConfirmCancellation(true)}>
                    Cancel subscription
                  </button>
                </div>}
              </>}
              {message && <p className="auth-success" role="status">{message}</p>}
              {subscriptionError && <p className="auth-error" role="alert">{subscriptionError}</p>}
            </section> : <form className="settings-panel" onSubmit={saveSettings}>
              <div className="settings-panel-header">
                <div>
                  <h2>Business Profile</h2>
                  <p>Keep your business details up to date.</p>
                </div>
                <button className="management-primary-button" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
              </div>
              <div className="settings-logo-row">
                <div className="settings-logo"><Store size={25} strokeWidth={1.8} /></div>
                <div>
                  <h3>{form.name || 'Your business'}</h3>
                  <p>Business profile</p>
                </div>
              </div>
              <section className="settings-section">
                <h3>Business Information</h3>
                <div className="settings-fields">
                  <label className="management-field"><span>Business Name *</span><input required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} /></label>
                  <label className="management-field"><span>Business Type</span><input value={form.business_type} onChange={(event) => setForm((current) => ({ ...current, business_type: event.target.value }))} /></label>
                  <label className="management-field"><span>Email Address</span><input type="email" value={user?.email || ''} readOnly /></label>
                  <label className="management-field"><span>Business Size</span><input value={form.business_size} onChange={(event) => setForm((current) => ({ ...current, business_size: event.target.value }))} /></label>
                  <label className="management-field"><span>Your Role</span><input value={form.role} onChange={(event) => setForm((current) => ({ ...current, role: event.target.value }))} /></label>
                </div>
              </section>

              {message && <p className="auth-success" role="status">{message}</p>}
              {error && <p className="auth-error" role="alert">{error}</p>}
            </form>}
          </div>
        </div>
        <DashboardFooter />
      </section>
    </div>
  </main>
}
