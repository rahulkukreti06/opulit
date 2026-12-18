import { useEffect, useState, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'

import { Archive, ArchiveRestore, Check, ArrowDownToLine, ArrowUpRight, Bell, CalendarDays, CheckCircle2, ChevronLeft, ChevronRight, Copy, Ellipsis, Eye, FileText, Filter, IndianRupee, LayoutDashboard, Package, Pencil, Plus, Repeat2, Search, Settings2, Sparkles, Trash2, UserRound, X } from 'lucide-react'

import { jsPDF } from 'jspdf'
import html2canvas from 'html2canvas'

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { useLocation, useNavigate } from 'react-router-dom'

import { useAuth } from '../context/useAuth'
import { useEntitlements } from '../hooks/useEntitlements'

import { supabase } from '../lib/supabase'
import { matchesInvoiceFilter, updateInvoiceArchive } from '../lib/invoiceArchive'
import { getInvoiceDisplayStatus } from '../lib/invoiceStatus'

import DashboardSidebar from './DashboardSidebar'

import DashboardHeader from './DashboardHeader'

import DashboardFooter from './DashboardFooter'


import '../../css/dashboard.css'



const formatCurrency = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`

const INVOICES_PER_PAGE = 10

function getMonthKey(value) {
  if (!value) return null

  // Date-only invoice values are stored as YYYY-MM-DD. Parse those values
  // directly so local/UTC conversion cannot move an invoice into another month.
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (dateOnly) return `${dateOnly[1]}-${dateOnly[2]}`

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

const kpiChartColors = { green: '#42aa6b', amber: '#4b5560', blue: '#5795ff', red: '#ff414b' }

function BillingSparkline({ data, dataKey, accent }) {
  const color = kpiChartColors[accent]
  const chartData = data.map((point, index, points) => ({
    value: Number(point[dataKey] || 0),
    comparison: Number(points[Math.max(0, index - 1)]?.[dataKey] || 0),
  }))
  const gradientId = `billing-${dataKey}-${accent}-area-fill`

  return <div className="dashboard-stat-sparkline" aria-hidden="true"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData} margin={{ top: 4, right: 1, bottom: 1, left: 1 }}><defs><linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={0.2} /><stop offset="100%" stopColor={color} stopOpacity={0.01} /></linearGradient></defs><Area type="monotone" dataKey="comparison" stroke="#b9b5b1" strokeWidth={1.5} strokeDasharray="1 5" strokeLinecap="round" fill="none" dot={false} /><Area type="monotone" dataKey="value" stroke={color} strokeWidth={2} fill={`url(#${gradientId})`} dot={false} /></AreaChart></ResponsiveContainer></div>
}



const billingPageCache = new Map()

export default function Billing() {

  const { user } = useAuth()
  const cached = billingPageCache.get(user.id)

  const location = useLocation()

  const navigate = useNavigate()

  const invoiceId = location.state?.invoiceId || ''

  // The customer detail panel opens Billing with this value so the invoice
  // form can start with that customer already selected.
  const preselectedCustomerId = location.state?.customerId || ''

  const [business, setBusiness] = useState(() => cached?.business ?? null)

  const [orders, setOrders] = useState(() => cached?.orders ?? [])

  const [orderItems, setOrderItems] = useState(() => cached?.orderItems ?? [])

  const [selectedInvoice, setSelectedInvoice] = useState(null)
  const [downloadInvoiceId, setDownloadInvoiceId] = useState('')
  const [paymentInvoice, setPaymentInvoice] = useState(null)
  const [paymentAmount, setPaymentAmount] = useState('')
  const [paymentError, setPaymentError] = useState('')
  const [paymentSaving, setPaymentSaving] = useState(false)
  const [refreshInvoices, setRefreshInvoices] = useState(0)

  const [currentPage, setCurrentPage] = useState(1)

  const [loading, setLoading] = useState(() => !cached)

  const [error, setError] = useState('')

  useEffect(() => {
    if (business && !loading && !error) billingPageCache.set(user.id, { business, orders, orderItems })
  }, [user.id, business, orders, orderItems, loading, error])

  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('search') || '')
  useEffect(() => { setQuery(new URLSearchParams(location.search).get('search') || '') }, [location.search])

  const [checkedIds, setCheckedIds] = useState([])
  const [archiveSaving, setArchiveSaving] = useState(false)
  const [statusFilter, setStatusFilter] = useState('')

  const [sortOrder, setSortOrder] = useState('latest')
  const [revenueMonths, setRevenueMonths] = useState(6)
  const [statusClock, setStatusClock] = useState(Date.now)

  useEffect(() => {
    const timer = window.setInterval(() => setStatusClock(Date.now()), 60000)
    return () => window.clearInterval(timer)
  }, [])

  const [actionMenuOpen, setActionMenuOpen] = useState(null)

  const [actionMenuPosition, setActionMenuPosition] = useState(null)

  const [showInvoiceModal, setShowInvoiceModal] = useState(() => Boolean(preselectedCustomerId))



  useEffect(() => {

    if (!actionMenuOpen) return undefined

    function closeMenu(event) {

      if (!event.target.closest('.billing-actions-cell, .billing-action-menu')) {

        setActionMenuOpen(null)

        setActionMenuPosition(null)

      }

    }

    document.addEventListener('mousedown', closeMenu)

    return () => document.removeEventListener('mousedown', closeMenu)

  }, [actionMenuOpen])



  useEffect(() => {

    let active = true

    async function load() {

      const { data: businesses, error: businessError } = await supabase.from('businesses').select('id, name').eq('owner_id', user.id).order('created_at', { ascending: true }).limit(1)

      if (businessError || !businesses?.[0]) {

        if (active) { setError(businessError?.message || 'Create your business from the dashboard first.'); setLoading(false) }

        return

      }

      const current = businesses[0]

      const ordersResult = await supabase.from('sales_orders').select('id, archived_at, customer_id, total, subtotal, paid_amount, payment_status, sold_at, invoice_number, invoice_date, due_date, payment_terms, discount_amount, invoice_notes, invoice_terms, customers(name, email, phone)').eq('business_id', current.id).order('sold_at', { ascending: false })

      const orderIds = (ordersResult.data || []).map((order) => order.id)

      const itemsResult = orderIds.length

        ? await supabase.from('sales_order_items').select('order_id, quantity, unit_price, inventory_products(name, sku)').in('order_id', orderIds)

        : { data: [], error: null }

      if (active) {

        setBusiness(current)

        setOrders(ordersResult.data || [])

        setOrderItems(itemsResult.data || [])

        if (invoiceId) {

          setSelectedInvoice((current) => current || (ordersResult.data || []).find((order) => order.id === invoiceId) || null)

        }

        setError(ordersResult.error?.message || itemsResult.error?.message || '')

        setLoading(false)

      }

    }

    load()

    return () => { active = false }

  }, [user.id, invoiceId, refreshInvoices])



  const totalBilled = orders.reduce((sum, order) => sum + Number(order.total || 0), 0)

  const statusAt = new Date(statusClock)
  const paidOrders = orders.filter((order) => getInvoiceDisplayStatus(order, statusAt) === 'paid').length

  const pendingOrders = orders.filter((order) => getInvoiceDisplayStatus(order, statusAt) === 'partial').length

  const unpaidOrders = orders.filter((order) => getInvoiceDisplayStatus(order, statusAt) === 'unpaid').length

  const overdueOrders = orders.filter((order) => getInvoiceDisplayStatus(order, statusAt) === 'overdue').length

  const pendingInvoiceCount = pendingOrders + unpaidOrders + overdueOrders



  const monthlyRevenue = useMemo(() => {

    const months = {}

    const now = new Date()

    for (let i = 5; i >= 0; i--) {

      const date = new Date(now.getFullYear(), now.getMonth() - i, 1)

      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`

      months[key] = { month: date.toLocaleDateString('en-US', { month: 'short' }), revenue: 0, invoices: 0, paid: 0, pending: 0 }

    }

    orders.forEach((order) => {

      // An invoice can be created after the underlying sale. The billing charts
      // follow the invoice date displayed in this page, not the sale record's
      // creation timestamp.
      const key = getMonthKey(order.invoice_date || order.sold_at)

      if (months[key]) {

        months[key].revenue += Number(order.total || 0)
        months[key].invoices += 1
        if (order.payment_status === 'paid') months[key].paid += 1
        else months[key].pending += 1

      }

    })

    return Object.values(months)

  }, [orders])



  const previousPeriodRevenue = monthlyRevenue.slice(0, 3).reduce((sum, m) => sum + m.revenue, 0)

  const currentPeriodRevenue = monthlyRevenue.slice(3).reduce((sum, m) => sum + m.revenue, 0)

  const revenueChange = previousPeriodRevenue > 0 ? ((currentPeriodRevenue - previousPeriodRevenue) / previousPeriodRevenue) * 100 : 0

  const revenueOverview = useMemo(() => {
    const now = new Date()
    const months = Array.from({ length: revenueMonths * 2 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - (revenueMonths * 2 - 1 - index), 1)
      return { key: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`, month: date.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }), revenue: 0 }
    })
    const lookup = Object.fromEntries(months.map((month) => [month.key, month]))
    orders.forEach((order) => {
      const month = lookup[getMonthKey(order.invoice_date || order.sold_at)]
      if (month) month.revenue += Number(order.total || 0)
    })
    const previous = months.slice(0, revenueMonths).reduce((sum, month) => sum + month.revenue, 0)
    const data = months.slice(revenueMonths)
    const total = data.reduce((sum, month) => sum + month.revenue, 0)
    return { data, total, change: previous ? ((total - previous) / previous) * 100 : null }
  }, [orders, revenueMonths])



  const filteredOrders = useMemo(() => {

    const normalized = query.trim().toLowerCase()

    const matchingOrders = orders.filter((order) => {

      const matchesQuery = !normalized || [order.invoice_number, order.customers?.name, order.customers?.email, order.customers?.phone].some((value) => String(value || '').toLowerCase().includes(normalized))

      const matchesStatus = matchesInvoiceFilter(order, statusFilter, new Date(statusClock))

      return matchesQuery && matchesStatus

    })

    return [...matchingOrders].sort((a, b) => {

      if (sortOrder === 'amount') return Number(b.total || 0) - Number(a.total || 0)

      const first = new Date(a.sold_at || 0).getTime()

      const second = new Date(b.sold_at || 0).getTime()

      return sortOrder === 'oldest' ? first - second : second - first

    })

  }, [query, orders, sortOrder, statusFilter, statusClock])



  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / INVOICES_PER_PAGE))

  const activePage = Math.min(currentPage, totalPages)

  const paginatedOrders = filteredOrders.slice((activePage - 1) * INVOICES_PER_PAGE, activePage * INVOICES_PER_PAGE)



  function getInvoiceItems(orderId) {

    return orderItems.filter((item) => item.order_id === orderId)

  }



  function downloadStoredInvoice(invoice) {

    const pdf = new jsPDF()

    pdf.setFontSize(22); pdf.setFont(undefined, 'bold'); pdf.text(business.name || 'OPULIT', 20, 25)

    pdf.setFontSize(18); pdf.text('INVOICE', 145, 25)

    pdf.setFontSize(10); pdf.setFont(undefined, 'normal'); pdf.text(`#${invoice.invoice_number}`, 145, 32)

    pdf.text(`Invoice date: ${invoice.invoice_date || new Date(invoice.sold_at).toLocaleDateString()}`, 20, 48)

    pdf.text(`Due date: ${invoice.due_date || '—'}`, 20, 55)

    pdf.text(`Bill to: ${invoice.customers?.name || 'Walk-in customer'}`, 20, 70)

    let y = 90

    getInvoiceItems(invoice.id).forEach((item) => {

      pdf.text(`${item.inventory_products?.name || 'Product'} x ${item.quantity}`, 20, y)

      pdf.text(`Rs. ${(Number(item.unit_price) * Number(item.quantity)).toLocaleString('en-IN')}`, 150, y)

      y += 10

    })

    pdf.setFont(undefined, 'bold'); pdf.text(`Total: Rs. ${Number(invoice.total).toLocaleString('en-IN')}`, 130, y + 12)

    pdf.save(`invoice-${invoice.invoice_number || invoice.id.slice(0, 6)}.pdf`)

  }



  function toggleActionMenu(event, orderId) {

    event.stopPropagation()

    if (actionMenuOpen === orderId) {

      setActionMenuOpen(null)

      setActionMenuPosition(null)

      return

    }

    const buttonBounds = event.currentTarget.getBoundingClientRect()

    const menuHeight = 170

    const openAbove = buttonBounds.bottom + menuHeight > window.innerHeight

    setActionMenuOpen(orderId)

    setActionMenuPosition({

      left: Math.max(8, buttonBounds.right - 140),

      top: openAbove ? buttonBounds.top - menuHeight - 4 : buttonBounds.bottom + 4,

    })

  }



  async function recordPayment(event) {
    event.preventDefault()
    const totalCents = Math.round(Number(paymentInvoice.total) * 100)
    const paidCents = Math.round(Number(paymentInvoice.paid_amount || 0) * 100)
    const amount = Number(paymentAmount)
    const amountCents = Math.round(amount * 100)
    if (!Number.isFinite(amount) || amountCents <= 0 || amountCents > totalCents - paidCents || Math.abs(amount * 100 - amountCents) > 0.000001) {
      setPaymentError('Enter an amount greater than zero and no more than the balance due, with at most two decimal places.')
      return
    }
    setPaymentSaving(true)
    setPaymentError('')
    const newPaid = (paidCents + amountCents) / 100
    const { data, error: updateError } = await supabase.from('sales_orders').update({ paid_amount: newPaid, payment_status: paidCents + amountCents === totalCents ? 'paid' : 'partial' }).eq('id', paymentInvoice.id).eq('business_id', business.id).eq('paid_amount', paymentInvoice.paid_amount || 0).select('id, paid_amount, payment_status').maybeSingle()
    setPaymentSaving(false)
    if (updateError || !data) {
      setPaymentError(updateError?.message || 'This invoice changed. Close and reopen it before recording the payment.')
      return
    }
    setOrders((current) => current.map((order) => order.id === data.id ? { ...order, ...data } : order))
    setPaymentInvoice(null)
  }

  const restoring = statusFilter === 'archived'
  const selectableIds = paginatedOrders.filter(order => Boolean(order.archived_at) === restoring).map(order => order.id)
  const selectedIds = orders.filter(order => Boolean(order.archived_at) === restoring && checkedIds.includes(order.id)).map(order => order.id)
  const selectPage = (
    <input type="checkbox" aria-label="Select all invoices on this page"
      disabled={archiveSaving || !selectableIds.length}
      checked={selectableIds.length > 0 && selectableIds.every(id => checkedIds.includes(id))}
      onChange={event => setCheckedIds(event.target.checked
        ? [...new Set([...checkedIds, ...selectableIds])]
        : checkedIds.filter(id => !selectableIds.includes(id)))} />
  )

  async function changeArchive(ids, archive) {
    if (!ids.length || archiveSaving) return
    setActionMenuOpen(null)
    setActionMenuPosition(null)
    setArchiveSaving(true)
    setError('')
    try {
      const changes = await updateInvoiceArchive(supabase, business.id, ids, archive)
      setOrders(current => current.map(order => changes.has(order.id)
        ? { ...order, archived_at: changes.get(order.id) }
        : order))
      setCheckedIds(current => current.filter(id => !changes.has(id)))
      if (changes.size !== ids.length) setError('Some invoices could not be updated. Refresh and try again.')
    } catch (err) {
      setError(err.message || 'Could not update invoices.')
    } finally {
      setArchiveSaving(false)
    }
  }

  function renderRevenueTooltip({ active, payload, label }) {
    if (!active || !payload?.length) return null

    return <div className="dashboard-chart-tooltip billing-chart-tooltip"><strong>{label}</strong><span><em>Revenue</em><b>{formatCurrency(payload[0].value)}</b></span></div>
  }



  return <main className="dashboard-page"><div className="dashboard-workspace"><DashboardSidebar /><section className="dashboard-main"><DashboardHeader /><div className="dashboard-content dashboard-content-hero">

    <div className="billing-reference-heading"><div className="billing-reference-title"><div><h1>Billing</h1><p>Create invoices, track payments and manage your sales.</p></div></div><div className="billing-reference-heading-actions"><button type="button" className="billing-reference-primary" onClick={() => setShowInvoiceModal(true)}><Plus size={16} /> Create Invoice</button></div></div>

    <div className="billing-summary-grid"><section className="dashboard-stat-card dashboard-home-stat amber"><span className="dashboard-stat-icon amber"><FileText size={18} strokeWidth={2} /></span><div className="dashboard-stat-content"><div className="dashboard-stat-head"><span className="dashboard-stat-label">Total invoices</span></div><div className="dashboard-stat-value">{orders.length}</div><div className="dashboard-stat-trend up">All recorded invoices</div></div><BillingSparkline data={monthlyRevenue} dataKey="invoices" accent="amber" /></section><section className="dashboard-stat-card dashboard-home-stat green"><span className="dashboard-stat-icon green"><IndianRupee size={18} strokeWidth={2} /></span><span className={`dashboard-home-stat-badge ${revenueChange >= 0 ? 'up' : 'down'}`}>{revenueChange >= 0 ? '↑' : '↓'} {Math.abs(revenueChange).toFixed(0)}%</span><div className="dashboard-stat-content"><div className="dashboard-stat-head"><span className="dashboard-stat-label">Total revenue</span></div><div className="dashboard-stat-value">{formatCurrency(totalBilled)}</div><div className={`dashboard-stat-trend ${revenueChange >= 0 ? 'up' : 'down'}`}><span className="dashboard-trend-value">{revenueChange >= 0 ? '↑' : '↓'} {Math.abs(revenueChange).toFixed(0)}%</span> <span className="dashboard-trend-text">vs previous period</span></div></div><BillingSparkline data={monthlyRevenue} dataKey="revenue" accent="green" /></section><section className="dashboard-stat-card dashboard-home-stat blue"><span className="dashboard-stat-icon blue"><CheckCircle2 size={18} strokeWidth={2} /></span><span className="dashboard-home-stat-badge billing-paid-badge">{orders.length ? Math.round((paidOrders / orders.length) * 100) : 0}%</span><div className="dashboard-stat-content"><div className="dashboard-stat-head"><span className="dashboard-stat-label">Paid invoices</span></div><div className="dashboard-stat-value">{paidOrders}</div><div className="dashboard-stat-trend up"><span className="dashboard-trend-value">{orders.length ? Math.round((paidOrders / orders.length) * 100) : 0}%</span> <span className="dashboard-trend-text">of all invoices</span></div></div><BillingSparkline data={monthlyRevenue} dataKey="paid" accent="blue" /></section><section className="dashboard-stat-card dashboard-home-stat red"><span className="dashboard-stat-icon red"><CalendarDays size={18} strokeWidth={2} /></span><div className="dashboard-stat-content"><div className="dashboard-stat-head"><span className="dashboard-stat-label">Pending invoices</span></div><div className="dashboard-stat-value">{pendingInvoiceCount}</div><div className={`dashboard-stat-trend ${pendingInvoiceCount ? 'down' : 'up'}`}>{pendingInvoiceCount ? 'Needs follow-up' : 'All caught up'}</div></div><BillingSparkline data={monthlyRevenue} dataKey="pending" accent="red" /></section></div>

    <div className="billing-reference-columns"><div className="billing-reference-main">

      {error && <p className="auth-error management-error" role="alert">{error}</p>}

      <section className="management-table-wrap billing-invoices"><div className="billing-filter-row"><div className="billing-filter-heading"><div><h2>{restoring ? 'Archived Invoices' : 'Invoices'} ({filteredOrders.length})</h2><p>{restoring ? 'Restore invoices to the active list.' : statusFilter ? 'Includes archived invoices.' : 'Track and manage your active invoices.'}</p></div>
          {selectedIds.length > 0 && <div className="customer-bulk-actions">
            <span><b><Check size={11} /></b>{selectedIds.length} invoice{selectedIds.length === 1 ? '' : 's'} selected</span>
            <button type="button" disabled={archiveSaving} onClick={() => changeArchive(selectedIds, !restoring)}>
              {restoring ? <><ArchiveRestore size={13} /> Restore</> : <><Archive size={13} /> Archive</>}
            </button>
          </div>}
        </div>
        <div className="billing-filter-controls"><label className="billing-list-search"><Search size={16} /><input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setCurrentPage(1) }} placeholder="Search invoices..." aria-label="Search invoices" /></label><select value={statusFilter} onChange={(event) => { if ((event.target.value === "archived") !== restoring) setCheckedIds([]); setStatusFilter(event.target.value); setCurrentPage(1) }} aria-label="Filter by status"><option value="">Active</option><option value="archived">Archived</option><option value="paid">Paid</option><option value="partial">Pending</option><option value="unpaid">Unpaid</option><option value="overdue">Overdue</option></select><select value={sortOrder} onChange={(event) => { setSortOrder(event.target.value); setCurrentPage(1) }} aria-label="Sort invoices"><option value="latest">Latest</option><option value="oldest">Oldest</option><option value="amount">Highest Amount</option></select></div>
        <label className="billing-mobile-select">{selectPage} Select all on this page</label>
      </div>
      <table className="management-table"><thead><tr><th className="billing-checkbox">{selectPage}</th><th>Invoice</th><th>Customer</th><th>Date</th><th>Amount</th><th>Status</th><th>Actions</th></tr></thead><tbody>{loading ? <tr><td colSpan="7">Loading...</td></tr> : filteredOrders.length === 0 ? <tr><td className="management-empty" colSpan="7">No matching invoices.</td></tr> : paginatedOrders.map((order) => <tr key={order.id}><td className="billing-checkbox">
        {selectableIds.includes(order.id) && <input type="checkbox"
          aria-label={'Select invoice ' + (order.invoice_number || order.id)} disabled={archiveSaving}
          checked={selectedIds.includes(order.id)}
          onChange={event => setCheckedIds(event.target.checked ? [...selectedIds, order.id] : selectedIds.filter(id => id !== order.id))} />}
      </td><td>
        {order.archived_at && !restoring && <small>Archived </small>}
        <strong>{order.invoice_number || `INV-${order.id.slice(0, 4).toUpperCase()}`}</strong></td><td><span className="billing-customer-cell"><span className="billing-customer-avatar">{(order.customers?.name || 'W').charAt(0)}</span><span>{order.customers?.name || 'Walk-in customer'}<small>{getInvoiceItems(order.id).length} items</small></span></span></td><td>{new Date(order.invoice_date || order.sold_at).toLocaleDateString()}</td><td><strong>{formatCurrency(order.total)}</strong></td><td><span className={`billing-payment-status ${getInvoiceDisplayStatus(order, statusAt)}`}>{getInvoiceDisplayStatus(order, statusAt)}</span></td><td className="billing-actions-cell"><button type="button" className="billing-more-button" onClick={(event) => toggleActionMenu(event, order.id)} aria-label="View invoice actions"><Ellipsis size={17} /></button></td></tr>)}</tbody></table><div className="billing-table-footer"><span>Showing {filteredOrders.length ? (activePage - 1) * INVOICES_PER_PAGE + 1 : 0}&ndash;{Math.min(activePage * INVOICES_PER_PAGE, filteredOrders.length)} of {filteredOrders.length} invoices</span><div className="inventory-pagination"><button type="button" onClick={() => { setCurrentPage(activePage - 1) }} disabled={activePage === 1} aria-label="Previous page"><ChevronLeft size={16} /></button>{Array.from({ length: totalPages }, (_, index) => index + 1).map((page) => <button type="button" className={activePage === page ? 'is-active' : ''} onClick={() => { setCurrentPage(page) }} key={page}>{page}</button>)}<button type="button" onClick={() => { setCurrentPage(activePage + 1) }} disabled={activePage === totalPages} aria-label="Next page"><ChevronRight size={16} /></button></div></div></section>

    </div><aside className="billing-reference-aside"><section className="billing-reference-card billing-revenue-card"><div className="billing-aside-card-heading"><h3>Revenue overview</h3><select className="billing-revenue-range" aria-label="Revenue time range" value={revenueMonths} onChange={(event) => setRevenueMonths(Number(event.target.value))}>{[3, 6, 12, 24].map((months) => <option key={months} value={months}>{months} months</option>)}</select></div><strong>{formatCurrency(revenueOverview.total)}</strong><span className="billing-revenue-change">{revenueOverview.change === null ? "No revenue in previous period" : `${revenueOverview.change >= 0 ? "↑" : "↓"} ${Math.abs(revenueOverview.change).toFixed(0)}% vs previous ${revenueMonths} months`}</span><div className="billing-recharts-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={revenueOverview.data} margin={{ top: 10, right: 4, bottom: 0, left: -20 }}><defs><linearGradient id="billing-revenue-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10a466" stopOpacity={0.2} /><stop offset="100%" stopColor="#10a466" stopOpacity={0.01} /></linearGradient></defs><CartesianGrid vertical={false} stroke="#f0eeeb" /><XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} tick={{ fill: '#858b86', fontSize: 9 }} /><YAxis tickLine={false} axisLine={false} tick={{ fill: '#858b86', fontSize: 9 }} tickFormatter={(value) => value >= 1000 ? `₹${Math.round(value / 1000)}K` : `₹${Math.round(value)}`} width={38} /><Tooltip content={renderRevenueTooltip} cursor={{ stroke: '#c9c6c2', strokeDasharray: '3 3' }} /><Area type="monotone" dataKey="revenue" stroke="#10a466" strokeWidth={2.5} fill="url(#billing-revenue-fill)" dot={false} activeDot={{ r: 5, fill: '#10a466', stroke: '#fff', strokeWidth: 2 }} /></AreaChart></ResponsiveContainer></div></section><section className="billing-reference-card billing-payment-card"><h3>Payment status</h3><div className={`billing-donut ${orders.length ? "" : "is-empty"}`} style={{ '--paid': `${orders.length ? (paidOrders / orders.length) * 100 : 0}%`, '--pending': `${orders.length ? ((paidOrders + pendingOrders) / orders.length) * 100 : 0}%`, '--unpaid': `${orders.length ? ((paidOrders + pendingOrders + unpaidOrders) / orders.length) * 100 : 0}%` }}><strong>{orders.length}<small>Invoices</small></strong></div><ul><li><b className="paid-dot" />Paid <span>{paidOrders}</span></li><li><b className="pending-dot" />Pending <span>{pendingOrders}</span></li><li><b className="unpaid-dot" />Unpaid <span>{unpaidOrders}</span></li><li><b className="overdue-dot" />Overdue <span>{overdueOrders}</span></li></ul></section><section className="billing-reference-card billing-growth-card"><span className="billing-growth-icon" aria-hidden="true"><Sparkles size={19} strokeWidth={2} /></span><div className="billing-growth-copy"><strong>Keep growing!</strong><p>Unlock more features for your business.</p><button type="button" onClick={() => navigate('/pricing')}>Explore pricing <ArrowUpRight size={14} /></button></div></section></aside></div>

    </div><DashboardFooter /></section>{actionMenuOpen && actionMenuPosition && (() => {

                const order = orders.find((order) => order.id === actionMenuOpen)

                if (!order) return null

                return createPortal(<div className="billing-action-menu billing-action-menu-fixed dashboard-action-menu-portal" style={actionMenuPosition} onClick={(event) => event.stopPropagation()}><button type="button" onClick={() => { setSelectedInvoice(order); setActionMenuOpen(null); setActionMenuPosition(null) }}>View Invoice</button><button type="button" onClick={() => { setSelectedInvoice(order); setDownloadInvoiceId(order.id); setActionMenuOpen(null); setActionMenuPosition(null) }}>Download PDF</button>{Number(order.paid_amount || 0) < Number(order.total) && <button type="button" onClick={() => { setPaymentInvoice(order); setPaymentAmount(""); setPaymentError(""); setActionMenuOpen(null); setActionMenuPosition(null) }}>Record payment</button>}<button type="button" disabled={archiveSaving} onClick={() => changeArchive([order.id], !order.archived_at)}>{order.archived_at ? "Restore Invoice" : "Archive Invoice"}</button></div>, document.body)

              })()}</div>{selectedInvoice && <StoredInvoiceModal invoice={selectedInvoice} items={getInvoiceItems(selectedInvoice.id)} onClose={() => { setSelectedInvoice(null); setDownloadInvoiceId('') }} autoDownload={downloadInvoiceId === selectedInvoice.id} onDownloadComplete={() => setDownloadInvoiceId('')} business={business} />}{showInvoiceModal && business && <InvoiceModal business={business} initialCustomerId={preselectedCustomerId} onClose={() => { setShowInvoiceModal(false); setRefreshInvoices((value) => value + 1) }} />}{paymentInvoice && <div className="inventory-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !paymentSaving) setPaymentInvoice(null) }}><section className="inventory-modal" role="dialog" aria-modal="true" aria-labelledby="record-payment-title"><form onSubmit={recordPayment}><header className="inventory-modal-header"><div><h2 id="record-payment-title">Record payment</h2><p>{paymentInvoice.customers?.name || "Walk-in customer"} · {paymentInvoice.invoice_number || "Invoice"}</p></div><button type="button" className="inventory-modal-close" aria-label="Close" disabled={paymentSaving} onClick={() => setPaymentInvoice(null)}><X size={18} /></button></header><div className="inventory-modal-body"><p>Invoice total: {formatCurrency(paymentInvoice.total)}<br />Already paid: {formatCurrency(paymentInvoice.paid_amount || 0)}<br /><strong>Balance due: {formatCurrency(Math.max(0, Number(paymentInvoice.total) - Number(paymentInvoice.paid_amount || 0)))}</strong></p><label className="inventory-modal-field"><span>Payment received</span><input type="number" min="0.01" step="0.01" required autoFocus value={paymentAmount} onChange={(event) => setPaymentAmount(event.target.value)} /></label>{paymentError && <p className="auth-error" role="alert">{paymentError}</p>}</div><footer className="inventory-modal-footer"><button type="button" className="inventory-modal-cancel" disabled={paymentSaving} onClick={() => setPaymentInvoice(null)}>Cancel</button><button type="submit" className="inventory-modal-submit" disabled={paymentSaving}>{paymentSaving ? "Saving..." : "Save payment"}</button></footer></form></section></div>}</main>

}



