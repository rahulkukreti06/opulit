import { useEffect, useMemo, useState } from 'react'
import { BarChart3, IndianRupee, Repeat2, ShoppingCart, UserPlus, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from '../lib/supabase'

const colors = ['#006b3e', '#25b966', '#8edbaa', '#d9e9df']
const money = value => `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const parseDay = value => new Date(`${value}T00:00:00`)
const addDays = (value, days) => { const date = new Date(value); date.setDate(date.getDate() + days); return date }
const dayKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const tick = value => parseDay(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const presets = [['7D', 7], ['30D', 30], ['3M', 90], ['12M', 365]]

function CustomerTooltip({ active, payload, label }) {
  if (!active || !payload?.length || payload[0].value == null) return null
  return <div className="reports-chart-tooltip"><strong>{parseDay(label).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</strong><div><span><i style={{ background: '#15803d' }}/>Customers</span><b>{payload[0].value.toLocaleString('en-IN')}</b></div></div>
}

async function fetchAll(query) {
  const rows = []
  for (let offset = 0; ; offset += 1000) {
    const result = await query().range(offset, offset + 999)
    if (result.error) throw result.error
    rows.push(...result.data)
    if (result.data.length < 1000) return rows
  }
}

export default function CustomersReport({ businessId, billingAccess, range, preset, selectPreset }) {
  const [state, setState] = useState({ loading: true, customers: [], orders: [], error: '' })
  useEffect(() => {
    let active = true
    Promise.all([
      fetchAll(() => supabase.from('customers').select('id,name,created_at').eq('business_id', businessId).order('id')),
      billingAccess ? fetchAll(() => supabase.from('sales_orders').select('id,customer_id,total,sold_at').eq('business_id', businessId).eq('status', 'completed').not('customer_id', 'is', null).order('sold_at').order('id')) : Promise.resolve([]),
    ]).then(([customers, orders]) => { if (active) setState({ loading: false, customers, orders, error: '' }) }).catch(error => { if (active) setState({ loading: false, customers: [], orders: [], error: error.message }) })
    return () => { active = false }
  }, [businessId, billingAccess])
  const report = useMemo(() => {
    const start = parseDay(range.from), end = addDays(parseDay(range.to), 1)
    const days = Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000)
    const customers = state.customers.filter(customer => new Date(customer.created_at) < end)
    const customerIds = new Set(customers.map(customer => customer.id))
    const newCustomers = customers.filter(customer => new Date(customer.created_at) >= start)
    const orders = state.orders.filter(order => customerIds.has(order.customer_id) && new Date(order.sold_at) >= start && new Date(order.sold_at) < end)
    const totals = new Map()
    orders.forEach(order => { const row = totals.get(order.customer_id) || { count: 0, revenue: 0 }; row.count++; row.revenue += Number(order.total || 0); totals.set(order.customer_id, row) })
    const buyers = [...totals.values()], repeat = buyers.filter(row => row.count > 1).length
    const revenue = buyers.reduce((sum, row) => sum + row.revenue, 0)
    const types = [{ name: 'Repeat buyers', value: repeat }, { name: 'One-time buyers', value: buyers.length - repeat }, { name: 'No purchases in period', value: customers.length - buyers.length }].filter(row => row.value > 0)
    const top = customers.filter(customer => totals.has(customer.id)).map(customer => ({ ...customer, ...totals.get(customer.id) })).sort((a, b) => b.revenue - a.revenue).slice(0, 5)
    const timeline = Array.from({ length: days }, (_, index) => { const date = addDays(start, index), next = addDays(date, 1); return { date: dayKey(date), value: next > addDays(new Date(), 1) ? null : customers.filter(customer => new Date(customer.created_at) < next).length } })
    return { customers, newCustomers, orders, buyers, repeat, revenue, types, top, timeline }
  }, [state.customers, state.orders, range])
  if (state.loading) return <div className="reports-metrics" role="status" aria-label="Loading customer report">{[0, 1, 2, 3].map(i => <div className="reports-metric reports-skeleton" key={i}><i/><b/><span/></div>)}</div>
  if (state.error) return <p role="alert" className="reports-error">Could not load customer report: {state.error}</p>
  if (!state.customers.length) return <div className="reports-empty"><Users size={24}/><p>Customer reports will appear once customers are added.</p></div>
  const cards = [[Users, 'Total Customers', report.customers.length, 'At period end'], [UserPlus, 'New Customers', report.newCustomers.length, 'Added in period'], [Repeat2, 'Repeat Customers', billingAccess ? report.repeat : '—', '2+ purchases in period'], [IndianRupee, 'Avg. Customer Value', billingAccess && report.buyers.length ? money(report.revenue / report.buyers.length) : '—', 'Revenue per buyer']]
  return <div className="customer-report"><div className="reports-metrics">{cards.map(([Icon, label, value, description]) => <article className="reports-metric" key={label}><div className="reports-metric-label"><span className="reports-icon"><Icon size={18}/></span>{label}</div><strong>{value}</strong><div className="reports-metric-bottom"><small>{billingAccess || label === 'Total Customers' || label === 'New Customers' ? description : 'Requires billing access'}</small></div></article>)}</div>
    <div className="reports-grid"><section className="reports-panel"><div className="reports-panel-heading"><div><h2>Customer Growth</h2><p>Customers added over time</p></div><div className="reports-range">{presets.map(([label, days]) => <button key={label} className={preset === label ? 'active' : ''} onClick={() => selectPreset(label, days)}>{label}</button>)}</div></div><div className="reports-chart-area"><ResponsiveContainer width="100%" height="100%"><AreaChart data={report.timeline} margin={{ top: 5, right: 8, bottom: 0, left: -10 }}><CartesianGrid vertical={false} stroke="#f0eeeb"/><XAxis dataKey="date" tickFormatter={tick} minTickGap={30} tick={{fontSize: 11}}/><YAxis allowDecimals={false} width={40} tick={{fontSize: 11}}/><Tooltip content={<CustomerTooltip/>} cursor={{ stroke: '#c9c6c2', strokeDasharray: '3 3' }}/><Area type="monotone" dataKey="value" stroke="#15803d" fill="#e8f5ea" strokeWidth={2} dot={false} connectNulls={false}/></AreaChart></ResponsiveContainer></div><p className="inventory-report-footnote">Based on customers currently in your workspace; deleted customers are excluded.</p></section>
    <section className="reports-panel"><h2>Customers by Type</h2><p>Purchase activity in selected period</p>{!billingAccess ? <div className="reports-empty"><p>Billing access is needed for purchase insights.</p></div> : !report.customers.length ? <div className="reports-empty"><p>No customers existed in this period.</p></div> : <div className="reports-breakdown"><div className="reports-donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={report.types} dataKey="value" nameKey="name" innerRadius="65%" outerRadius="90%">{report.types.map((row, i) => <Cell key={row.name} fill={colors[i % colors.length]}/>)}</Pie><Tooltip position={{x: 0, y: 185}} wrapperStyle={{zIndex: 2}} formatter={value => [value, 'Customers']}/></PieChart></ResponsiveContainer><div><strong>{report.customers.length}</strong><small>Customers</small></div></div><ul>{report.types.map((row, i) => <li key={row.name}><i style={{background: colors[i % colors.length]}}/><span className="reports-category-name">{row.name}</span><b>{(row.value / report.customers.length * 100).toFixed(1)}%</b></li>)}</ul></div>}</section></div>
    <div className="reports-grid reports-lower"><section className="reports-panel"><div className="reports-panel-heading"><div><h2>Top Customers</h2><p>Highest recorded sales in the selected period</p></div><Link className="inventory-report-link" to="/dashboard/customers">View customers</Link></div>{!billingAccess ? <div className="reports-empty"><p>Billing access is needed for sales insights.</p></div> : !report.top.length ? <div className="reports-empty"><p>Top customers will appear when sales are linked to customers.</p></div> : <div className="inventory-report-table-wrap"><table className="inventory-report-table"><thead><tr><th>Customer</th><th>Orders</th><th>Total Spent</th><th>Avg. Order</th></tr></thead><tbody>{report.top.map(customer => <tr key={customer.id}><td><span className="customer-report-avatar">{customer.name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span>{customer.name}</td><td>{customer.count}</td><td>{money(customer.revenue)}</td><td>{money(customer.revenue / customer.count)}</td></tr>)}</tbody></table></div>}</section>
    <section className="reports-panel"><h2>Customer Insights</h2><p>Based on linked completed sales in the selected period</p>{billingAccess && report.buyers.length ? <div className="customer-report-insights">{[[Repeat2, 'Repeat purchase rate', 'Buyers with more than one purchase', `${(report.repeat / report.buyers.length * 100).toFixed(1)}%`], [ShoppingCart, 'Average orders per buyer', 'Completed orders per purchasing customer', (report.orders.length / report.buyers.length).toFixed(2)], [IndianRupee, 'Average customer value', 'Revenue per purchasing customer', money(report.revenue / report.buyers.length)]].map(([Icon, title, detail, value]) => <div key={title}><span className="customer-report-insight-icon"><Icon size={18}/></span><span><strong>{title}</strong><small>{detail}</small></span><b>{value}</b></div>)}</div> : <div className="reports-empty"><BarChart3 size={22}/><p>{billingAccess ? 'Insights will appear when sales are linked to customers.' : 'Billing access is needed for purchase insights.'}</p></div>}</section></div><p className="reports-period reports-period-footer">Purchase metrics use completed sales linked to customers during the selected period. Walk-in sales are excluded; repeat customers made at least two purchases during that period.</p></div>
}
