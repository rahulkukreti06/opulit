import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, CircleDollarSign, Users, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from '../lib/supabase'
import ReportsSkeleton from './ReportsSkeleton'

const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const colors = ['#006b3e', '#08a655', '#45c87a', '#79d99b', '#b3e9c4', '#538d6d']
const presets = [['7D', 7], ['30D', 30], ['3M', 90], ['12M', 365]]
const localMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` }
const monthLabel = value => new Date(`${value}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })
const dateLabel = value => value.length === 7 ? monthLabel(value) : new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const dayKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const axisMoney = value => value >= 10000000 ? `₹${(value / 10000000).toFixed(value % 10000000 ? 1 : 0)}Cr` : value >= 100000 ? `₹${(value / 100000).toFixed(value % 100000 ? 1 : 0)}L` : value >= 1000 ? `₹${(value / 1000).toFixed(value % 1000 ? 1 : 0)}k` : `₹${value}`

function PayrollTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return <div className="reports-chart-tooltip"><strong>{dateLabel(label)}</strong><div><span><i style={{ background: '#15803d' }}/>Paid</span><b>{money(payload[0].value)}</b></div></div>
}

async function fetchAll(query) {
  const rows = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await query().range(offset, offset + 999)
    if (error) throw error
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

export default function EmployeesReport({ businessId, range, preset, selectPreset }) {
  const [state, setState] = useState({ loading: true, staff: [], payments: [], error: '' })
  useEffect(() => {
    let active = true
    Promise.all([
      fetchAll(() => supabase.from('staff').select('id,name,role,salary,joined_at').eq('business_id', businessId).order('id')),
      fetchAll(() => supabase.from('staff_payments').select('id,staff_id,staff_name,payroll_month,amount,paid_at,method').eq('business_id', businessId).order('paid_at').order('id')),
    ]).then(([staff, payments]) => { if (active) setState({ loading: false, staff, payments, error: '' }) }).catch(error => { if (active) setState({ loading: false, staff: [], payments: [], error: error.message }) })
    return () => { active = false }
  }, [businessId])

  const report = useMemo(() => {
    const month = localMonth(), roles = new Map(), paidByStaff = new Map(), totals = new Map(), methods = new Map()
    const start = new Date(`${range.from}T00:00:00`), end = new Date(`${range.to}T00:00:00`)
    const days = Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000) + 1
    const daily = days <= 31
    const payments = state.payments.filter(p => p.paid_at >= range.from && p.paid_at <= range.to)
    state.staff.forEach(member => { const role = member.role?.trim() || 'Unspecified'; roles.set(role, (roles.get(role) || 0) + 1) })
    state.payments.filter(p => p.staff_id && p.payroll_month?.slice(0, 7) === month).forEach(p => paidByStaff.set(p.staff_id, (paidByStaff.get(p.staff_id) || 0) + Number(p.amount)))
    payments.forEach(p => { const key = daily ? p.paid_at : p.paid_at.slice(0, 7); totals.set(key, (totals.get(key) || 0) + Number(p.amount)); methods.set(p.method || 'Other', (methods.get(p.method || 'Other') || 0) + Number(p.amount)) })
    const timeline = []
    if (daily) {
      const date = new Date(start)
      while (date <= end) { const key = dayKey(date); timeline.push({ date: key, amount: totals.get(key) || 0 }); date.setDate(date.getDate() + 1) }
    } else {
      const date = new Date(start.getFullYear(), start.getMonth(), 1)
      while (date <= end) { const key = dayKey(date).slice(0, 7); timeline.push({ date: key, amount: totals.get(key) || 0 }); date.setMonth(date.getMonth() + 1) }
    }
    const members = state.staff.map(member => { const paid = paidByStaff.get(member.id) || 0; return { ...member, paid, remaining: Math.max(0, Number(member.salary || 0) - paid) } })
    return { members, roles: [...roles].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value), timeline, daily, methods: [...methods].map(([name, amount]) => ({ name, amount })), payroll: members.reduce((sum, m) => sum + Number(m.salary || 0), 0), remaining: members.reduce((sum, m) => sum + m.remaining, 0), periodPaid: payments.reduce((sum, p) => sum + Number(p.amount), 0), payments: [...payments].sort((a, b) => b.paid_at.localeCompare(a.paid_at)) }
  }, [state.staff, state.payments, range])

  if (state.loading) return <ReportsSkeleton label="Loading employee report" />
  if (state.error) return <p role="alert" className="reports-error">Could not load employee report: {state.error}</p>
  const cards = [[Users, 'Total staff', state.staff.length, 'Current team'], [Wallet, 'Monthly payroll', money(report.payroll), 'Current salaries'], [CircleDollarSign, 'Paid in period', money(report.periodPaid), 'By payment date'], [CalendarDays, 'Awaiting payment', money(report.remaining), 'Current payroll month']]
  return <div className="employees-report"><div className="reports-metrics">{cards.map(([Icon, label, value, description]) => <article className="reports-metric" key={label}><div className="reports-metric-label"><span className="reports-icon"><Icon size={18}/></span>{label}</div><strong>{value}</strong><div className="reports-metric-bottom"><small>{description}</small></div></article>)}</div>
    <div className="reports-grid"><section className="reports-panel"><div className="reports-panel-heading"><div><h2>Payroll payments</h2><p>Payments by {report.daily ? 'day' : 'month'} in the selected period</p></div><div className="reports-range" aria-label="Payroll report period">{presets.map(([label, days]) => <button type="button" key={label} className={preset === label ? 'active' : ''} aria-pressed={preset === label} onClick={() => selectPreset(label, days)}>{label}</button>)}</div></div>{report.timeline.length ? <div className="reports-chart-area"><ResponsiveContainer width="100%" height="100%"><BarChart data={report.timeline} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}><CartesianGrid vertical={false} stroke="#e9eeea" strokeDasharray="3 4"/><XAxis dataKey="date" tickFormatter={value => value.length === 7 ? monthLabel(value) : new Date(`${value}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} minTickGap={12} tick={{ fontSize: 11, fill: '#7a8380' }} axisLine={false} tickLine={false} tickMargin={10}/><YAxis width={58} tickFormatter={axisMoney} tick={{ fontSize: 11, fill: '#7a8380' }} axisLine={false} tickLine={false}/><Tooltip content={<PayrollTooltip/>} cursor={{ fill: '#f1f7f2' }}/><Bar dataKey="amount" name="Paid" fill="#15803d" maxBarSize={48} radius={[6, 6, 0, 0]}/></BarChart></ResponsiveContainer></div> : <div className="reports-empty"><p>No payments recorded in this period.</p></div>}</section>
    <section className="reports-panel"><h2>Staff by role</h2><p>Current team composition</p>{report.roles.length ? <div className="reports-breakdown"><div className="reports-donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={report.roles} dataKey="value" nameKey="name" innerRadius="65%" outerRadius="90%">{report.roles.map((row, i) => <Cell key={row.name} fill={colors[i % colors.length]}/>)}</Pie><Tooltip/></PieChart></ResponsiveContainer><div><strong>{state.staff.length}</strong><small>Staff</small></div></div><ul>{report.roles.map((row, i) => <li key={row.name}><i style={{ background: colors[i % colors.length] }}/><span className="reports-category-name">{row.name}</span><b>{row.value}</b></li>)}</ul></div> : <div className="reports-empty"><p>Add staff to see roles.</p></div>}</section></div>
    <section className="reports-panel"><div className="reports-panel-heading"><div><h2>Current payroll overview</h2><p>Salary and payments for the current payroll month</p></div><Link className="inventory-report-link" to="/dashboard/staff">Manage staff</Link></div>{report.members.length ? <div className="inventory-report-table-wrap"><table className="inventory-report-table"><thead><tr><th>Staff member</th><th>Role</th><th>Joined</th><th>Monthly salary</th><th>Paid</th><th>Remaining</th></tr></thead><tbody>{report.members.map(m => <tr key={m.id}><td>{m.name}</td><td>{m.role || 'Unspecified'}</td><td>{m.joined_at || 'Not provided'}</td><td>{money(m.salary)}</td><td>{money(m.paid)}</td><td>{money(m.remaining)}</td></tr>)}</tbody></table></div> : <div className="reports-empty"><p>No staff members added yet.</p></div>}</section>
    <div className="reports-grid reports-lower"><section className="reports-panel"><h2>Recent payments</h2><p>Recorded in the selected period</p>{report.payments.length ? <div className="inventory-report-table-wrap"><table className="inventory-report-table"><thead><tr><th>Staff member</th><th>Paid on</th><th>Payroll month</th><th>Method</th><th>Amount</th></tr></thead><tbody>{report.payments.slice(0, 10).map(p => <tr key={p.id}><td>{p.staff_name}</td><td>{p.paid_at}</td><td>{p.payroll_month.slice(0, 7)}</td><td>{p.method}</td><td>{money(p.amount)}</td></tr>)}</tbody></table></div> : <div className="reports-empty"><p>No payments recorded in this period.</p></div>}</section><section className="reports-panel"><h2>Payment methods</h2><p>Amounts paid in the selected period</p>{report.methods.length ? <div className="customer-report-insights">{report.methods.map(method => <div key={method.name}><span><strong>{method.name}</strong></span><b>{money(method.amount)}</b></div>)}</div> : <div className="reports-empty"><p>Payment methods will appear when payments are recorded.</p></div>}</section></div><p className="reports-period reports-period-footer">Current payroll uses current staff and salaries. Remaining balances use payments assigned to the current payroll month, regardless of payment date. Period totals include payments to former staff and are based on payment date.</p></div>
}
