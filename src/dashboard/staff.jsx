import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { CalendarDays, Check, ChevronDown, ChevronLeft, CircleDollarSign, Mail, MoreHorizontal, Pencil, Phone, Plus, Search, Trash2, UserRound, Users, X } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import DashboardSidebar from './DashboardSidebar'
import DashboardHeader from './DashboardHeader'
import DashboardFooter from './DashboardFooter'
import StaffPayroll from './StaffPayroll'
import '../../css/dashboard.css'

const initialForm = { name: '', phone: '', email: '', role: '', salary: '', joined_at: '' }
const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`
const date = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not provided'
const initials = (name) => (name || '?').split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
const localDate = () => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}` }

const staffPageCache = new Map()

export default function Staff() {
  const { user } = useAuth()
  const cached = staffPageCache.get(user.id)
  const [business, setBusiness] = useState(() => cached?.business ?? null)
  const [staff, setStaff] = useState(() => cached?.staff ?? [])
  const [loading, setLoading] = useState(() => !cached)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('All roles')
  const [activeTab, setActiveTab] = useState('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [payrollOpen, setPayrollOpen] = useState(false)
  const [selectedMember, setSelectedMember] = useState(null)
  const [form, setForm] = useState(initialForm)
  const [editingMember, setEditingMember] = useState(null)
  const [saving, setSaving] = useState(false)
  const [menuId, setMenuId] = useState(null)
  const [menuPosition, setMenuPosition] = useState(null)
  const [payments, setPayments] = useState(() => cached?.payments ?? [])
  const [paymentsError, setPaymentsError] = useState('')
  const [paymentsLoading, setPaymentsLoading] = useState(() => !cached)
  const [payrollMonth, setPayrollMonth] = useState(() => localDate().slice(0, 7))

  useEffect(() => {
    if (business && !loading && !paymentsLoading && !error && !paymentsError) staffPageCache.set(user.id, { business, staff, payments })
  }, [user.id, business, staff, payments, loading, paymentsLoading, error, paymentsError])

  useEffect(() => {
    if (!menuId) return
    function closeOnOutside(event) {
      if (!event.target.closest('.staff-more, .inventory-action-menu')) setMenuId(null)
    }
    function closeMenu() { setMenuId(null) }
    document.addEventListener('mousedown', closeOnOutside)
    window.addEventListener('scroll', closeMenu, true)
    window.addEventListener('resize', closeMenu)
    return () => {
      document.removeEventListener('mousedown', closeOnOutside)
      window.removeEventListener('scroll', closeMenu, true)
      window.removeEventListener('resize', closeMenu)
    }
  }, [menuId])

  function toggleMenu(event, id) {
    if (menuId === id) { setMenuId(null); return }
    const bounds = event.currentTarget.getBoundingClientRect()
    const menuWidth = 150
    const menuHeight = 92
    setMenuPosition({ left: Math.max(8, Math.min(bounds.right - menuWidth, window.innerWidth - menuWidth - 8)), top: bounds.bottom + menuHeight > window.innerHeight - 8 ? Math.max(8, bounds.top - menuHeight - 4) : bounds.bottom + 4 })
    setMenuId(id)
  }

  useEffect(() => {
    let active = true
    async function loadStaff() {
      const { data: businesses, error: businessError } = await supabase.from('businesses').select('id').eq('owner_id', user.id).order('created_at', { ascending: true }).limit(1)
      if (businessError || !businesses?.[0]) {
        if (active) { setError(businessError?.message || 'Create your business from the dashboard first.'); setLoading(false) }
        return
      }
      const currentBusiness = businesses[0]
      const { data, error: staffError } = await supabase.from('staff').select('*').eq('business_id', currentBusiness.id).order('created_at', { ascending: false })
      if (active) { setBusiness(currentBusiness); setStaff(data || []); setError(staffError?.message || ''); setLoading(false) }
      const { data: paymentRows, error: paymentError } = await supabase.from('staff_payments').select('*').eq('business_id', currentBusiness.id).order('paid_at', { ascending: false })
      if (active) { setPayments(paymentRows || []); setPaymentsError(paymentError?.message || ''); setPaymentsLoading(false) }
    }
    loadStaff()
    return () => { active = false }
  }, [user.id])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return staff.filter((member) => {
      const matchesSearch = !term || [member.name, member.role, member.phone, member.email].some((value) => value?.toLowerCase().includes(term))
      const matchesStatus = activeTab !== 'inactive'
      return matchesSearch && matchesStatus && (role === 'All roles' || member.role?.toLowerCase() === role.toLowerCase())
    })
  }, [staff, search, role, activeTab])
  const monthlyPayroll = staff.reduce((total, member) => total + Number(member.salary || 0), 0)
  const currentMonth = localDate().slice(0, 7)
  const paidFor = (id, month) => payments.filter((payment) => payment.staff_id === id && payment.payroll_month.slice(0, 7) === month).reduce((sum, payment) => sum + Number(payment.amount), 0)
  const currentPaid = payments.filter((payment) => payment.payroll_month.slice(0, 7) === currentMonth).reduce((sum, payment) => sum + Number(payment.amount), 0)
  const currentRemaining = staff.reduce((sum, member) => sum + Math.max(0, Number(member.salary || 0) - paidFor(member.id, currentMonth)), 0)
  const payrollAvailable = !paymentsLoading && !paymentsError

  function openStaffForm(member = null) {
    setEditingMember(member)
    setForm(member ? Object.fromEntries(Object.keys(initialForm).map((key) => [key, member[key] ?? ''])) : initialForm)
    setError('')
    setMenuId(null)
    setModalOpen(true)
  }

  async function addStaff(event) {
    event.preventDefault()
    if (!business) return
    setSaving(true); setError('')
    const values = Object.fromEntries(Object.entries(form).map(([key, value]) => [key, value === '' ? null : key === 'salary' ? Number(value) : value]))
    const query = editingMember
      ? supabase.from('staff').update(values).eq('id', editingMember.id).eq('business_id', business.id)
      : supabase.from('staff').insert({ ...values, business_id: business.id })
    const { data, error: insertError } = await query.select().single()
    if (insertError) {
      const staffLimitReached = insertError.code === '23514' && insertError.message?.includes('max_employees')
      setError(staffLimitReached ? 'staff_limit_reached' : insertError.message)
    }
    else { setStaff((current) => editingMember ? current.map((member) => member.id === data.id ? data : member) : [data, ...current]); setForm(initialForm); setEditingMember(null); setModalOpen(false) }
    setSaving(false)
  }

  async function removeStaff(id) {
    setMenuId(null)
    const { error: deleteError } = await supabase.from('staff').delete().eq('id', id)
    if (deleteError) setError(deleteError.message)
    else { setStaff((current) => current.filter((member) => member.id !== id)); setSelectedMember((current) => current?.id === id ? null : current) }
  }


  const tabs = [{ id: 'all', label: 'All staff', count: staff.length }, { id: 'active', label: 'Active', count: staff.length }, { id: 'inactive', label: 'Inactive', count: 0 }]

  return <main className="dashboard-page staff-page"><div className="dashboard-workspace"><DashboardSidebar /><section className="dashboard-main"><DashboardHeader />
    <div className="dashboard-content dashboard-content-hero staff-content">
      <header className="staff-heading"><div className="staff-title-wrap"><div><h1>Staff Management</h1><p>Add, manage and track your team, salaries and roles.</p></div></div><div className="staff-heading-actions"><button type="button" className="staff-secondary-button" onClick={() => setPayrollOpen(true)}><CalendarDays size={16} /> Payroll</button><button type="button" className="staff-add-button" onClick={() => openStaffForm()}><Plus size={16} /> Add Staff</button></div></header>
      <section className="staff-stats" aria-label="Staff summary"><Stat icon={Users} tone="neutral" value={staff.length} label="Total staff" detail={`${staff.length} active team member${staff.length === 1 ? '' : 's'}`} /><Stat icon={CircleDollarSign} tone="violet" value={money(monthlyPayroll)} label="Monthly payroll" detail="Estimated salary commitment" /><Stat icon={Check} tone="green" value={payrollAvailable ? money(currentPaid) : "—"} label="Paid this month" detail="Payments recorded for this month" /><Stat icon={CalendarDays} tone="red" value={payrollAvailable ? money(currentRemaining) : "—"} label="Awaiting payment" detail="Remaining for current staff" /></section>
      <div className={`staff-directory-layout ${selectedMember ? 'has-detail' : ''}`}><section className="staff-table-card"><div className="staff-panel-heading"><div><h2>Team directory ({staff.length})</h2><p>Track and manage all your staff members.</p></div></div><div className="staff-toolbar"><div className="staff-filters"><label className="staff-filter-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search staff..." /></label><label className="staff-filter-select"><span className="sr-only">Filter by status</span><select value={activeTab} onChange={(event) => setActiveTab(event.target.value)}>{tabs.map((tab) => <option value={tab.id} key={tab.id}>{tab.label} ({tab.count})</option>)}</select><ChevronDown size={15} /></label><label className="staff-filter-select"><span className="sr-only">Filter by role</span><select value={role} onChange={(event) => setRole(event.target.value)}>{['All roles', ...new Set(staff.map((member) => member.role?.trim()).filter(Boolean))].map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={15} /></label></div></div>
        {error && <p className="staff-error" role="alert">{error}</p>}<div className="staff-table-scroll" data-lenis-prevent><table className="staff-table"><thead><tr><th>Staff member</th><th>Role</th><th>Joined</th><th>Monthly salary</th><th>Payment status</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{loading ? <tr><td colSpan="7" className="staff-empty">Loading staff…</td></tr> : filtered.length === 0 ? <tr><td colSpan="7" className="staff-empty">{activeTab === 'inactive' ? 'No inactive staff members.' : 'No staff members match your filters.'}</td></tr> : filtered.map((member, index) => <tr key={member.id} className={selectedMember?.id === member.id ? 'is-selected' : ''} onClick={() => setSelectedMember(member)}><td><div className="staff-person"><span className={`staff-person-avatar avatar-${index % 4}`}>{initials(member.name)}</span><div><button type="button" className="staff-person-link" onClick={() => setSelectedMember(member)}>{member.name}</button><small>{member.email || 'Staff profile'}</small><small className="staff-mobile-role">{member.role || 'Team member'}</small></div></div></td><td><span className="staff-role-pill"><UserRound size={14} /> {member.role || 'Team member'}</span></td><td><span className="staff-date"><CalendarDays size={14} /> {date(member.joined_at)}</span></td><td><strong className="staff-salary">{money(member.salary)} <span className="staff-month">/ month</span></strong></td><td><span className={`staff-payment ${!payrollAvailable ? 'unknown' : paidFor(member.id, currentMonth) <= 0 ? 'pending' : paidFor(member.id, currentMonth) >= Number(member.salary || 0) ? 'paid' : 'partial'}`}>{!payrollAvailable ? 'Unavailable' : paidFor(member.id, currentMonth) <= 0 ? 'Pending' : paidFor(member.id, currentMonth) >= Number(member.salary || 0) ? 'Paid' : 'Partially paid'}<small>{payrollAvailable ? `${money(paidFor(member.id, currentMonth))} paid` : 'Payroll unavailable'}</small></span></td><td><span className="staff-status"><i /> Active</span></td><td className="staff-row-actions" onClick={(event) => event.stopPropagation()}><div className="staff-more"><button type="button" aria-label={`Actions for ${member.name}`} title="More actions" aria-expanded={menuId === member.id} onClick={(event) => toggleMenu(event, member.id)}><MoreHorizontal size={18} /></button></div></td></tr>)}</tbody></table></div>{selectedMember && <div className="staff-directory-footer">Showing {filtered.length} of {staff.length} staff members</div>}</section>
    {selectedMember && <StaffDetails key={selectedMember.id} member={selectedMember} payments={payments.filter((payment) => payment.staff_id === selectedMember.id)} unavailable={paymentsLoading ? 'Loading payments…' : paymentsError} onClose={() => setSelectedMember(null)} />}
      </div>
    </div><DashboardFooter />
    {menuId && menuPosition && createPortal(<div className="inventory-action-menu inventory-action-menu-fixed staff-action-menu-portal" style={menuPosition}><button type="button" onClick={() => openStaffForm(staff.find((member) => member.id === menuId))}><Pencil size={14} strokeWidth={2} /> Edit</button><button type="button" onClick={() => removeStaff(menuId)}><Trash2 size={14} strokeWidth={2} /> Delete</button></div>, document.body)}
    {modalOpen && <StaffForm editing={Boolean(editingMember)} error={error} form={form} setForm={setForm} saving={saving} onClose={() => setModalOpen(false)} onSubmit={addStaff} />}
    {payrollOpen && <StaffPayroll business={business} staff={staff} payments={payments} month={payrollMonth} setMonth={setPayrollMonth} onRecorded={(payment) => setPayments((current) => [payment, ...current])} unavailable={paymentsLoading ? "Loading payments…" : paymentsError} onClose={() => setPayrollOpen(false)} />}
  </section></div></main>
}

