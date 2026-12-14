import { useEffect, useMemo, useState } from 'react'
import { BarChart3, CalendarDays, Check, ChevronDown, CreditCard, IndianRupee, Layers, Package, Percent, UserRound, Users } from 'lucide-react'
import { useRef } from 'react'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from '../lib/supabase'
import ReportsSkeleton from './ReportsSkeleton'
import { useAuth } from '../context/useAuth'
import { useBusinessLookup } from '../hooks/useBusinessLookup'
import { useEntitlements } from '../hooks/useEntitlements'
import DashboardSidebar from './DashboardSidebar'
import DashboardHeader from './DashboardHeader'
import DashboardFooter from './DashboardFooter'
import InventoryReport from './InventoryReport'
import CustomersReport from './CustomersReport'
import EmployeesReport from './EmployeesReport'
import MembershipsReport from './MembershipsReport'
import '../../css/dashboard.css'
import '../../css/reports.css'

const tabs = [['Financial', Layers], ['Inventory', Package], ['Customers', Users], ['Memberships', CreditCard], ['Employees', UserRound]]
const colors = ['#006b3e', '#08a655', '#45c87a', '#79d99b', '#b3e9c4', '#538d6d']
const currency = value => value == null ? '—' : `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const dayKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const parseDay = value => new Date(`${value}T00:00:00`)
const addDays = (date, count) => { const next = new Date(date); next.setDate(next.getDate() + count); return next }
const formatDay = date => date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
const presets = [['7D', 7], ['30D', 30], ['3M', 90], ['12M', 365]]
const configs = { Inventory: ['inventory_products', 'id,name,quantity,low_stock_alert', 'inventory_management'], Customers: ['customers', 'id,name,created_at', 'customer_management'], Memberships: ['memberships', 'id,name,paid_monthly,next_payment_due_at', 'membership_management'], Employees: ['staff', 'id,name,role,joined_at', 'employee_management'] }
const periodFor = days => { const end = new Date(); return { from: dayKey(addDays(end, 1 - days)), to: dayKey(end) } }
const change = (value, previous) => value == null || previous == null || previous === 0 ? null : (value - previous) / Math.abs(previous) * 100

async function fetchAll(makeQuery) {
  const rows = []
  for (let offset = 0; ; offset += 1000) {
    const result = await makeQuery().range(offset, offset + 999)
    if (result.error) throw result.error
    rows.push(...result.data)
    if (result.data.length < 1000) return rows
  }
}

function makeReport(orders, range) {
  const start = parseDay(range.from), end = addDays(parseDay(range.to), 1)
  const days = Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000)
  const previousStart = addDays(start, -days)
  const current = orders.filter(o => new Date(o.sold_at) >= start && new Date(o.sold_at) < end)
  const previous = orders.filter(o => new Date(o.sold_at) >= previousStart && new Date(o.sold_at) < start)
  const sum = rows => rows.reduce((total, order) => total + Number(order.total || 0), 0)
  const costs = rows => { let total = 0; for (const order of rows) { if (!order.sales_order_items?.length) return null; for (const item of order.sales_order_items) { if (item.cost_price == null || Number(item.cost_price) <= 0) return null; total += Number(item.cost_price) * Number(item.quantity) } } return total }
  const revenue = sum(current), priorRevenue = sum(previous), cost = costs(current), priorCost = costs(previous)
  const profit = cost == null ? null : revenue - cost, priorProfit = priorCost == null ? null : priorRevenue - priorCost
  const products = new Map(), categories = new Map()
  current.forEach(order => {
    const items = order.sales_order_items || []
    const base = items.reduce((s, item) => s + Number(item.quantity) * Number(item.unit_price), 0)
    items.forEach(item => {
      const product = item.inventory_products, gross = Number(item.quantity) * Number(item.unit_price)
      const allocated = base ? Number(order.total) * gross / base : 0
      const key = item.product_id, entry = products.get(key) || { id: key, name: product?.name || 'Product unavailable', image: product?.image_url, quantity: 0, revenue: 0, cost: 0, missingCost: false }
      entry.quantity += Number(item.quantity); entry.revenue += allocated
      if (item.cost_price == null || Number(item.cost_price) <= 0) entry.missingCost = true
      else entry.cost += Number(item.cost_price) * Number(item.quantity)
      products.set(key, entry)
      const category = product?.category || 'Uncategorised'; categories.set(category, (categories.get(category) || 0) + allocated)
    })
  })
  const timeline = Array.from({ length: days }, (_, i) => { const date = addDays(start, i), priorDate = addDays(previousStart, i); const todayOrders = current.filter(o => dayKey(new Date(o.sold_at)) === dayKey(date)); const priorOrders = previous.filter(o => dayKey(new Date(o.sold_at)) === dayKey(priorDate)); const dayCost = costs(todayOrders); return { date: dayKey(date), revenue: sum(todayOrders), profit: dayCost == null ? null : sum(todayOrders) - dayCost, previous: sum(priorOrders), cost: dayCost } })
  const buckets = []; const bucketSize = Math.max(1, Math.ceil(days / 7))
  for (let i = 0; i < timeline.length; i += bucketSize) { const chunk = timeline.slice(i, i + bucketSize); buckets.push({ date: chunk[0].date, revenue: chunk.reduce((s, d) => s + d.revenue, 0), previous: chunk.reduce((s, d) => s + d.previous, 0) }) }
  return { current, previous, revenue, priorRevenue, cost, priorCost, profit, priorProfit, margin: profit != null && revenue ? profit / revenue * 100 : null, priorMargin: priorProfit != null && priorRevenue ? priorProfit / priorRevenue * 100 : null, products: [...products.values()], categories: [...categories].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value), timeline, buckets }
}

function Skeleton() { return <ReportsSkeleton /> }
function Empty({ children }) { return <div className="reports-empty"><BarChart3 size={24}/><p>{children}</p></div> }
function Spark({ data, field, color }) { return <div className="reports-spark" aria-hidden="true"><ResponsiveContainer width="100%" height="100%"><LineChart data={data}><Line dataKey={field} type="monotone" stroke={color} strokeWidth={2} dot={false} connectNulls={false}/></LineChart></ResponsiveContainer></div> }
function RevenueTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return <div className="reports-chart-tooltip"><strong>{tickTooltipDate(label)}</strong>{payload.filter(entry => entry.value != null).map(entry => <div key={entry.dataKey}><span><i style={{ background: entry.stroke }} />{entry.name}</span><b>{currency(entry.value)}</b></div>)}</div>
}
function tickTooltipDate(value) { return parseDay(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) }

export default function Reports() {
  const dateControlRef = useRef(null)
  const reportSelectorRef = useRef(null)
  const { user } = useAuth(), { businessId } = useBusinessLookup(user?.id), entitlements = useEntitlements(businessId)
  const [range, setRange] = useState(() => periodFor(30)), [draft, setDraft] = useState(range), [preset, setPreset] = useState('30D'), [dateOpen, setDateOpen] = useState(false), [tab, setTab] = useState('Financial'), [sort, setSort] = useState('revenue')
  const [orders, setOrders] = useState([]), [loading, setLoading] = useState(true), [error, setError] = useState(''), [other, setOther] = useState(null), [otherLoading, setOtherLoading] = useState(false)
  const billingAccess = entitlements.hasFeature('billing_invoicing')
  useEffect(() => {
    const closeOutside = event => {
      if (!dateControlRef.current?.contains(event.target)) setDateOpen(false)
      if (reportSelectorRef.current && !reportSelectorRef.current.contains(event.target)) reportSelectorRef.current.open = false
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [])
  useEffect(() => {
    if (!businessId || entitlements.loading || !billingAccess) return
    let active = true
    const start = parseDay(range.from), end = addDays(parseDay(range.to), 1), count = Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000), prior = addDays(start, -count)
    Promise.resolve().then(() => { if (active) { setLoading(true); setError('') } return fetchAll(() => supabase.from('sales_orders').select('id,total,sold_at,sales_order_items(product_id,quantity,unit_price,cost_price,inventory_products(name,category,image_url))').eq('business_id', businessId).eq('status', 'completed').gte('sold_at', prior.toISOString()).lt('sold_at', end.toISOString()).order('sold_at').order('id')) }).then(rows => { if (active) setOrders(rows) }).catch(err => { if (active) setError(err.message) }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [businessId, range, billingAccess, entitlements.loading])
  const report = useMemo(() => makeReport(orders, range), [orders, range])
  const otherAccess = configs[tab] ? entitlements.hasFeature(configs[tab][2]) : false
  useEffect(() => {
    const config = configs[tab]; if (!config || tab === 'Inventory' || tab === 'Customers' || tab === 'Memberships' || tab === 'Employees' || !businessId || entitlements.loading) return
    if (!otherAccess) return
    let active = true
    Promise.resolve().then(() => { if (active) { setOtherLoading(true); setOther(null) } return fetchAll(() => supabase.from(config[0]).select(config[1]).eq('business_id', businessId).order('id')) }).then(rows => { if (active) setOther({ rows }) }).catch(err => { if (active) setOther({ error: err.message }) }).finally(() => { if (active) setOtherLoading(false) })
    return () => { active = false }
  }, [tab, businessId, entitlements.loading, otherAccess])
  const sortedProducts = [...report.products].sort((a, b) => { const value = p => sort === 'profit' ? (p.missingCost ? -Infinity : p.revenue - p.cost) : p[sort]; return value(b) - value(a) })
  const selectPreset = (label, days) => { const next = periodFor(days); setRange(next); setDraft(next); setPreset(label); setDateOpen(false) }
  const metrics = [[IndianRupee, 'Total Revenue', report.revenue, report.priorRevenue, 'revenue'], [Layers, 'Cost of Goods Sold', report.cost, report.priorCost, 'cost'], [BarChart3, 'Gross Profit', report.profit, report.priorProfit, 'profit'], [Percent, 'Profit Margin', report.margin, report.priorMargin, 'margin']]
  const dateTick = value => parseDay(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
  return <main className="dashboard-page reports-page"><div className="dashboard-workspace"><DashboardSidebar/><section className="dashboard-main"><DashboardHeader/><div className="reports-content"><div className="reports-heading"><div><h1>Reports &amp; Analytics</h1><p>Understand your business performance with detailed reports.</p></div><div className="reports-controls"><div className="reports-control-wrap" ref={dateControlRef}><button className="reports-date-button" onClick={() => setDateOpen(!dateOpen)} aria-expanded={dateOpen}><CalendarDays size={17}/>{formatDay(parseDay(range.from))} – {formatDay(parseDay(range.to))}</button>{dateOpen && <div className="reports-popover"><label>From<input type="date" value={draft.from} max={draft.to} onChange={e => setDraft({ ...draft, from: e.target.value })}/></label><label>To<input type="date" value={draft.to} min={draft.from} onChange={e => setDraft({ ...draft, to: e.target.value })}/></label><button disabled={!draft.from || !draft.to || draft.from > draft.to} onClick={() => { setRange(draft); setPreset(''); setDateOpen(false) }}>Apply dates</button></div>}</div><details className="reports-selector" ref={reportSelectorRef} onKeyDown={event => { if (event.key === 'Escape') { event.currentTarget.open = false; event.currentTarget.querySelector('summary')?.focus() } }}><summary>{(() => { const Icon = tabs.find(([name]) => name === tab)[1]; return <><Icon size={18}/><span>{tab} Reports</span><ChevronDown className="reports-selector-chevron" size={16}/></> })()}</summary><nav className="reports-selector-menu" aria-label="Report categories">{tabs.map(([name, Icon]) => <button type="button" key={name} className={tab === name ? 'active' : ''} onClick={event => { setTab(name); event.currentTarget.closest('details').open = false }} aria-current={tab === name ? 'page' : undefined}><Icon size={18}/><span>{name} Reports</span>{tab === name && <Check size={17} className="reports-selector-check"/>}</button>)}</nav></details></div></div>
  {['Financial', 'Sales'].includes(tab) ? !billingAccess && !entitlements.loading ? <Empty>Sales reports require billing access in your plan.</Empty> : loading || entitlements.loading ? <Skeleton/> : error ? <p role="alert" className="reports-error">Could not load reports: {error}</p> : !report.current.length ? <Empty>Reports will appear once transactions are recorded in this period.</Empty> : <><div className="reports-metrics">{metrics.map(([Icon, label, value, prior, key]) => { const delta = change(value, prior); return <article className="reports-metric" key={key}><div className="reports-metric-label"><span className="reports-icon"><Icon size={18}/></span>{label}</div><strong>{key === 'margin' ? value == null ? '—' : `${value.toFixed(1)}%` : currency(value)}</strong><div className="reports-metric-bottom"><small className={delta == null ? '' : (key === 'cost' ? delta > 0 : delta < 0) ? 'negative' : 'positive'}>{delta == null ? 'No comparison available' : `${delta > 0 ? '↑' : delta < 0 ? '↓' : ''} ${Math.abs(delta).toFixed(1)}% vs previous period`}</small>{key !== 'margin' && <Spark data={report.timeline} field={key} color={key === 'cost' ? '#4b5560' : '#42aa6b'}/>}</div></article> })}</div>{report.cost == null && <p className="reports-note">Cost and profit are unavailable where a sale has no reliable recorded cost. Zero costs are treated as missing because the system also uses zero as a default.</p>}
  <div className="reports-grid"><section className="reports-panel"><div className="reports-panel-heading"><div><h2>Revenue vs. Gross Profit</h2><p>Track sales and profitability over time</p></div><div className="reports-range">{presets.map(([label, days]) => <button className={preset === label ? 'active' : ''} key={label} onClick={() => selectPreset(label, days)}>{label}</button>)}</div></div><div className="reports-chart-area"><ResponsiveContainer width="100%" height="100%"><AreaChart data={report.timeline} margin={{ top: 5, right: 8, bottom: 0, left: -10 }}><CartesianGrid vertical={false} stroke="#f0eeeb"/><XAxis dataKey="date" tickFormatter={dateTick} minTickGap={30} tick={{fontSize: 11}}/><YAxis tickFormatter={v => `₹${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`} width={45} tick={{fontSize: 11}}/><Tooltip content={<RevenueTooltip/>} cursor={{ stroke: '#c9c6c2', strokeDasharray: '3 3' }}/><Legend/><Area type="monotone" dataKey="revenue" name="Revenue" stroke="#15803d" fill="#e8f5ea" strokeWidth={2} dot={false}/><Area type="monotone" dataKey="profit" name="Gross profit" stroke="#80c89a" fill="#f1faf3" strokeWidth={2} dot={false} connectNulls={false}/></AreaChart></ResponsiveContainer></div></section><section className="reports-panel"><h2>Revenue Breakdown</h2><p>By product category</p>{report.categories.length ? <div className="reports-breakdown"><div className="reports-donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={report.categories} dataKey="value" innerRadius="65%" outerRadius="90%">{report.categories.map((item, i) => <Cell key={item.name} fill={colors[i % colors.length]}/>)}</Pie><Tooltip formatter={currency} position={{ x: 0, y: 185 }} wrapperStyle={{ zIndex: 2 }} contentStyle={{ borderRadius: 8, border: '1px solid #e5e9e6', boxShadow: '0 4px 14px rgba(0,0,0,.08)', fontSize: 12 }} /></PieChart></ResponsiveContainer><div><strong>{currency(report.revenue)}</strong><small>Total Revenue</small></div></div><ul>{report.categories.map((item, i) => <li key={item.name}><i style={{background: colors[i % colors.length]}}/><span className="reports-category-name">{item.name}</span><b>{report.revenue ? (item.value / report.revenue * 100).toFixed(1) : '0.0'}%</b></li>)}</ul></div> : <Empty>Category data will appear when products are sold.</Empty>}</section></div>
  <div className="reports-grid reports-lower"><section className="reports-panel"><div className="reports-panel-heading"><div><h2>Top Selling Products</h2><p>Products ranked by your selected measure</p></div><label className="reports-sort">Sort by <select value={sort} onChange={e => setSort(e.target.value)}><option value="revenue">Revenue</option><option value="quantity">Quantity</option><option value="profit">Gross profit</option></select></label></div><div className="reports-products">{sortedProducts.length ? sortedProducts.map(p => <div className="reports-product" key={p.id}><div className="reports-product-name"><span className="reports-product-image">{p.image ? <img src={p.image} alt=""/> : <Package size={18}/>}</span><strong>{p.name}</strong></div><div><small>Qty</small>{p.quantity}</div><div><small>Revenue</small>{currency(p.revenue)}</div><div><small>Gross profit</small>{p.missingCost ? '—' : currency(p.revenue - p.cost)}</div><div><small>Margin</small>{p.missingCost || !p.revenue ? '—' : `${((p.revenue - p.cost) / p.revenue * 100).toFixed(1)}%`}</div></div>) : <Empty>Product details will appear once sales are recorded.</Empty>}</div></section><section className="reports-panel"><h2>Sales Trend</h2><p>Revenue compared with the previous equivalent period</p><div className="reports-chart-area reports-bar"><ResponsiveContainer width="100%" height="100%"><BarChart data={report.buckets}><CartesianGrid vertical={false} stroke="#f0eeeb"/><XAxis dataKey="date" tickFormatter={dateTick} minTickGap={20} tick={{fontSize: 10}}/><YAxis tickFormatter={v => `₹${v >= 1000 ? `${Math.round(v / 1000)}k` : v}`} width={55} tick={{fontSize: 11}}/><Tooltip labelFormatter={dateTick} formatter={currency}/><Legend/><Bar dataKey="revenue" name="This period" fill="#15803d"/><Bar dataKey="previous" name="Previous period" fill="#b9b5b1"/></BarChart></ResponsiveContainer></div></section></div></> : tab === 'Inventory' ? (entitlements.loading ? <Skeleton/> : !otherAccess ? <Empty>Inventory reports require inventory access in your plan.</Empty> : <InventoryReport businessId={businessId} range={range} preset={preset} selectPreset={selectPreset}/>) : tab === 'Customers' ? (entitlements.loading ? <Skeleton/> : !otherAccess ? <Empty>Customer reports require customer access in your plan.</Empty> : <CustomersReport businessId={businessId} billingAccess={billingAccess} range={range} preset={preset} selectPreset={selectPreset}/>) : tab === 'Memberships' ? (entitlements.loading || !businessId ? <Skeleton/> : !otherAccess ? <Empty>Membership reports require membership access in your plan.</Empty> : <MembershipsReport businessId={businessId} range={range} preset={preset} selectPreset={selectPreset}/>) : tab === 'Employees' ? (entitlements.loading || !businessId ? <Skeleton/> : !otherAccess ? <Empty>Employee reports require staff access in your plan.</Empty> : <EmployeesReport businessId={businessId} range={range} preset={preset} selectPreset={selectPreset}/>) : otherLoading ? <Skeleton/> : !otherAccess ? <Empty>This report requires {tab.toLowerCase()} access in your plan.</Empty> : other?.error ? <p role="alert" className="reports-error">Could not load report: {other.error}</p> : <section className="reports-panel reports-other"><h2>{tab} overview</h2><p>Current records for your business</p>{other?.rows?.length ? <><strong>{other.rows.length}</strong><span> total {tab.toLowerCase()} records</span><div className="reports-other-list">{other.rows.slice(0, 10).map(row => <div key={row.id}><b>{row.name}</b><span>{tab === 'Inventory' ? `${row.quantity} in stock` : tab === 'Memberships' ? row.paid_monthly ? 'Paid' : 'Unpaid' : tab === 'Employees' ? row.role || 'No role set' : `Added ${formatDay(new Date(row.created_at))}`}</span></div>)}</div></> : <Empty>Records will appear here once they are added.</Empty>}</section>}
  {['Financial', 'Sales'].includes(tab) && !loading && !error && billingAccess && report.current.length > 0 && <p className="reports-period reports-period-footer">{formatDay(parseDay(range.from))} – {formatDay(parseDay(range.to))} · Completed sales after discounts. GST, returns and refunds are not tracked separately.</p>}</div><DashboardFooter/></section></div></main>
}

