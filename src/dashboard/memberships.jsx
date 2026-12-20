import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Bell, Check, ChevronLeft, ChevronRight, Clock3, Crown, Ellipsis, Layers3, Pencil, Plus, Search, Trash2, Upload, UsersRound, X } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import DashboardSidebar from './DashboardSidebar'
import DashboardHeader from './DashboardHeader'
import DashboardFooter from './DashboardFooter'
import '../../css/dashboard.css'

const MEMBERSHIP_PLANS_STORAGE_KEY = 'opulit-membership-plans-v2'
const todayKey = () => new Date().toISOString().slice(0, 10)
const dateForDuration = (start, duration, unit = 'months') => { const value = new Date(`${start || todayKey()}T00:00:00`); if (unit === 'days') value.setDate(value.getDate() + Number(duration || 1)); else value.setMonth(value.getMonth() + Number(duration || 1)); return value.toISOString().slice(0, 10) }
const planDurationLabel = (plan) => { const unit = plan.durationUnit || 'months'; const value = Number(plan.months || 1); return `${value} ${unit === 'days' ? (value === 1 ? 'day' : 'days') : (value === 1 ? 'month' : 'months')}` }
const dateLabel = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Not set'
const initials = (name = '') => name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'M'

function membershipStatus(membership) {
  const today = todayKey(); const due = membership.next_payment_due_at
  if (due && due < today) return { key: 'expired', label: 'Expired' }
  const inFourteenDays = new Date(`${today}T00:00:00`); inFourteenDays.setDate(inFourteenDays.getDate() + 14)
  if (due && new Date(`${due}T00:00:00`) <= inFourteenDays) return { key: 'expiring', label: 'Expiring soon' }
  if (!membership.paid_monthly) return { key: 'pending', label: 'Payment due' }
  return { key: 'active', label: 'Active' }
}

function paymentStatus(membership) {
  return membership.paid_monthly ? { key: 'paid', label: 'Paid' } : { key: 'unpaid', label: 'Unpaid' }
}