export function StoredInvoiceModal({ invoice, items, onClose, autoDownload, onDownloadComplete, business }) {
  const invoicePaperRef = useRef(null)
  const [downloading, setDownloading] = useState(false)

  async function downloadInvoice() {
    if (!invoicePaperRef.current || downloading) return
    setDownloading(true)
    try {
      await document.fonts.ready
      const canvas = await html2canvas(invoicePaperRef.current, {
        scale: 2,
        backgroundColor: '#ffffff',
        windowWidth: 1200,
        onclone: (documentClone) => {
          const paper = documentClone.querySelector('[data-invoice-export]')
          Object.assign(paper.style, { width: '694px', maxWidth: 'none', boxSizing: 'border-box', border: 'none', boxShadow: 'none', borderRadius: '0' })
        },
      })
      const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
      const margin = 12
      const width = 210 - margin * 2
      const pageHeight = 297 - margin * 2
      const sliceHeight = Math.floor(canvas.width * pageHeight / width)
      for (let offset = 0; offset < canvas.height; offset += sliceHeight) {
        if (offset) pdf.addPage()
        const height = Math.min(sliceHeight, canvas.height - offset)
        const slice = document.createElement('canvas')
        slice.width = canvas.width
        slice.height = height
        slice.getContext('2d').drawImage(canvas, 0, offset, canvas.width, height, 0, 0, canvas.width, height)
        pdf.addImage(slice.toDataURL('image/png'), 'PNG', margin, margin, width, height * width / canvas.width)
      }
      pdf.save(`invoice-${invoice.invoice_number || invoice.id.slice(0, 6)}.pdf`)
    } finally {
      setDownloading(false)
      onDownloadComplete?.()
    }
  }

  useEffect(() => {
    if (autoDownload) downloadInvoice()
  }, [autoDownload])

  return createPortal(<div className="dashboard-activity-backdrop invoice-detail-modal-portal" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>

    <section className="dashboard-activity-modal stored-invoice-modal" role="dialog" aria-modal="true" aria-labelledby="stored-invoice-title">

      <header className="invoice-preview-topbar"><div><h2 id="stored-invoice-title">Invoice {invoice.invoice_number || `#${invoice.id.slice(0, 6).toUpperCase()}`}</h2><p>Saved invoice</p></div><button type="button" className="dashboard-activity-modal-close" onClick={onClose} aria-label="Close invoice"><X size={17} /></button></header>

      <div className="dashboard-activity-modal-body invoice-preview-body"><article ref={invoicePaperRef} data-invoice-export className="invoice-paper"><div className="invoice-paper-brand"><div><h2>{business?.name || 'OPULIT'}</h2></div><div className="invoice-paper-number"><strong>INVOICE</strong><span>#{invoice.invoice_number || invoice.id.slice(0, 6).toUpperCase()}</span></div></div><div className="invoice-bill-to"><span>Bill To</span><strong>{invoice.customers?.name || 'Walk-in customer'}</strong><small>{invoice.customers?.email || invoice.customers?.phone || 'No contact details'}</small></div><div className="invoice-preview-table"><div className="invoice-preview-table-head"><span>#</span><span>Product</span><span>Qty</span><span>Price</span><span>Total</span></div>{items.map((item, index) => <div className="invoice-preview-table-row" key={item.order_id + item.inventory_products?.name}><span>{index + 1}</span><span><strong>{item.inventory_products?.name || 'Product'}</strong><small>SKU: {item.inventory_products?.sku || 'Not set'}</small></span><span>{item.quantity}</span><span>{formatCurrency(item.unit_price)}</span><span>{formatCurrency(Number(item.unit_price) * Number(item.quantity))}</span></div>)}</div><div className="invoice-paper-totals"><b>Total <strong>{formatCurrency(invoice.total)}</strong></b><span>Paid <strong>{formatCurrency(invoice.paid_amount || 0)}</strong></span><span>Balance due <strong>{formatCurrency(Math.max(0, Number(invoice.total) - Number(invoice.paid_amount || 0)))}</strong></span></div><div className="invoice-paper-note"><span>Notes</span><p>{invoice.invoice_notes || '—'}</p></div><div className="invoice-paper-note"><span>Terms & Conditions</span><p>{invoice.invoice_terms || '—'}</p></div></article></div><footer className="invoice-modal-footer"><button type="button" className="inventory-modal-cancel" onClick={onClose}>Close</button><button type="button" className="inventory-modal-submit" onClick={downloadInvoice} disabled={downloading}>{downloading ? 'Preparing PDF...' : 'Download invoice'}</button></footer>

    </section>

  </div>, document.body)

}



