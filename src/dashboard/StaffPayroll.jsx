import { useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { supabase } from '../lib/supabase'

const money = (value) => `₹${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export default function StaffPayroll({ business, staff, payments, month, setMonth, onRecorded, onClose, unavailable }) {
  const [staffId, setStaffId] = useState(staff[0]?.id || '')
  const [amount, setAmount] = useState('')
  const [paidAt, setPaidAt] = useState(today)
  const [method, setMethod] = useState('Bank transfer')
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const member = staff.find((item) => item.id === staffId)
  const monthPayments = payments.filter((payment) => payment.payroll_month.slice(0, 7) === month)
  const paid = monthPayments.filter((payment) => payment.staff_id === staffId).reduce((sum, payment) => sum + Number(payment.amount), 0)
  const remaining = Math.max(0, Number(member?.salary || 0) - paid)
  async function submit(event) {
    event.preventDefault()
    if (!business || !member || !month || Number(amount) <= 0) return
    setSaving(true); setError('')
    const { data, error: saveError } = await supabase.from('staff_payments').insert({ business_id: business.id, staff_id: member.id, staff_name: member.name, payroll_month: `${month}-01`, amount: Number(amount), paid_at: paidAt, method, note: note.trim() || null }).select().single()
    if (saveError) setError(saveError.message)
    else { onRecorded(data); setAmount(''); setNote('') }
    setSaving(false)
  }
  return createPortal(<div className="staff-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !saving && onClose()}><section className="staff-modal staff-payroll-modal" role="dialog" aria-modal="true" aria-label="Payroll overview">
    <header><div><span className="staff-modal-eyebrow">Payroll</span><h2>Record payment</h2><p>Record payments against a payroll month.</p></div><button type="button" aria-label="Close" onClick={onClose}><X size={19} /></button></header>
    <div className="staff-payroll-body" data-lenis-prevent tabIndex={0}><label className="staff-payroll-month">Payroll month<input type="month" required value={month} onChange={(event) => setMonth(event.target.value)} /></label>
    {unavailable ? <p className="staff-error" role="alert">Payroll data is unavailable. {unavailable}</p> : <><form onSubmit={submit} className="staff-payroll-form"><label>Staff member<select required value={staffId} onChange={(event) => setStaffId(event.target.value)}><option value="">Select staff</option>{staff.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div className="staff-payroll-balance"><div><span>Monthly salary</span><strong>{money(member?.salary)}</strong></div><div><span>Paid</span><strong>{money(paid)}</strong></div><div><span>Remaining</span><strong>{money(remaining)}</strong></div><small>Balances use the current salary, including for past months.</small></div><div className="staff-payroll-fields"><label>Amount<input required type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} /></label><label>Payment date<input required type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} /></label><label>Method<select value={method} onChange={(event) => setMethod(event.target.value)}><option>Bank transfer</option><option>UPI</option><option>Cash</option><option>Other</option></select></label><label>Note (optional)<input value={note} onChange={(event) => setNote(event.target.value)} /></label></div>{error && <p className="staff-error" role="alert">{error}</p>}<button className="staff-add-button" type="submit" disabled={saving || !member || !month}>{saving ? 'Saving…' : 'Record payment'}</button></form></>}
    </div><footer><button type="button" className="staff-secondary-button" onClick={onClose}>Close</button></footer></section></div>, document.body)
}
