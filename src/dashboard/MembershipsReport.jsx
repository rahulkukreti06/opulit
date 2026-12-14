import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, IndianRupee, UserCheck, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from '../lib/supabase'
import ReportsSkeleton from './ReportsSkeleton'

const COLORS = ['#15803d', '#e09f2e', '#d45d5d', '#9aa39e']
const PRESETS = [['7D', 7], ['30D', 30], ['3M', 90], ['12M', 365]]
const money = value => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const asDate = value => new Date(`${value}T00:00:00`)
const addDays = (value, days) => { const next = new Date(value); next.setDate(next.getDate() + days); return next }
const key = value => `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
const label = value => value ? asDate(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not set'

async function fetchAll(query) {
  const rows = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await query().range(offset, offset + 999)
    if (error) throw error
    rows.push(...data)
    if (data.length < 1000) return rows
  }
}

function status(member, today) {
  if (!member.next_payment_due_at) return 'No renewal date'
  const due = asDate(member.next_payment_due_at)
  if (due < today) return 'Expired'
  return due <= addDays(today, 7) ? 'Expiring soon' : 'Active'
}

export default function MembershipsReport({ businessId, range, preset, selectPreset }) {
  const [state, setState] = useState({ loading: true, members: [], error: '' })
  useEffect(() => {
    let alive = true
    fetchAll(() => supabase.from('memberships').select('id,name,started_at,monthly_fee,paid_monthly,next_payment_due_at,created_at').eq('business_id', businessId).order('created_at').order('id'))
      .then(members => alive && setState({ loading: false, members, error: '' }))
      .catch(error => alive && setState({ loading: false, members: [], error: error.message }))
    return () => { alive = false }
  }, [businessId])

  const report = useMemo(() => {
    const today = asDate(key(new Date())), start = asDate(range.from), end = addDays(asDate(range.to), 1)
    const members = state.members.map(member => ({ ...member, status: status(member, today) }))
    const current = members.filter(member => new Date(member.created_at) < end)
    const created = current.filter(member => new Date(member.created_at) >= start)
    const statuses = ['Active', 'Expiring soon', 'Expired', 'No renewal date'].map(name => ({ name, value: current.filter(member => member.status === name).length })).filter(row => row.value)
    const payments = [{ name: 'Paid', value: current.filter(member => member.paid_monthly).length }, { name: 'Unpaid', value: current.filter(member => !member.paid_monthly).length }].filter(row => row.value)
    const timeline = []
    for (let date = new Date(start); date < end; date = addDays(date, 1)) { const dateKey = key(date); timeline.push({ date: dateKey, members: created.filter(member => key(new Date(member.created_at)) === dateKey).length }) }
    const upcoming = members.filter(member => member.next_payment_due_at && asDate(member.next_payment_due_at) >= today).sort((a, b) => a.next_payment_due_at.localeCompare(b.next_payment_due_at))
    return { current, statuses, payments, timeline, upcoming, active: current.filter(member => member.status === 'Active').length, expiring: current.filter(member => member.status === 'Expiring soon').length, recurring: current.filter(member => member.status !== 'Expired').reduce((sum, member) => sum + Number(member.monthly_fee || 0), 0) }
  }, [state.members, range])

  if (state.loading) return <ReportsSkeleton label="Loading membership report" />
  if (state.error) return <p role="alert" className="reports-error">Could not load membership report: {state.error}</p>
  if (!state.members.length) return <div className="reports-empty"><Users size={24}/><p>Membership reports will appear once members are added.</p></div>
  const cards = [[Users, 'Total members', report.current.length, 'At period end'], [UserCheck, 'Active members', report.active, 'Renewal date is current'], [CalendarDays, 'Expiring soon', report.expiring, 'Due within 7 days'], [IndianRupee, 'Monthly value', money(report.recurring), 'Current membership fees']]
  const breakdown = (data, center, unit, palette = COLORS) => <div className="reports-breakdown"><div className="reports-donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={data} dataKey="value" nameKey="name" innerRadius="65%" outerRadius="90%">{data.map((row, index) => <Cell key={row.name} fill={palette[index % palette.length]}/>)}</Pie></PieChart></ResponsiveContainer><div><strong>{center}</strong><small>{unit}</small></div></div><ul>{data.map((row, index) => <li key={row.name}><i style={{ background: palette[index % palette.length] }}/><span className="reports-category-name">{row.name}</span><b>{row.value}</b></li>)}</ul></div>
  return <div className="memberships-report"><div className="reports-metrics">{cards.map(([Icon, name, value, detail]) => <article className="reports-metric" key={name}><div className="reports-metric-label"><span className="reports-icon"><Icon size={18}/></span>{name}</div><strong>{value}</strong><div className="reports-metric-bottom"><small>{detail}</small></div></article>)}</div>
    <div className="reports-grid"><section className="reports-panel"><div className="reports-panel-heading"><div><h2>Member growth</h2><p>New memberships created in the selected period</p></div><div className="reports-range">{PRESETS.map(([name, days]) => <button type="button" key={name} className={preset === name ? 'active' : ''} onClick={() => selectPreset(name, days)}>{name}</button>)}</div></div><div className="reports-chart-area"><ResponsiveContainer width="100%" height="100%"><AreaChart data={report.timeline} margin={{ top: 5, right: 8, bottom: 0, left: -10 }}><CartesianGrid vertical={false} stroke="#f0eeeb"/><XAxis dataKey="date" tickFormatter={value => asDate(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} minTickGap={30} tick={{ fontSize: 11 }}/><YAxis allowDecimals={false} width={40} tick={{ fontSize: 11 }}/><Tooltip/><Area type="monotone" dataKey="members" name="New members" stroke="#15803d" fill="#e8f5ea" strokeWidth={2} dot={false}/></AreaChart></ResponsiveContainer></div></section><section className="reports-panel"><h2>Membership health</h2><p>Current renewal status</p>{breakdown(report.statuses, report.current.length, 'Members')}</section></div>
    <div className="reports-grid reports-lower"><section className="reports-panel"><div className="reports-panel-heading"><div><h2>Upcoming renewals</h2><p>Next scheduled membership payment dates</p></div><Link className="inventory-report-link" to="/dashboard/memberships">Manage memberships</Link></div>{report.upcoming.length ? <div className="inventory-report-table-wrap"><table className="inventory-report-table"><thead><tr><th>Member</th><th>Renewal date</th><th>Fee</th><th>Payment</th></tr></thead><tbody>{report.upcoming.slice(0, 10).map(member => <tr key={member.id}><td>{member.name}</td><td>{label(member.next_payment_due_at)}</td><td>{money(member.monthly_fee)}</td><td>{member.paid_monthly ? 'Paid' : 'Unpaid'}</td></tr>)}</tbody></table></div> : <div className="reports-empty"><p>No upcoming renewal dates have been set.</p></div>}</section><section className="reports-panel"><h2>Payment status</h2><p>Current member payment records</p>{breakdown(report.payments, report.current.length, 'Members', ['#15803d', '#d45d5d'])}</section></div>
    <p className="reports-period reports-period-footer">“Expiring soon” means a membership renewal is due within seven days. Members with no renewal date are shown separately.</p></div>
}