export function InvoiceModal({ business, initialCustomerId = '', onClose }) {
  const invoicePaperRef = useRef(null)
  const entitlements = useEntitlements(business.id)
  const [products, setProducts] = useState([])
  const [customers, setCustomers] = useState([])
  const [productId, setProductId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [customerId, setCustomerId] = useState(initialCustomerId)
  const [paymentStatus, setPaymentStatus] = useState('paid')
  const [paidAmount, setPaidAmount] = useState('')
  const [invoiceNumber, setInvoiceNumber] = useState(() => `INV-${Date.now().toString().slice(-6)}`)
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [dueDate, setDueDate] = useState(() => new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10))
  const [paymentTerms, setPaymentTerms] = useState('Net 7 Days')
  const [discount, setDiscount] = useState('0')
  const [notes, setNotes] = useState('Thank you for your business!')
  const [terms, setTerms] = useState('1. Payment is due within 7 days.\n2. Goods once sold cannot be returned.')
  const [invoice, setInvoice] = useState(null)
  const [designOpen, setDesignOpen] = useState(false)
  const [invoiceAccent, setInvoiceAccent] = useState('#171819')
  const [designText, setDesignText] = useState({ businessName: '', title: 'INVOICE', notes: '', terms: '' })
  const [designFont, setDesignFont] = useState('helvetica')
  const [shareOptionsOpen, setShareOptionsOpen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [showCustomerForm, setShowCustomerForm] = useState(false)
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', email: '' })
  const [customerSaving, setCustomerSaving] = useState(false)

  useEffect(() => {
    let active = true
    async function loadOptions() {
      const [productsResult, customersResult] = await Promise.all([
        supabase.from('inventory_products').select('id, name, sku, image_url, quantity, selling_price, cost_price').eq('business_id', business.id).order('name'),
        supabase.from('customers').select('id, name, phone, email').eq('business_id', business.id).order('name'),
      ])
      if (!active) return
      setProducts(productsResult.data || [])
      setCustomers(customersResult.data || [])
      setError(productsResult.error?.message || customersResult.error?.message || '')
      setLoading(false)
    }
    loadOptions()
    return () => { active = false }
  }, [business.id])

  useEffect(() => {
    function closeOnEscape(event) {
      if (event.key === 'Escape') onClose()
    }
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [onClose])

  const selectedProduct = products.find((product) => product.id === productId)
  const selectedCustomer = customers.find((customer) => customer.id === customerId)
  const saleQuantity = Number(quantity) || 0
  const subtotal = (Number(selectedProduct?.selling_price) || 0) * saleQuantity
  const discountAmount = Math.round(subtotal * Math.min(100, Math.max(0, Number(discount) || 0))) / 100
  const total = subtotal - discountAmount

  async function addCustomer() {
    if (!newCustomer.name.trim()) return
    setCustomerSaving(true)
    setError('')
    const { data: customer, error: customerError } = await supabase.from('customers').insert({
      business_id: business.id,
      name: newCustomer.name.trim(),
      phone: newCustomer.phone.trim() || null,
      email: newCustomer.email.trim() || null,
    }).select('id, name, phone, email').single()
    if (customerError) {
      setError(customerError.message)
      setCustomerSaving(false)
      return
    }
    setCustomers((current) => [...current, customer].sort((first, second) => first.name.localeCompare(second.name)))
    setCustomerId(customer.id)
    setNewCustomer({ name: '', phone: '', email: '' })
    setShowCustomerForm(false)
    setCustomerSaving(false)
  }

  async function createInvoice(event) {
    event.preventDefault()
    if (!selectedProduct || saleQuantity < 1 || saleQuantity > selectedProduct.quantity) {
      setError('Select a product and a valid quantity in stock.')
      return
    }
    if (paymentStatus === 'partial' && (!Number.isFinite(Number(paidAmount)) || Number(paidAmount) <= 0 || Number(paidAmount) >= total || Math.abs(Number(paidAmount) * 100 - Math.round(Number(paidAmount) * 100)) > 0.000001)) {
      setError('Enter a partial payment greater than zero and less than the invoice total, with at most two decimal places.')
      return
    }
    setSaving(true)
    setError('')
    const { data: order, error: orderError } = await supabase.rpc('record_sale', {
      p_business_id: business.id,
      p_product_id: selectedProduct.id,
      p_quantity: saleQuantity,
      p_customer_id: customerId || null,
      p_payment_status: paymentStatus,
      p_paid_amount: paymentStatus === 'paid' ? total : paymentStatus === 'unpaid' ? 0 : Number(paidAmount) || 0,
    })
    if (orderError) {
      setError(orderError.message)
      setSaving(false)
      return
    }
    let savedOrder = order
    if (discountAmount > 0) {
      const { data: updatedOrder, error: discountError } = await supabase.from('sales_orders').update({
        subtotal,
        total,
        paid_amount: paymentStatus === 'paid' ? total : Number(paidAmount) || 0,
      }).eq('id', order.id).select().single()
      if (discountError) {
        setError(discountError.message)
        setSaving(false)
        return
      }
      savedOrder = updatedOrder
    }
    const { data: storedInvoice, error: invoiceError } = await supabase.from('sales_orders').update({
      invoice_number: invoiceNumber,
      invoice_date: invoiceDate,
      due_date: dueDate || null,
      payment_terms: paymentTerms,
      discount_amount: discountAmount,
      invoice_notes: notes,
      invoice_terms: terms,
    }).eq('id', savedOrder.id).select().single()
    if (invoiceError) {
      setError(invoiceError.message)
      setSaving(false)
      return
    }
    setDesignText({ businessName: business.name || 'OPULIT', title: 'INVOICE', notes, terms })
    setInvoice({ order: storedInvoice, product: selectedProduct, quantity: saleQuantity, customer: selectedCustomer, invoiceNumber, invoiceDate, dueDate, paymentTerms, discountAmount, notes, terms })
    setSaving(false)
  }

  async function createInvoicePdf() {
    if (!invoicePaperRef.current) throw new Error('Invoice preview is unavailable.')
    await document.fonts.ready
    const canvas = await html2canvas(invoicePaperRef.current, {
      scale: 2, backgroundColor: '#ffffff', windowWidth: 1200,
      onclone: (doc) => {
        const paper = doc.querySelector('[data-invoice-export]')
        Object.assign(paper.style, { width: '694px', maxWidth: 'none', boxSizing: 'border-box', border: 'none', boxShadow: 'none', borderRadius: '0' })
      },
    })
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
    const margin = 12
    const width = 210 - margin * 2
    const pageHeight = 297 - margin * 2
    const sliceHeight = Math.floor(canvas.width * pageHeight / width)
    for (let offset = 0; offset < canvas.height; offset += sliceHeight) {
      if (offset) pdf.addPage()
      const height = Math.min(sliceHeight, canvas.height - offset)
      const slice = document.createElement('canvas')
      slice.width = canvas.width
      slice.height = height
      slice.getContext('2d').drawImage(canvas, 0, offset, canvas.width, height, 0, 0, canvas.width, height)
      pdf.addImage(slice.toDataURL('image/png'), 'PNG', margin, margin, width, height * width / canvas.width)
    }
    return pdf
  }

  async function downloadInvoice() {
    try { (await createInvoicePdf()).save(`invoice-${invoice.invoiceNumber}.pdf`) }
    catch { setError('Could not generate the PDF. Please try again.') }
  }

  async function printInvoice() {
    try {
      const pdf = await createInvoicePdf()
      pdf.autoPrint()
      window.open(pdf.output('bloburl'), '_blank')
    } catch { setError('Could not prepare the invoice for printing. Please try again.') }
  }

  async function archiveInvoice() {
    if (!invoice || saving) return
    setSaving(true)
    setError('')
    try {
      const changes = await updateInvoiceArchive(supabase, business.id, [invoice.order.id], true)
      if (!changes.size) throw new Error('Could not archive invoice.')
      onClose()
    } catch (err) {
      setError(err.message || 'Could not archive invoice.')
      setSaving(false)
    }
  }

  async function shareInvoice() {
    if (!invoice) return
    const invoiceNumber = invoice.invoiceNumber
    const canShareWhatsApp = entitlements.hasFeature('whatsapp_billing')
    const canShareEmail = entitlements.hasFeature('email_billing')
    const message = `Hi${invoice.customer?.name ? ` ${invoice.customer.name}` : ''}, your invoice #${invoiceNumber} from ${business.name} is ₹${Number(invoice.order.total).toLocaleString('en-IN')}.`
    let pdfBlob
    try { pdfBlob = (await createInvoicePdf()).output('blob') }
    catch { setError('Could not generate the PDF. Please try again.'); return }
    const pdfFile = new File([pdfBlob], `invoice-${invoiceNumber}.pdf`, { type: 'application/pdf' })
    if ((canShareWhatsApp || canShareEmail) && navigator.share && navigator.canShare?.({ files: [pdfFile] })) {
      try {
        await navigator.share({ title: `Invoice #${invoiceNumber}`, text: message, files: [pdfFile] })
        return
      } catch (shareError) {
        if (shareError.name === 'AbortError') return
      }
    }
    setShareOptionsOpen(true)
  }

  return createPortal(<div className="dashboard-activity-backdrop invoice-modal-portal" role="presentation" onMouseDown={(event) => {
    if (event.target === event.currentTarget) onClose()
  }}>
    <section className={`dashboard-activity-modal invoice-modal ${invoice ? 'invoice-printable' : ''}`} role="dialog" aria-modal="true" aria-labelledby="create-invoice-title">
      {!invoice ? <form onSubmit={createInvoice}>
        <header className="invoice-create-header">
          <div><h2 id="create-invoice-title">Create Invoice</h2><p>Fill in the details below to create and send an invoice.</p></div>
          <button type="button" className="dashboard-activity-modal-close" aria-label="Close invoice" onClick={onClose}><X size={17} aria-hidden="true" /></button>
        </header>
        <div className="dashboard-activity-modal-body invoice-form-body" data-lenis-prevent>
          {loading ? <p className="dashboard-activity-empty">Loading products and customers...</p> : <>
            <InvoiceFormSection number="1" title="Customer Details" action="+ Add New Customer" onAction={() => setShowCustomerForm((current) => !current)}>
              {showCustomerForm && <div className="invoice-new-customer">
                <div className="invoice-new-customer-heading"><strong>Add New Customer</strong><button type="button" onClick={() => setShowCustomerForm(false)}>Cancel</button></div>
                <div className="invoice-form-grid">
                  <label className="invoice-wide-field"><span>Name *</span><input required autoFocus value={newCustomer.name} onChange={(event) => setNewCustomer((current) => ({ ...current, name: event.target.value }))} /></label>
                  <label className="invoice-wide-field"><span>Phone</span><input type="tel" value={newCustomer.phone} onChange={(event) => setNewCustomer((current) => ({ ...current, phone: event.target.value }))} /></label>
                  <label className="invoice-wide-field"><span>Email</span><input type="email" value={newCustomer.email} onChange={(event) => setNewCustomer((current) => ({ ...current, email: event.target.value }))} /></label>
                </div>
                <button className="invoice-add-customer-submit" type="button" onClick={addCustomer} disabled={customerSaving}>{customerSaving ? 'Saving...' : 'Save Customer'}</button>
              </div>}
              <label className="invoice-wide-field"><span>Customer</span><select value={customerId} onChange={(event) => setCustomerId(event.target.value)}><option value="">Walk-in customer</option>{customers.map((customer) => <option value={customer.id} key={customer.id}>{customer.name}{customer.phone ? ` · ${customer.phone}` : ''}</option>)}</select></label>
              <div className="invoice-address"><span>Billing Address</span><strong>{selectedCustomer ? `${selectedCustomer.name}${selectedCustomer.email ? ` · ${selectedCustomer.email}` : ''}` : 'Walk-in customer'}</strong><small>{selectedCustomer?.phone || 'No address added'}</small></div>
            </InvoiceFormSection>
            <InvoiceFormSection number="2" title="Invoice Details">
              <div className="invoice-form-grid">
                <label className="invoice-wide-field"><span>Invoice Number *</span><input required value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} /></label>
                <label className="invoice-wide-field"><span>Invoice Date *</span><input required type="date" value={invoiceDate} onChange={(event) => setInvoiceDate(event.target.value)} /></label>
                <label className="invoice-wide-field"><span>Due Date</span><input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></label>
                <label className="invoice-wide-field"><span>Payment Terms</span><select value={paymentTerms} onChange={(event) => setPaymentTerms(event.target.value)}><option>Net 7 Days</option><option>Due on Receipt</option><option>Net 15 Days</option><option>Net 30 Days</option></select></label>
              </div>
            </InvoiceFormSection>
            <InvoiceFormSection number="3" title="Add Products">
              <label className="invoice-wide-field"><span>Product</span><select required value={productId} onChange={(event) => setProductId(event.target.value)}><option value="">Search products by name or SKU...</option>{products.map((product) => <option value={product.id} key={product.id}>{product.name} ({product.quantity} in stock)</option>)}</select></label>
              {selectedProduct && <div className="invoice-product-row"><span className="invoice-product-thumb">{selectedProduct.image_url ? <img src={selectedProduct.image_url} alt="" /> : <Package size={14} />}</span><strong className="invoice-product-name">{selectedProduct.name}<small>SKU: {selectedProduct.sku || 'Not set'}</small></strong><span className="invoice-product-price">{formatCurrency(selectedProduct.selling_price)}</span><label className="invoice-product-quantity"><span>Quantity</span><input aria-label="Product quantity" min="1" max={selectedProduct.quantity} type="number" value={quantity} onChange={(event) => setQuantity(event.target.value)} /></label><label className="invoice-discount"><span>Discount</span><input aria-label="Discount percentage" min="0" max="100" type="number" value={discount} onChange={(event) => setDiscount(event.target.value)} />%</label><strong className="invoice-product-total">{formatCurrency(total)}</strong></div>}
              {selectedProduct && <p className="invoice-add-product">+ Add Product</p>}
            </InvoiceFormSection>
            <InvoiceFormSection number="4" title="Payment">
              <div className="invoice-form-grid">
                <label className="invoice-wide-field"><span>Payment status</span><select value={paymentStatus} onChange={(event) => setPaymentStatus(event.target.value)}><option value="paid">Paid in full</option><option value="unpaid">Unpaid</option><option value="partial">Partially paid</option></select></label>
                {paymentStatus === 'partial' && <label className="invoice-wide-field"><span>Amount received</span><input type="number" min="0.01" step="0.01" required value={paidAmount} onChange={(event) => setPaidAmount(event.target.value)} /></label>}
              </div>
              <div className="invoice-address"><span>Balance due</span><strong>{formatCurrency(Math.max(0, total - (paymentStatus === 'paid' ? total : paymentStatus === 'partial' ? Number(paidAmount) || 0 : 0)))}</strong></div>
            </InvoiceFormSection>
            <InvoiceFormSection number="5" title="Additional Options">
              <label className="invoice-wide-field"><span>Notes (Optional)</span><textarea value={notes} onChange={(event) => setNotes(event.target.value)} /></label>
              <label className="invoice-wide-field"><span>Terms & Conditions (Optional)</span><textarea value={terms} onChange={(event) => setTerms(event.target.value)} /></label>
            </InvoiceFormSection>
            {error && <p className="auth-error" role="alert">{error}</p>}
          </>}
        </div>
        <footer className="invoice-modal-footer"><button type="button" className="inventory-modal-cancel" onClick={onClose}>Cancel</button><button type="submit" className="inventory-modal-submit" disabled={saving || loading}>{saving ? 'Creating...' : 'Create & Send Invoice'}</button></footer>
      </form> : <>
        <header className="invoice-preview-topbar">
          <div><h2>Invoice Preview</h2><p>This is how the invoice will look.</p></div>
          <div className="invoice-preview-tabs"><button type="button" className={!designOpen ? 'is-active' : ''} onClick={() => setDesignOpen(false)}>Preview</button><button type="button" className={designOpen ? 'is-active' : ''} aria-expanded={designOpen} onClick={() => setDesignOpen(true)}>Edit Design</button></div>
          <button type="button" className="dashboard-activity-modal-close" aria-label="Close invoice" onClick={onClose}><X size={17} aria-hidden="true" /></button>
        </header>
        <div className="dashboard-activity-modal-body invoice-preview-body" data-lenis-prevent>
          {designOpen && <div className="invoice-design-editor"><div className="invoice-design-controls"><div><strong>Accent color</strong><span>Choose a color for the headings.</span></div><div className="invoice-design-colors">{[['Charcoal', '#171819'], ['Green', '#176b4b'], ['Blue', '#2455a4'], ['Plum', '#754477'], ['Terracotta', '#a34f32']].map(([name, color]) => <button key={color} type="button" aria-label={name} aria-pressed={invoiceAccent === color} onClick={() => setInvoiceAccent(color)} style={{ backgroundColor: color }} />)}</div></div><div className="invoice-design-fields"><label>Font<select value={designFont} onChange={(event) => setDesignFont(event.target.value)}><option value="helvetica">Modern</option><option value="times">Classic</option><option value="courier">Monospace</option></select></label><label>Business name<input maxLength={40} value={designText.businessName} onChange={(event) => setDesignText({ ...designText, businessName: event.target.value })} /></label><label>Invoice title<input maxLength={20} value={designText.title} onChange={(event) => setDesignText({ ...designText, title: event.target.value })} /></label><label>Notes<textarea maxLength={200} value={designText.notes} onChange={(event) => setDesignText({ ...designText, notes: event.target.value })} /></label><label>Terms &amp; conditions<textarea maxLength={400} value={designText.terms} onChange={(event) => setDesignText({ ...designText, terms: event.target.value })} /></label><p>These design edits apply to this preview and its PDF; saved invoice details remain unchanged.</p></div></div>}
          <article ref={invoicePaperRef} data-invoice-export className="invoice-paper" style={{ '--invoice-accent': invoiceAccent, fontFamily: designFont === 'times' ? 'Georgia, serif' : designFont === 'courier' ? 'monospace' : 'Arial, sans-serif' }}>
            <div className="invoice-paper-brand"><div><h2>{designText.businessName || 'OPULIT'}</h2></div><div className="invoice-paper-number"><strong>{designText.title || 'INVOICE'}</strong><span>#{invoice.invoiceNumber}</span></div></div>
            <div className="invoice-paper-meta"><span><b>Invoice Date</b>{invoice.invoiceDate}</span><span><b>Due Date</b>{invoice.dueDate}</span><span><b>Payment Terms</b>{invoice.paymentTerms}</span></div>
            <div className="invoice-bill-to"><span>Bill To</span><strong>{invoice.customer?.name || 'Walk-in customer'}</strong><small>{invoice.customer?.email || invoice.customer?.phone || 'No contact details'}</small></div>
            <div className="invoice-preview-table"><div className="invoice-preview-table-head"><span>#</span><span>Product</span><span>Qty</span><span>Price (₹)</span><span>Total (₹)</span></div><div className="invoice-preview-table-row"><span>1</span><span><strong>{invoice.product.name}</strong><small>SKU: {invoice.product.sku || 'Not set'}</small></span><span>{invoice.quantity}</span><span>{Number(invoice.product.selling_price).toLocaleString('en-IN')}</span><span>{Number(invoice.order.total).toLocaleString('en-IN')}</span></div></div>
            <div className="invoice-paper-totals"><span>Subtotal <strong>{formatCurrency(invoice.order.subtotal || invoice.order.total)}</strong></span><span>Discount <strong>- {formatCurrency(invoice.discountAmount)}</strong></span><span>Tax <strong>{formatCurrency(0)}</strong></span><b>Total <strong>{formatCurrency(invoice.order.total)}</strong></b><span>Paid <strong>{formatCurrency(invoice.order.paid_amount || 0)}</strong></span><span>Balance due <strong>{formatCurrency(Math.max(0, Number(invoice.order.total) - Number(invoice.order.paid_amount || 0)))}</strong></span></div>
            <div className="invoice-paper-note"><span>Notes</span><p>{designText.notes}</p></div>
            <div className="invoice-paper-note"><span>Terms & Conditions</span><p>{designText.terms}</p></div>
          </article>
        </div>
        {(error || entitlements.error) && <p className="auth-error" role="alert">{error || `Could not verify invoice-sharing access: ${entitlements.error}`}</p>}
        {shareOptionsOpen && <div className="invoice-share-options" role="region" aria-label="Share invoice options"><div><strong>Share invoice</strong><p>Download the PDF, then attach it to your message.</p></div><div className="invoice-share-buttons"><button type="button" onClick={downloadInvoice}>Download PDF</button>{entitlements.hasFeature('whatsapp_billing') && invoice.customer?.phone && <a href={`https://wa.me/${invoice.customer.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi ${invoice.customer.name || ''}, here is invoice #${invoice.invoiceNumber} from ${business.name}.`)}`} target="_blank" rel="noreferrer">WhatsApp</a>}{entitlements.hasFeature('email_billing') && invoice.customer?.email && <a href={`mailto:${invoice.customer.email}?subject=${encodeURIComponent(`Invoice #${invoice.invoiceNumber}`)}&body=${encodeURIComponent(`Please find invoice #${invoice.invoiceNumber} attached.`)}`}>Email</a>}<button type="button" onClick={() => setShareOptionsOpen(false)}>Close</button></div></div>}
        {!entitlements.loading && !entitlements.error && !entitlements.hasFeature('whatsapp_billing') && !entitlements.hasFeature('email_billing') && <p className="auth-error" role="status">Invoice sharing is not included in this business plan.</p>}
        <footer className="invoice-modal-footer"><button type="button" className="invoice-archive-button" onClick={archiveInvoice} disabled={saving}>{saving ? "Archiving..." : "Archive"}</button><button type="button" className="inventory-modal-cancel" onClick={onClose}>Done</button><button type="button" className="inventory-modal-cancel" onClick={printInvoice}>Print</button><button type="button" className="inventory-modal-cancel" onClick={downloadInvoice}>Save as PDF</button><button type="button" className="inventory-modal-submit" onClick={shareInvoice} disabled={entitlements.loading || (!entitlements.hasFeature('whatsapp_billing') && !entitlements.hasFeature('email_billing'))}>Send Invoice</button></footer>
      </>}
    </section>
  </div>, document.body)
}

function InvoiceFormSection({ number, title, action, onAction, children }) {
  return <section className="invoice-form-section">
    <div className="invoice-form-section-heading"><h3><span>{number}</span>{title}</h3>{action && <button type="button" onClick={onAction}>{action}</button>}</div>
    <div className="invoice-form-section-content">{children}</div>
  </section>
}

