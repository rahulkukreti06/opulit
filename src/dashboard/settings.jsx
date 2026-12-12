import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowRight, Crown, Download, MonitorSmartphone, Moon, Settings as SettingsIcon, Smartphone, Store, Sun, Zap } from 'lucide-react'
import { Link as RouterLink } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import { invalidateBusinessEntitlements } from '../hooks/useEntitlements'
import { usePwa } from '../pwa/PwaProvider'
import DashboardSidebar from './DashboardSidebar'
import DashboardHeader from './DashboardHeader'
import DashboardFooter from './DashboardFooter'
import '../../css/dashboard.css'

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
  const { install, installHelp, isInstalled } = usePwa()
  const [form, setForm] = useState({ name: '', business_type: '', business_size: '', role: '' })
  const [businessId, setBusinessId] = useState('')
  const [selectedSection, setSelectedSection] = useState('')
  const [subscription, setSubscription] = useState(null)
  const [loading, setLoading] = useState(true)
  const [subscriptionLoading, setSubscriptionLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [confirmCancellation, setConfirmCancellation] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [subscriptionError, setSubscriptionError] = useState('')
  const [dark, setDark] = useState(() => document.documentElement.dataset.dashboardTheme === 'dark')

  useEffect(() => {
    const observer = new MutationObserver(() => setDark(document.documentElement.dataset.dashboardTheme === 'dark'))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-dashboard-theme'] })
    return () => observer.disconnect()
  }, [])

  function toggleTheme() {
    const next = dark ? 'light' : 'dark'
    document.documentElement.dataset.dashboardTheme = next
    setDark(next === 'dark')
    try { localStorage.setItem('opulit-dashboard-theme', next) } catch { /* Keep the selection for this session. */ }
  }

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
          <div className="settings-page-top"><div className="settings-page-heading settings-home-heading">
            <span className="settings-heading-icon"><SettingsIcon size={27} /></span><div><h1>Settings</h1>
            <p>Manage your business, subscription, and app access in one place.</p></div>
          </div><button type="button" className="settings-theme-switch" onClick={toggleTheme} role="switch" aria-checked={dark} aria-label="Dark theme"><span className="settings-theme-label">{dark ? <Moon size={16} /> : <Sun size={16} />}<span>Dark mode</span></span><span className="settings-theme-track" aria-hidden="true"><span /></span></button></div>
          {!selectedSection ? <div className="settings-home-grid">
            <section className="settings-home-card settings-business-card"><span className="settings-home-icon business"><Store size={30} /></span><div className="settings-home-copy"><h2>Business Profile</h2><p>Basic information about your business.</p><button type="button" className="settings-home-button" onClick={() => setSelectedSection('Business Profile')}>Manage Profile <ArrowRight size={17} /></button></div><img className="settings-card-art settings-art-store" src="/settings-store-illustration.png" alt="" aria-hidden="true" /></section>
            <section className="settings-home-card settings-billing-card"><span className="settings-home-icon billing"><Crown size={30} /></span><div className="settings-home-copy"><h2>Plan &amp; Billing</h2><p>Manage your subscription and plan details.</p><button type="button" className="settings-home-button" onClick={() => setSelectedSection('Plan & Billing')}>Manage Billing <ArrowRight size={17} /></button></div><img className="settings-card-art settings-art-plan" src="/settings-plan-illustration.png" alt="" aria-hidden="true" /></section>
            <section className="settings-home-card settings-app-card"><span className="settings-home-icon app"><Smartphone size={30} /></span><div className="settings-home-copy"><h2>Install App</h2><p>Access Opulit from your device for a faster, app-like experience.</p>{isInstalled ? <span className="settings-installed">Opulit is installed</span> : <button type="button" className="settings-home-button dark" onClick={install}>Install App <Download size={17} /></button>}{installHelp && <p className="settings-install-help" role="status">{installHelp}</p>}</div><div className="settings-app-benefits"><span><Zap size={18} /> Faster access</span><span><MonitorSmartphone size={18} /> App-like experience</span></div><img className="settings-card-art settings-art-phone" src="/settings-phone-illustration.png" alt="" aria-hidden="true" /></section>
          </div> : <div className="settings-detail-layout"><button type="button" className="settings-back-button" onClick={() => { setSelectedSection(''); setMessage(''); setConfirmCancellation(false) }}><ArrowLeft size={16} /> Back to Settings</button>
            {selectedSection === 'Install App' ? <section className="settings-panel">
              <div className="settings-panel-header"><div><h2>Get the Opulit App</h2><p>Access your business directly from your device.</p></div></div>
              <div className="settings-install">
                <span className="dashboard-install-icon"><Download size={18} strokeWidth={2} aria-hidden="true" /></span>
                <div><strong>{isInstalled ? 'Opulit is installed' : 'Install Opulit'}</strong><p>{isInstalled ? 'You can open Opulit from your device’s apps.' : 'Add Opulit to your device for quick access.'}</p></div>
                {!isInstalled && <button type="button" className="management-primary-button" onClick={install}>Install Opulit</button>}
              </div>
              {installHelp && <p className="settings-plan-message" role="status">{installHelp}</p>}
            </section> : loading ? <p>Loading settings...</p> : selectedSection === 'Plan & Billing' ? <section className="settings-panel">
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
          </div>}
        </div>
        <DashboardFooter />
      </section>
    </div>
  </main>
}
