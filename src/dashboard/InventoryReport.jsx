import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Boxes, Layers, Package, PackageX } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { supabase } from '../lib/supabase'

const colors = ['#006b3e', '#08a655', '#45c87a', '#79d99b', '#b3e9c4', '#538d6d']
const money = value => `₹${Number(value).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const dayKey = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const parseDay = value => new Date(`${value}T00:00:00`)
const addDays = (date, count) => { const next = new Date(date); next.setDate(next.getDate() + count); return next }
const tick = value => parseDay(value).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
const presets = [['7D', 7], ['30D', 30], ['3M', 90], ['12M', 365]]
const lowStock = product => Number(product.quantity) > 0 && Number(product.quantity) <= (Number(product.low_stock_alert) > 0 ? Number(product.low_stock_alert) : 5)

function InventoryTooltip({ active, payload, label }) {
  if (!active || !payload?.length || payload[0].value == null) return null
  return <div className="reports-chart-tooltip"><strong>{parseDay(label).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</strong><div><span><i style={{ background: '#15803d' }}/>Stock value</span><b>{money(payload[0].value)}</b></div></div>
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

export default function InventoryReport({ businessId, range, preset, selectPreset }) {
  const [state, setState] = useState({ loading: true, products: [], history: [], error: '' })
  useEffect(() => {
    let active = true
    Promise.all([
      fetchAll(() => supabase.from('inventory_products').select('id,name,category,quantity,cost_price,low_stock_alert,created_at').eq('business_id', businessId).order('id')),
      fetchAll(() => supabase.from('inventory_stock_history').select('id,product_id,quantity,cost_price,recorded_at').eq('business_id', businessId).order('recorded_at').order('id')),
    ]).then(([products, history]) => { if (active) setState({ loading: false, products, history, error: '' }) }).catch(error => { if (active) setState({ loading: false, products: [], history: [], error: error.message }) })
    return () => { active = false }
  }, [businessId])
  const report = useMemo(() => {
    const products = state.products, grouped = new Map()
    products.forEach(product => {
      const name = product.category?.trim() || 'General'
      const row = grouped.get(name) || { name, products: 0, quantity: 0, value: 0, low: 0, out: 0 }
      row.products++; row.quantity += Number(product.quantity || 0); row.value += Number(product.quantity || 0) * Number(product.cost_price || 0)
      if (Number(product.quantity) === 0) row.out++
      else if (lowStock(product)) row.low++
      grouped.set(name, row)
    })
    const categories = [...grouped.values()].sort((a, b) => b.products - a.products || a.name.localeCompare(b.name))
    const start = parseDay(range.from), end = parseDay(range.to)
    const dayCount = Math.round((Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) - Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) / 86400000) + 1
    const historyByProduct = new Map()
    state.history.forEach(snapshot => { const list = historyByProduct.get(snapshot.product_id) || []; list.push(snapshot); historyByProduct.set(snapshot.product_id, list) })
    const timeline = Array.from({ length: dayCount }, (_, i) => {
      const date = addDays(start, i), next = addDays(date, 1)
      let value = 0, incomplete = false
      for (const product of products) {
        if (new Date(product.created_at) >= next) continue
        const snapshots = historyByProduct.get(product.id) || []
        let snapshot = null
        for (const item of snapshots) { if (new Date(item.recorded_at) >= next) break; snapshot = item }
        if (!snapshot || snapshot.cost_price == null) { incomplete = true; continue }
        value += Number(snapshot.quantity) * Number(snapshot.cost_price)
      }
      return { date: dayKey(date), value: incomplete || next > addDays(new Date(), 1) ? null : value }
    })
    return { categories, totalValue: categories.reduce((sum, row) => sum + row.value, 0), low: categories.reduce((sum, row) => sum + row.low, 0), out: categories.reduce((sum, row) => sum + row.out, 0), timeline }
  }, [state.products, state.history, range])
  if (state.loading) return <div className="reports-metrics" role="status" aria-label="Loading inventory report">{[0, 1, 2, 3].map(i => <div className="reports-metric reports-skeleton" key={i}><i/><b/><span/></div>)}</div>
  if (state.error) return <p className="reports-error" role="alert">Could not load inventory report: {state.error}</p>
  if (!state.products.length) return <div className="reports-empty"><Package size={24}/><p>Inventory reports will appear once products are added.</p></div>
  const cards = [[Package, 'Total Products', state.products.length, 'In inventory'], [Layers, 'Stock Value', money(report.totalValue), 'At cost price'], [AlertTriangle, 'Low Stock', report.low, 'At or below threshold'], [PackageX, 'Out of Stock', report.out, 'No units available']]
  return <div className="inventory-report"><div className="reports-metrics">{cards.map(([Icon, label, value, description], i) => <article className="reports-metric" key={label}><div className="reports-metric-label"><span className={`reports-icon inventory-report-icon-${i}`}><Icon size={18}/></span>{label}</div><strong>{value}</strong><div className="reports-metric-bottom"><small>{description}</small></div></article>)}</div>
    <div className="reports-grid"><section className="reports-panel"><div className="reports-panel-heading"><div><h2>Inventory Value Trend</h2><p>Recorded stock value over time</p></div><div className="reports-range">{presets.map(([label, days]) => <button key={label} className={preset === label ? 'active' : ''} onClick={() => selectPreset(label, days)}>{label}</button>)}</div></div>{report.timeline.some(point => point.value != null) ? <div className="reports-chart-area"><ResponsiveContainer width="100%" height="100%"><AreaChart data={report.timeline} margin={{ top: 5, right: 8, bottom: 0, left: -10 }}><CartesianGrid vertical={false} stroke="#f0eeeb"/><XAxis dataKey="date" tickFormatter={tick} minTickGap={30} tick={{fontSize: 11}}/><YAxis width={45} tick={{fontSize: 11}} tickFormatter={value => `₹${value >= 1000 ? `${Math.round(value / 1000)}k` : value}`}/><Tooltip content={<InventoryTooltip/>} cursor={{ stroke: '#c9c6c2', strokeDasharray: '3 3' }}/><Area type="monotone" dataKey="value" stroke="#15803d" fill="#e8f5ea" strokeWidth={2} dot={false} connectNulls={false}/></AreaChart></ResponsiveContainer></div> : <div className="reports-empty"><p>No stock history is available for this period.</p></div>}<p className="inventory-report-footnote">Historical values use recorded snapshots for products currently in your inventory. Deleted products are excluded; gaps indicate missing history.</p></section>
    <section className="reports-panel"><h2>Stock by Category</h2><p>Share of current products</p><div className="reports-breakdown"><div className="reports-donut"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={report.categories} dataKey="products" nameKey="name" innerRadius="65%" outerRadius="90%">{report.categories.map((category, i) => <Cell key={category.name} fill={colors[i % colors.length]}/>)}</Pie><Tooltip position={{x: 0, y: 185}} wrapperStyle={{zIndex: 2}} formatter={value => [value, 'Products']}/></PieChart></ResponsiveContainer><div><strong>{state.products.length}</strong><small>Products</small></div></div><ul>{report.categories.map((category, i) => <li key={category.name}><i style={{background: colors[i % colors.length]}}/><span className="reports-category-name">{category.name}</span><b>{(category.products / state.products.length * 100).toFixed(1)}%</b></li>)}</ul></div></section></div>
    <div className="reports-grid inventory-report-bottom"><section className="reports-panel"><h2>Stock Alerts</h2><p>Items that need your attention</p><div className="inventory-report-alerts"><div><span className="inventory-report-alert-icon out"><PackageX size={18}/></span><strong>{report.out} {report.out === 1 ? 'item is' : 'items are'} out of stock</strong></div><div><span className="inventory-report-alert-icon low"><AlertTriangle size={18}/></span><strong>{report.low} {report.low === 1 ? 'item is' : 'items are'} low in stock</strong></div></div><Link className="inventory-report-link" to="/dashboard/inventory">View inventory</Link></section>
    <section className="reports-panel"><div className="reports-panel-heading"><div><h2>Inventory Summary</h2><p>Current inventory by category</p></div><Link className="inventory-report-link" to="/dashboard/inventory">View inventory</Link></div><div className="inventory-report-table-wrap"><table className="inventory-report-table"><thead><tr><th>Category</th><th>Products</th><th>Total Stock</th><th>Stock Value</th><th>Low Stock</th><th>Out of Stock</th></tr></thead><tbody>{report.categories.map(row => <tr key={row.name}><td><Boxes size={16}/>{row.name}</td><td>{row.products}</td><td>{row.quantity.toLocaleString('en-IN')}</td><td>{money(row.value)}</td><td>{row.low}</td><td>{row.out}</td></tr>)}</tbody></table></div></section></div><p className="reports-period reports-period-footer">Current stock value uses product cost prices. Low stock uses each product’s alert threshold, or 5 units when none is set.</p>
  </div>
}
