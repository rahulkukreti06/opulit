import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, Check, ChevronDown, CircleDollarSign, Download, Eye, Mail, MoreHorizontal, Phone, Plus, Search, Trash2, UserRound, Users, X } from 'lucide-react'
import { useAuth } from '../context/useAuth'
import { supabase } from '../lib/supabase'
import DashboardSidebar from './DashboardSidebar'
import DashboardHeader from './DashboardHeader'
import DashboardFooter from './DashboardFooter'
import '../../css/dashboard.css'

const initialForm = { name: '', phone: '', email: '', role: '', salary: '', joined_at: '' }
const roles = ['All roles', 'Manager', 'Sales', 'Inventory', 'Support', 'Operations']
const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`
const date = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not provided'
const initials = (name) => (name || '?').split(' ').filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()

export default function Staff() {
  const { user } = useAuth()
  const [business, setBusiness] = useState(null)
  const [staff, setStaff] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [role, setRole] = useState('All roles')
  const [activeTab, setActiveTab] = useState('all')
  const [modalOpen, setModalOpen] = useState(false)
  const [payrollOpen, setPayrollOpen] = useState(false)
  const [selectedMember, setSelectedMember] = useState(null)
  const [form, setForm] = useState(initialForm)
  const [saving, setSaving] = useState(false)
  const [menuId, setMenuId] = useState(null)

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

  async function addStaff(event) {
    event.preventDefault()
    if (!business) return
    setSaving(true); setError('')
    const values = Object.fromEntries(Object.entries(form).filter(([, value]) => value !== ''))
    const { data, error: insertError } = await supabase.from('staff').insert({ ...values, salary: form.salary ? Number(form.salary) : undefined, business_id: business.id }).select().single()
    if (insertError) setError(insertError.message)
    else { setStaff((current) => [data, ...current]); setForm(initialForm); setModalOpen(false) }
    setSaving(false)
  }

  async function removeStaff(id) {
    setMenuId(null)
    const { error: deleteError } = await supabase.from('staff').delete().eq('id', id)
    if (deleteError) setError(deleteError.message)
    else { setStaff((current) => current.filter((member) => member.id !== id)); setSelectedMember((current) => current?.id === id ? null : current) }
  }

  function exportStaff() {
    const values = [['Name', 'Role', 'Phone', 'Email', 'Salary', 'Joined date'], ...filtered.map((member) => [member.name, member.role || '', member.phone || '', member.email || '', member.salary || '', member.joined_at || ''])]
    const csv = values.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }))
    const link = document.createElement('a'); link.href = url; link.download = 'opulit-staff.csv'; link.click(); URL.revokeObjectURL(url)
  }

  const tabs = [{ id: 'all', label: 'All staff', count: staff.length }, { id: 'active', label: 'Active', count: staff.length }, { id: 'inactive', label: 'Inactive', count: 0 }]

  return <main className="dashboard-page staff-page"><div className="dashboard-workspace"><DashboardSidebar /><section className="dashboard-main"><DashboardHeader />
    <div className="dashboard-content dashboard-content-hero staff-content">
      <header className="staff-heading"><div className="staff-title-wrap"><div><span className="staff-eyebrow">Team workspace</span><h1>Staff Management</h1><p>Add, manage and track your team, salaries and roles.</p></div></div><div className="staff-heading-actions"><button type="button" className="staff-secondary-button" onClick={() => setPayrollOpen(true)}><CalendarDays size={16} /> Payroll</button><button type="button" className="staff-secondary-button" onClick={exportStaff}><Download size={16} /> Export</button><button type="button" className="staff-add-button" onClick={() => setModalOpen(true)}><Plus size={17} /> Add Staff</button></div></header>
      <section className="staff-stats" aria-label="Staff summary"><Stat icon={Users} tone="neutral" value={staff.length} label="Total staff" detail={`${staff.length} active team member${staff.length === 1 ? '' : 's'}`} /><Stat icon={CircleDollarSign} tone="violet" value={money(monthlyPayroll)} label="Monthly payroll" detail="Estimated salary commitment" /><Stat icon={Check} tone="green" value={money(0)} label="Paid this month" detail="No payments recorded yet" /><Stat icon={CalendarDays} tone="red" value={money(monthlyPayroll)} label="Awaiting payment" detail={`${staff.length} payment${staff.length === 1 ? '' : 's'} to review`} /></section>
      <section className="staff-table-card"><div className="staff-panel-heading"><div><h2>Team directory ({staff.length})</h2><p>Track and manage all your staff members.</p></div></div><div className="staff-toolbar"><div className="staff-filters"><label className="staff-filter-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search staff..." /></label><label className="staff-filter-select"><span className="sr-only">Filter by status</span><select value={activeTab} onChange={(event) => setActiveTab(event.target.value)}>{tabs.map((tab) => <option value={tab.id} key={tab.id}>{tab.label} ({tab.count})</option>)}</select><ChevronDown size={15} /></label><label className="staff-filter-select"><span className="sr-only">Filter by role</span><select value={role} onChange={(event) => setRole(event.target.value)}>{[...new Set([...roles, ...staff.map((member) => member.role).filter(Boolean)])].map((item) => <option key={item}>{item}</option>)}</select><ChevronDown size={15} /></label></div></div>
        {error && <p className="staff-error" role="alert">{error}</p>}<div className="staff-table-scroll"><table className="staff-table"><thead><tr><th>Staff member</th><th>Role</th><th>Joined</th><th>Monthly salary</th><th>Payment status</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{loading ? <tr><td colSpan="7" className="staff-empty">Loading staff…</td></tr> : filtered.length === 0 ? <tr><td colSpan="7" className="staff-empty">{activeTab === 'inactive' ? 'No inactive staff members.' : 'No staff members match your filters.'}</td></tr> : filtered.map((member, index) => <tr key={member.id}><td><div className="staff-person"><span className={`staff-person-avatar avatar-${index % 4}`}>{initials(member.name)}</span><div><strong>{member.name}</strong><small>STF-{String(index + 1).padStart(3, '0')}</small></div></div></td><td><span className="staff-role-pill"><UserRound size={14} /> {member.role || 'Team member'}</span></td><td><span className="staff-date"><CalendarDays size={14} /> {date(member.joined_at)}</span></td><td><strong className="staff-salary">{money(member.salary)} <span className="staff-month">/ month</span></strong></td><td><span className="staff-payment pending">Pending<small>This month</small></span></td><td><span className="staff-status"><i /> Active</span></td><td className="staff-row-actions"><button type="button" aria-label={`View ${member.name}`} title="View staff details" onClick={() => setSelectedMember(member)}><Eye size={17} /></button><div className="staff-more"><button type="button" aria-label={`Actions for ${member.name}`} title="More actions" onClick={() => setMenuId(menuId === member.id ? null : member.id)}><MoreHorizontal size={18} /></button>{menuId === member.id && <div className="staff-action-menu"><button type="button" onClick={() => removeStaff(member.id)}><Trash2 size={15} /> Remove staff member</button></div>}</div></td></tr>)}</tbody></table></div></section>
    </div><DashboardFooter />
    {modalOpen && <StaffForm form={form} setForm={setForm} saving={saving} onClose={() => setModalOpen(false)} onSubmit={addStaff} />}
    {payrollOpen && <PayrollModal staff={staff} total={monthlyPayroll} onClose={() => setPayrollOpen(false)} />}
    {selectedMember && <StaffDetails member={selectedMember} onClose={() => setSelectedMember(null)} />}
  </section></div></main>
}

function Stat({ icon: Icon, tone, value, label, detail }) { return <article className={`staff-stat ${tone}`}><span className="staff-stat-icon"><Icon size={20} strokeWidth={2} /></span><div><span className="staff-stat-label">{label}</span><strong>{value}</strong><small>{detail}</small></div><span className="staff-stat-bars" aria-hidden="true"><i /><i /><i /><i /></span></article> }
function StaffForm({ form, setForm, saving, onClose, onSubmit }) { return <div className="staff-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><form className="staff-modal" onSubmit={onSubmit}><header><div><span className="staff-modal-eyebrow">New team member</span><h2>Add staff member</h2><p>Set up a new person on your team.</p></div><button type="button" aria-label="Close" onClick={onClose}><X size={19} /></button></header><div className="staff-form-fields">{Object.entries({ name: 'Full name', role: 'Role', phone: 'Phone number', email: 'Email address', salary: 'Monthly salary', joined_at: 'Join date' }).map(([key, label]) => <label key={key}><span>{label}{key === 'name' && ' *'}</span><input required={key === 'name'} type={key === 'salary' ? 'number' : key === 'joined_at' ? 'date' : key === 'email' ? 'email' : 'text'} min={key === 'salary' ? 0 : undefined} value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} /></label>)}</div><footer><button type="button" className="staff-secondary-button" onClick={onClose}>Cancel</button><button type="submit" className="staff-add-button" disabled={saving}>{saving ? 'Adding…' : 'Add Staff'}</button></footer></form></div> }
function PayrollModal({ staff, total, onClose }) { return <div className="staff-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="staff-modal staff-payroll-modal" role="dialog" aria-modal="true" aria-label="Payroll overview"><header><div><span className="staff-modal-eyebrow">Current month</span><h2>Payroll overview</h2><p>Review the salary commitment for your active team.</p></div><button type="button" aria-label="Close" onClick={onClose}><X size={19} /></button></header><div className="staff-payroll-summary"><span>Total to pay</span><strong>{money(total)}</strong><small>{staff.length} active staff member{staff.length === 1 ? '' : 's'} · all payments pending</small></div><div className="staff-payroll-list">{staff.length ? staff.map((member) => <div key={member.id}><span className="staff-person-avatar">{initials(member.name)}</span><p><strong>{member.name}</strong><small>{member.role || 'Team member'}</small></p><b>{money(member.salary)}</b></div>) : <p className="staff-empty">Add staff members to begin preparing payroll.</p>}</div><footer><button type="button" className="staff-add-button" onClick={onClose}>Done</button></footer></section></div> }
function StaffDetails({ member, onClose }) { return <div className="staff-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="staff-modal staff-detail-modal" role="dialog" aria-modal="true" aria-label={`${member.name} details`}><header><div className="staff-detail-title"><span className="staff-person-avatar">{initials(member.name)}</span><div><span className="staff-modal-eyebrow">Staff profile</span><h2>{member.name}</h2><p>{member.role || 'Team member'}</p></div></div><button type="button" aria-label="Close" onClick={onClose}><X size={19} /></button></header><div className="staff-detail-grid"><Detail icon={Mail} label="Email" value={member.email || 'Not provided'} /><Detail icon={Phone} label="Phone" value={member.phone || 'Not provided'} /><Detail icon={CalendarDays} label="Joined" value={date(member.joined_at)} /><Detail icon={CircleDollarSign} label="Monthly salary" value={money(member.salary)} /></div><footer><button type="button" className="staff-add-button" onClick={onClose}>Close</button></footer></section></div> }
function Detail({ icon: Icon, label, value }) { return <div><span><Icon size={15} /> {label}</span><strong>{value}</strong></div> }