export default function Memberships() {
  const { user } = useAuth()
  const [business, setBusiness] = useState(null); const [memberships, setMemberships] = useState([]); const [customers, setCustomers] = useState([])
  const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [query, setQuery] = useState(''); const [statusFilter, setStatusFilter] = useState('all'); const [paymentFilter, setPaymentFilter] = useState('all'); const [planFilter, setPlanFilter] = useState('all')
  const [deleting, setDeleting] = useState(false)
  const [selected, setSelected] = useState([]); const [modal, setModal] = useState(null); const [viewingMembership, setViewingMembership] = useState(null); const [notice, setNotice] = useState(''); const [saving, setSaving] = useState(false); const [currentPage, setCurrentPage] = useState(1); const [actionMenuOpen, setActionMenuOpen] = useState(null); const [actionMenuPosition, setActionMenuPosition] = useState(null); const [editingMembership, setEditingMembership] = useState(null)
  const [plans, setPlans] = useState(() => { try { return JSON.parse(localStorage.getItem(MEMBERSHIP_PLANS_STORAGE_KEY)) || [] } catch { return [] } })
  const [form, setForm] = useState({ customer_id: '', name: '', phone: '', email: '', started_at: todayKey(), planId: '', paid_monthly: true })
  const [planForm, setPlanForm] = useState({ name: '', fee: '', months: '1', durationUnit: 'months' })

  useEffect(() => { localStorage.setItem(MEMBERSHIP_PLANS_STORAGE_KEY, JSON.stringify(plans)) }, [plans])
  useEffect(() => { let active = true; async function load() {
    const businessResult = await supabase.from('businesses').select('id, name').eq('owner_id', user.id).order('created_at', { ascending: true }).limit(1).maybeSingle()
    if (!active) return
    if (businessResult.error || !businessResult.data) { setError(businessResult.error?.message || 'Create your business from the dashboard first.'); setLoading(false); return }
    const currentBusiness = businessResult.data
    const [membershipResult, customerResult] = await Promise.all([supabase.from('memberships').select('*').eq('business_id', currentBusiness.id).order('created_at', { ascending: false }), supabase.from('customers').select('id, name, phone, email').eq('business_id', currentBusiness.id).order('name')])
    if (!active) return
    setBusiness(currentBusiness); setSelected([]); setMemberships(membershipResult.data || []); setCustomers(customerResult.data || []); setError(membershipResult.error?.message || customerResult.error?.message || ''); setLoading(false)
  } load(); return () => { active = false } }, [user.id])

  useEffect(() => { if (!actionMenuOpen) return; const close = (event) => { if (!event.target.closest('.membership-actions-cell, .membership-action-menu')) { setActionMenuOpen(null); setActionMenuPosition(null) } }; document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close) }, [actionMenuOpen])
  const rows = useMemo(() => memberships.map((membership) => ({ ...membership, plan: plans.find((plan) => Number(plan.fee) === Number(membership.monthly_fee))?.name || 'Membership', status: membershipStatus(membership), payment: paymentStatus(membership) })), [memberships, plans])
  const filteredRows = rows.filter((item) => `${item.name} ${item.phone || ''} ${item.email || ''} ${item.plan}`.toLowerCase().includes(query.toLowerCase()) && (statusFilter === 'all' || item.status.key === statusFilter) && (paymentFilter === 'all' || item.payment.key === paymentFilter) && (planFilter === 'all' || item.plan === planFilter))
  const pageSize = 8; const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize)); const safePage = Math.min(currentPage, pageCount); const paginatedRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize)
  const stats = { total: rows.length, active: rows.filter((item) => item.status.key === 'active').length, expiring: rows.filter((item) => item.status.key === 'expiring').length, expired: rows.filter((item) => item.status.key === 'expired').length }
  const upcoming = rows.filter((item) => item.status.key === 'expiring').sort((a, b) => a.next_payment_due_at.localeCompare(b.next_payment_due_at)).slice(0, 4)
  const pageIds = paginatedRows.map(item => item.id)
  const selectedOnPage = pageIds.filter(id => selected.includes(id)).length
  function changeFilter(setFilter, value) {
    setFilter(value)
    setCurrentPage(1)
    setSelected([])
  }

  function selectPage(checked) {
    setSelected(current => checked
      ? [...new Set([...current, ...pageIds])]
      : current.filter(id => !pageIds.includes(id)))
  }

  const openCreate = () => { setForm({ customer_id: '', name: '', phone: '', email: '', started_at: todayKey(), planId: plans[0]?.id || '', paid_monthly: true }); setModal('create'); setError('') }
  const selectCustomer = (id) => { const customer = customers.find((item) => item.id === id); setForm((current) => ({ ...current, customer_id: id, name: customer?.name || current.name, phone: customer?.phone || current.phone, email: customer?.email || current.email })) }
  async function createMembership(event) { event.preventDefault(); const plan = plans.find((item) => item.id === form.planId) || plans[0]; if (!business || !plan) return; setSaving(true); setError(''); const payload = { business_id: business.id, customer_id: form.customer_id || null, name: form.name.trim(), phone: form.phone.trim() || null, email: form.email.trim() || null, started_at: form.started_at, monthly_fee: Number(plan.fee), paid_monthly: form.paid_monthly, last_paid_at: form.paid_monthly ? form.started_at : null, next_payment_due_at: dateForDuration(form.started_at, plan.months, plan.durationUnit) }; const result = await supabase.from('memberships').insert(payload).select().single(); if (result.error) setError(result.error.message); else { setMemberships((current) => [result.data, ...current]); setModal(null); setNotice(`${payload.name}'s membership was created.`) }; setSaving(false) }
  function toggleActionMenu(event, membershipId) { event.stopPropagation(); if (actionMenuOpen === membershipId) { setActionMenuOpen(null); setActionMenuPosition(null); return }; const bounds = event.currentTarget.getBoundingClientRect(); const menuWidth = 172; const menuHeight = 172; setActionMenuOpen(membershipId); setActionMenuPosition({ left: Math.max(8, Math.min(bounds.right - menuWidth, window.innerWidth - menuWidth - 8)), top: bounds.bottom + menuHeight > window.innerHeight - 8 ? Math.max(8, bounds.top - menuHeight - 4) : bounds.bottom + 4 }) }
  function openEdit(item) { const plan = plans.find((candidate) => Number(candidate.fee) === Number(item.monthly_fee)); setEditingMembership(item); setForm({ customer_id: item.customer_id || '', name: item.name || '', phone: item.phone || '', email: item.email || '', started_at: item.started_at || todayKey(), planId: plan?.id || plans[0]?.id || '', paid_monthly: Boolean(item.paid_monthly) }); setActionMenuOpen(null); setActionMenuPosition(null); setModal('edit') }
  async function updateMembership(event) { event.preventDefault(); const plan = plans.find((item) => item.id === form.planId) || plans[0]; if (!editingMembership || !plan) return; setSaving(true); setError(''); const payload = { customer_id: form.customer_id || null, name: form.name.trim(), phone: form.phone.trim() || null, email: form.email.trim() || null, started_at: form.started_at, monthly_fee: Number(plan.fee), paid_monthly: form.paid_monthly, last_paid_at: form.paid_monthly ? (editingMembership.last_paid_at || form.started_at) : null, next_payment_due_at: dateForDuration(form.started_at, plan.months, plan.durationUnit) }; const result = await supabase.from('memberships').update(payload).eq('id', editingMembership.id).select().single(); if (result.error) setError(result.error.message); else { setMemberships((current) => current.map((item) => item.id === editingMembership.id ? result.data : item)); setModal(null); setEditingMembership(null); setNotice(`${payload.name}'s membership was updated.`) }; setSaving(false) }
  async function deleteMemberships(ids) {
    if (deleting || !business || !ids.length) return
    setActionMenuOpen(null)
    setActionMenuPosition(null)
    const target = ids.length === 1
      ? `${memberships.find(item => item.id === ids[0])?.name}'s membership`
      : `${ids.length} selected memberships`
    if (!window.confirm(`Delete ${target}? This cannot be undone.`)) return
    setDeleting(true)
    setError('')
    setNotice('')
    try {
      const { data, error } = await supabase.from('memberships').delete()
        .eq('business_id', business.id).in('id', ids).select('id')
      if (error) throw error
      const removed = new Set(data.map(item => item.id))
      setMemberships(current => current.filter(item => !removed.has(item.id)))
      setSelected(current => current.filter(id => !removed.has(id)))
      if (removed.size !== ids.length) {
        setError('Some memberships could not be deleted. Please refresh and try again.')
      } else {
        setNotice(`${removed.size} membership${removed.size === 1 ? ' was' : 's were'} deleted.`)
      }
    } catch (err) {
      setError(err.message || 'Could not delete memberships.')
    } finally {
      setDeleting(false)
    }
  }
  async function markPaid(item) { const plan = plans.find((candidate) => candidate.name === item.plan) || plans[0]; const paidDate = todayKey(); const result = await supabase.from('memberships').update({ paid_monthly: true, last_paid_at: paidDate, next_payment_due_at: dateForDuration(paidDate, plan?.months, plan?.durationUnit) }).eq('id', item.id).select().single(); if (result.error) setError(result.error.message); else { setMemberships((current) => current.map((row) => row.id === item.id ? result.data : row)); setNotice('Membership payment recorded.') } }
  function addPlan(event) { event.preventDefault(); const newPlan = { id: crypto.randomUUID(), name: planForm.name.trim(), fee: Number(planForm.fee), months: Number(planForm.months), durationUnit: planForm.durationUnit }; if (!newPlan.name || !newPlan.fee) return; setPlans((current) => [...current, newPlan]); setPlanForm({ name: '', fee: '', months: '1', durationUnit: 'months' }) }
  function removePlan(id) { setPlans((current) => current.filter((plan) => plan.id !== id)); setNotice('Membership plan removed.') }
  function sendReminders() { const count = upcoming.length; setNotice(count ? `Reminders are ready for ${count} member${count === 1 ? '' : 's'} expiring soon.` : 'There are no upcoming expiries to remind.') }
  function importMembers() { setNotice('Member import is coming next. Add members individually for now.') }

  return <main className="dashboard-page"><div className="dashboard-workspace"><DashboardSidebar /><section className="dashboard-main"><DashboardHeader /><div className="dashboard-content membership-content">
    <header className="membership-hero"><div className="membership-title"><div><h1>Memberships</h1><p>Create, manage, and track your customer memberships.</p></div></div><div className="membership-hero-actions"><button type="button" className="membership-secondary" onClick={() => setModal('plans')}><Layers3 size={18} /> Membership plans</button><button type="button" className="membership-primary" onClick={openCreate}><Plus size={20} /> New membership</button></div></header>
    {notice && <div className="membership-notice" role="status"><Check size={16} />{notice}<button onClick={() => setNotice('')} aria-label="Dismiss"><X size={15} /></button></div>}{error && <p className="auth-error membership-error" role="alert">{error}</p>}
    <section className="membership-stats" aria-label="Membership statistics"><Stat icon={UsersRound} tone="green" label="Total members" value={stats.total} /><Stat icon={Crown} tone="amber" label="Active members" value={stats.active} /><Stat icon={Clock3} tone="red" label="Expiring soon" value={stats.expiring} /><Stat icon={X} tone="gray" label="Expired members" value={stats.expired} /></section>
    <div className="membership-layout"><section className="membership-list-card"><div className="membership-list-header">
        <div className="customer-panel-heading membership-panel-heading">
          <div>
            <h2>All Members ({memberships.length.toLocaleString('en-IN')})</h2>
            <p>Track and manage all your memberships</p>
          </div>
          {selected.length > 0 && <div className="customer-bulk-actions">
            <span role="status"><b><Check size={11} /></b>{selected.length} member{selected.length === 1 ? '' : 's'} selected</span>
            <button type="button" disabled={deleting} onClick={() => deleteMemberships(selected)}>
              <Trash2 size={13} />{deleting ? 'Deleting...' : 'Delete'}
            </button>
          </div>}
        </div>
        <div className="membership-filters"><label className="membership-search"><Search size={17} /><input value={query} onChange={(event) => changeFilter(setQuery, event.target.value)} placeholder="Search members..." /></label><select value={planFilter} onChange={(event) => changeFilter(setPlanFilter, event.target.value)} aria-label="Filter by plan"><option value="all">All plans</option>{plans.map((plan) => <option value={plan.name} key={plan.id}>{plan.name}</option>)}</select><select value={paymentFilter} onChange={(event) => changeFilter(setPaymentFilter, event.target.value)} aria-label="Filter by payment status"><option value="all">All payments</option><option value="paid">Paid</option><option value="unpaid">Unpaid</option></select><select value={statusFilter} onChange={(event) => changeFilter(setStatusFilter, event.target.value)} aria-label="Filter by membership status"><option value="all">All statuses</option><option value="active">Active</option><option value="expiring">Expiring soon</option><option value="expired">Expired</option><option value="pending">Payment due</option></select></div></div>
      <div className="membership-table-scroll"><table className="membership-table"><thead><tr><th>
        <input type="checkbox" aria-label="Select all members on this page"
          disabled={deleting || !pageIds.length}
          checked={pageIds.length > 0 && selectedOnPage === pageIds.length}
          ref={input => { if (input) input.indeterminate = selectedOnPage > 0 && selectedOnPage < pageIds.length }}
          onChange={event => selectPage(event.target.checked)} />
      </th><th>Customer</th><th>Plan</th><th>Start date</th><th>Expiry date</th><th>Payment</th><th>Status</th><th aria-label="Actions" /></tr></thead><tbody>{loading ? <tr><td colSpan="8" className="membership-empty">Loading memberships…</td></tr> : filteredRows.length === 0 ? <tr><td colSpan="8" className="membership-empty">No memberships found. <button type="button" onClick={openCreate}>Create the first one</button></td></tr> : paginatedRows.map((item) => <tr key={item.id}><td><input type="checkbox" disabled={deleting} checked={selected.includes(item.id)} onChange={() => setSelected((current) => current.includes(item.id) ? current.filter((id) => id !== item.id) : [...current, item.id])} aria-label={`Select ${item.name}`} /></td><td><div className="member-name"><span>{initials(item.name)}</span><div><strong>{item.name}</strong><small>{item.phone || item.email || 'No contact details'}</small></div></div></td><td><span className="membership-plan-pill">{item.plan}</span></td><td>{dateLabel(item.started_at)}</td><td>{dateLabel(item.next_payment_due_at)}</td><td><span className={`membership-payment ${item.payment.key}`}><i />{item.payment.label}</span>{item.last_paid_at && <small className="membership-payment-date">{dateLabel(item.last_paid_at)}</small>}</td><td><span className={`membership-status ${item.status.key}`}><i />{item.status.label}</span></td><td className="membership-actions-cell"><button className="membership-more-button" type="button" aria-label={`Actions for ${item.name}`} aria-expanded={actionMenuOpen === item.id} onClick={(event) => toggleActionMenu(event, item.id)}><Ellipsis size={17} /></button></td></tr>)}</tbody></table></div><footer className="membership-table-footer"><span>Showing {filteredRows.length ? `${(safePage - 1) * pageSize + 1}–${Math.min(safePage * pageSize, filteredRows.length)} of ${filteredRows.length}` : '0'} members</span>{pageCount > 1 && <nav className="membership-pagination" aria-label="Members pages"><button type="button" onClick={() => setCurrentPage((page) => Math.max(1, page - 1))} disabled={safePage === 1} aria-label="Previous page"><ChevronLeft size={17} /></button>{Array.from({ length: pageCount }, (_, index) => index + 1).map((page) => <button type="button" key={page} className={page === safePage ? 'is-active' : ''} onClick={() => setCurrentPage(page)} aria-current={page === safePage ? 'page' : undefined}>{page}</button>)}<button type="button" onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))} disabled={safePage === pageCount} aria-label="Next page"><ChevronRight size={17} /></button></nav>}</footer></section>
      <aside className="membership-side"><section className="membership-side-card"><h2>Quick actions</h2><QuickAction icon={Plus} title="Create membership" detail="Assign a plan to a customer" onClick={openCreate} featured /><QuickAction icon={Layers3} title="Manage plans" detail="Create or edit membership plans" onClick={() => setModal('plans')} /><QuickAction icon={Bell} title="Send reminders" detail="Notify expiring members" onClick={sendReminders} /><QuickAction icon={Upload} title="Import members" detail="Add members from a file" onClick={importMembers} /></section><section className="membership-side-card membership-expiries"><div className="membership-side-heading"><h2>Upcoming expiries</h2><button type="button" onClick={() => changeFilter(setStatusFilter, 'expiring')}>View all</button></div>{upcoming.length ? upcoming.map((item) => <div className="expiry-member" key={item.id}><span>{initials(item.name)}</span><strong>{item.name}</strong><em>Expires {daysAway(item.next_payment_due_at)}</em></div>) : <p className="membership-empty-side">No memberships expire in the next 14 days.</p>}</section></aside></div>
  </div><DashboardFooter />
  {actionMenuOpen && actionMenuPosition && (() => { const membership = rows.find((item) => item.id === actionMenuOpen); if (!membership) return null; return createPortal(<div className="membership-action-menu membership-action-menu-fixed dashboard-action-menu-portal" style={actionMenuPosition} onClick={(event) => event.stopPropagation()}><button type="button" onClick={() => { setViewingMembership(membership); setActionMenuOpen(null); setActionMenuPosition(null); setModal('view') }}>View membership</button><button type="button" onClick={() => openEdit(membership)}><Pencil size={14} /> Edit membership</button>{membership.status.key !== 'active' && <button type="button" onClick={() => { markPaid(membership); setActionMenuOpen(null); setActionMenuPosition(null) }}><Check size={14} /> Mark as paid</button>}<button className="is-danger" type="button" onClick={() => deleteMemberships([membership.id])}><Trash2 size={14} /> Delete membership</button></div>, document.body) })()}
  {modal === 'view' && viewingMembership && <MembershipModal title="Membership details" onClose={() => { setModal(null); setViewingMembership(null) }}><div className="membership-view"><div className="membership-view-member"><span>{initials(viewingMembership.name)}</span><div><strong>{viewingMembership.name}</strong><small>{viewingMembership.phone || viewingMembership.email || 'No contact details'}</small></div></div><dl><div><dt>Plan</dt><dd>{viewingMembership.plan}</dd></div><div><dt>Payment</dt><dd><span className={`membership-payment ${viewingMembership.payment.key}`}><i />{viewingMembership.payment.label}</span></dd></div><div><dt>Status</dt><dd><span className={`membership-status ${viewingMembership.status.key}`}><i />{viewingMembership.status.label}</span></dd></div><div><dt>Last payment</dt><dd>{dateLabel(viewingMembership.last_paid_at)}</dd></div><div><dt>Start date</dt><dd>{dateLabel(viewingMembership.started_at)}</dd></div><div><dt>Expiry date</dt><dd>{dateLabel(viewingMembership.next_payment_due_at)}</dd></div></dl><footer><button type="button" className="membership-secondary" onClick={() => { setModal(null); setViewingMembership(null) }}>Close</button><button type="button" className="membership-primary" onClick={() => { setViewingMembership(null); openEdit(viewingMembership) }}><Pencil size={16} /> Edit membership</button></footer></div></MembershipModal>}
  {modal === 'create' && <MembershipModal title="Create membership" onClose={() => setModal(null)}><form onSubmit={createMembership} className="membership-create-form"><div className="membership-create-body" data-lenis-prevent><section className="membership-create-section"><div className="membership-create-section-heading"><h3><span>1</span>Customer details</h3></div><label>Customer *<select value={form.customer_id} onChange={(event) => selectCustomer(event.target.value)}><option value="">Add a new member</option>{customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}</option>)}</select></label><div className="membership-form-grid"><label>Member name *<input required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Full name" /></label><label>Phone number<input value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} placeholder="Phone number" /></label><label>Email<input type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} placeholder="Email address" /></label></div></section><section className="membership-create-section"><div className="membership-create-section-heading"><h3><span>2</span>Membership details</h3></div><div className="membership-form-grid"><label>Start date<input required type="date" value={form.started_at} onChange={(event) => setForm((current) => ({ ...current, started_at: event.target.value }))} /></label><label>Membership plan<select value={form.planId} onChange={(event) => setForm((current) => ({ ...current, planId: event.target.value }))}>{plans.map((plan) => <option value={plan.id} key={plan.id}>{plan.name} · ₹{Number(plan.fee).toLocaleString('en-IN')} / {planDurationLabel(plan)}</option>)}</select></label></div><label className="membership-checkbox"><input type="checkbox" checked={form.paid_monthly} onChange={(event) => setForm((current) => ({ ...current, paid_monthly: event.target.checked }))} />Payment received</label></section></div><footer><button type="button" className="membership-secondary" onClick={() => setModal(null)}>Cancel</button><button className="membership-primary" disabled={saving}>{saving ? 'Creating…' : 'Create membership'}</button></footer></form></MembershipModal>}
  {modal === 'edit' && <MembershipModal title="Edit membership" onClose={() => { setModal(null); setEditingMembership(null) }}><form onSubmit={updateMembership} className="membership-create-form"><div className="membership-create-body" data-lenis-prevent><section className="membership-create-section"><div className="membership-create-section-heading"><h3><span>1</span>Customer details</h3></div><label>Customer *<select value={form.customer_id} onChange={(event) => selectCustomer(event.target.value)}><option value="">Add a new member</option>{customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}</option>)}</select></label><div className="membership-form-grid"><label>Member name *<input required value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} placeholder="Full name" /></label><label>Phone number<input value={form.phone} onChange={(event) => setForm((current) => ({ ...current, phone: event.target.value }))} placeholder="Phone number" /></label><label>Email<input type="email" value={form.email} onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))} placeholder="Email address" /></label></div></section><section className="membership-create-section"><div className="membership-create-section-heading"><h3><span>2</span>Membership details</h3></div><div className="membership-form-grid"><label>Start date<input required type="date" value={form.started_at} onChange={(event) => setForm((current) => ({ ...current, started_at: event.target.value }))} /></label><label>Membership plan<select value={form.planId} onChange={(event) => setForm((current) => ({ ...current, planId: event.target.value }))}>{plans.map((plan) => <option value={plan.id} key={plan.id}>{plan.name} · ₹{Number(plan.fee).toLocaleString('en-IN')} / {planDurationLabel(plan)}</option>)}</select></label></div><label className="membership-checkbox"><input type="checkbox" checked={form.paid_monthly} onChange={(event) => setForm((current) => ({ ...current, paid_monthly: event.target.checked }))} />Payment received</label></section></div><footer><button type="button" className="membership-secondary" onClick={() => { setModal(null); setEditingMembership(null) }}>Cancel</button><button className="membership-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></footer></form></MembershipModal>}
  {modal === 'plans' && <MembershipModal title="Membership plans" onClose={() => setModal(null)}>
    <form className="membership-plan-manager" onSubmit={addPlan}>
      <div className="membership-plan-scroll" data-lenis-prevent>
        {plans.length > 0 && <div className="plan-list">{plans.map((plan) => <article className="plan-item" key={plan.id}><span><Layers3 size={18} /></span><div><strong>{plan.name}</strong><small>₹{Number(plan.fee).toLocaleString('en-IN')} · {planDurationLabel(plan)}</small></div><button type="button" onClick={() => removePlan(plan.id)} aria-label={`Remove ${plan.name}`} title="Remove plan"><Trash2 size={16} /></button></article>)}</div>}
        <section className="add-plan-form"><div className="add-plan-heading"><div><h3>Add a plan</h3><p>Set the fee and membership duration.</p></div></div><div><label>Plan name<input required value={planForm.name} onChange={(event) => setPlanForm((current) => ({ ...current, name: event.target.value }))} placeholder="e.g. Premium" /></label><label>Fee (₹)<input required min="1" type="number" value={planForm.fee} onChange={(event) => setPlanForm((current) => ({ ...current, fee: event.target.value }))} placeholder="1,000" /></label><label>Duration<input required min="1" type="number" value={planForm.months} onChange={(event) => setPlanForm((current) => ({ ...current, months: event.target.value }))} /></label><label>Unit<select value={planForm.durationUnit} onChange={(event) => setPlanForm((current) => ({ ...current, durationUnit: event.target.value }))}><option value="months">Months</option><option value="days">Days</option></select></label></div></section>
      </div>
      <footer className="membership-plan-footer"><button className="membership-primary"><Plus size={16} /> Add plan</button></footer>
    </form>
  </MembershipModal>}
  </section></div></main>
}