function Stat({ icon: Icon, tone, value, label, detail }) { return <article className={`staff-stat ${tone}`}><span className="staff-stat-icon"><Icon size={20} strokeWidth={2} /></span><div><span className="staff-stat-label">{label}</span><strong>{value}</strong><small>{detail}</small></div><span className="staff-stat-bars" aria-hidden="true"><i /><i /><i /><i /></span></article> }
function StaffForm({ editing, error, form, setForm, saving, onClose, onSubmit }) { return createPortal(<div className="staff-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className="staff-modal" onSubmit={onSubmit}><header><div><span className="staff-modal-eyebrow">{editing ? 'Staff profile' : 'New team member'}</span><h2>{editing ? 'Edit staff member' : 'Add staff member'}</h2><p>{editing ? 'Update your team member’s details.' : 'Set up a new person on your team.'}</p></div><button type="button" aria-label="Close" onClick={onClose}><X size={19} /></button></header><div className="staff-form-fields" data-lenis-prevent tabIndex={0}>{Object.entries({ name: 'Full name', role: 'Role', phone: 'Phone number', email: 'Email address', salary: 'Monthly salary', joined_at: 'Join date' }).map(([key, label]) => <label key={key}><span>{label}{key === 'name' && ' *'}</span><input required={key === 'name'} type={key === 'salary' ? 'number' : key === 'joined_at' ? 'date' : key === 'email' ? 'email' : 'text'} min={key === 'salary' ? 0 : undefined} value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} /></label>)}</div>{error === 'staff_limit_reached' ? <div className="staff-error" role="alert"><p>Your Professional plan includes up to 3 staff members.</p><Link to="/pricing">Upgrade to Enterprise to add more staff</Link></div> : error && <p className="staff-error" role="alert">{error}</p>}<footer><button type="button" className="staff-secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="staff-add-button" disabled={saving}>{saving ? 'Saving…' : editing ? 'Save changes' : 'Add Staff'}</button></footer></form></div>, document.body) }
function StaffDetails({ member, payments, unavailable, onClose }) {
  const [showAll, setShowAll] = useState(false)
  const [mobile, setMobile] = useState(() => window.matchMedia('(max-width: 700px)').matches)
  useEffect(() => {
    const query = window.matchMedia('(max-width: 700px)')
    const update = (event) => setMobile(event.matches)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [])
  const orderedPayments = [...payments].sort((a, b) => b.paid_at.localeCompare(a.paid_at))
  const totalPaid = payments.reduce((sum, payment) => sum + Number(payment.amount || 0), 0)
  const content = <><aside className="staff-side-panel staff-profile-panel" aria-label={`${member.name} details`} data-lenis-prevent><button type="button" className="staff-profile-back" onClick={onClose}><ChevronLeft size={18} /> Back to staff</button>
    <div className="staff-profile-heading"><span className="staff-profile-avatar">{initials(member.name)}</span><div><h2>{member.name}</h2><span className="customer-status active">Active</span><p>{member.role || 'Team member'}</p></div><button type="button" className="staff-profile-close" aria-label="Close staff profile" onClick={onClose}><X size={18} /></button></div>
    <div className="staff-profile-tab">Overview</div>
    <div className="staff-profile-contact"><p><Phone size={15} /> {member.phone || 'Phone not provided'}</p><p><Mail size={15} /> {member.email || 'Email not provided'}</p><p><UserRound size={15} /> {member.role || 'Role not provided'}</p><p><CalendarDays size={15} /> Joined {date(member.joined_at)}</p></div>
    <div className="staff-profile-summary"><div><strong>{money(member.salary)}</strong><span>Monthly salary</span></div><div><strong>{unavailable ? '—' : money(totalPaid)}</strong><span>Total paid</span></div><div><strong>{unavailable ? '—' : payments.length}</strong><span>Payments</span></div></div>
    <div className="staff-detail-history"><div className="staff-detail-history-heading"><h3>Payment history</h3>{!unavailable && orderedPayments.length > 0 && <button type="button" onClick={() => setShowAll(true)}>View all →</button>}</div>{unavailable ? <p role="status">{unavailable === 'Loading payments…' ? unavailable : 'Payment history is unavailable.'}</p> : orderedPayments.length ? orderedPayments.slice(0, 2).map((payment) => <StaffPaymentRow key={payment.id} payment={payment} />) : <p>No payments recorded yet.</p>}</div>
  </aside>{showAll && <div className="dashboard-activity-backdrop staff-history-backdrop" onMouseDown={(event) => event.target === event.currentTarget && setShowAll(false)}><section className="dashboard-activity-modal" role="dialog" aria-modal="true" aria-labelledby="staff-history-title"><header className="dashboard-activity-modal-header"><div><h2 id="staff-history-title">Payment history</h2><p>All payments for {member.name}</p></div><button type="button" className="dashboard-activity-modal-close" aria-label="Close payment history" onClick={() => setShowAll(false)}><X size={19} /></button></header><div className="dashboard-activity-modal-body" data-lenis-prevent tabIndex={0}>{orderedPayments.map((payment) => <StaffPaymentRow key={payment.id} payment={payment} />)}</div></section></div>}</>
  return mobile ? createPortal(content, document.body) : content
}
function StaffPaymentRow({ payment }) { return <div className="staff-detail-payment"><div><strong>{date(payment.paid_at)}</strong><small>For {date(payment.payroll_month)} · {payment.method || 'Method not specified'}</small>{payment.note && <small>{payment.note}</small>}</div><b>{money(payment.amount)}</b></div> }