function Stat({ icon: Icon, tone, label, value }) { return <article className="membership-stat"><span className={`membership-stat-icon ${tone}`}><Icon size={22} /></span><div><p>{label}</p><strong>{value}</strong><small>{tone === 'green' || tone === 'amber' ? 'Membership overview' : 'Requires attention'}</small></div></article> }
function QuickAction({ icon: Icon, title, detail, featured, onClick }) { return <button type="button" className={`membership-quick-action ${featured ? 'featured' : ''}`} onClick={onClick}><span><Icon size={19} /></span><div><strong>{title}</strong><small>{detail}</small></div><ChevronRight size={18} /></button> }
function MembershipModal({ title, onClose, children }) { return createPortal(<div className="membership-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="membership-modal" role="dialog" aria-modal="true" aria-labelledby="membership-modal-title"><header><div><h2 id="membership-modal-title">{title}</h2><p>Keep your member records organised and up to date.</p></div><button type="button" onClick={onClose} aria-label="Close"><X size={19} /></button></header>{children}</section></div>, document.body) }
function daysAway(value) { const days = Math.max(0, Math.ceil((new Date(`${value}T00:00:00`) - new Date(`${todayKey()}T00:00:00`)) / 86400000)); return days === 0 ? 'today' : `in ${days} day${days === 1 ? '' : 's'}` }
