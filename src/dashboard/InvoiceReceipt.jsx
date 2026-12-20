import { localDate } from '../lib/localDate'
import '../../css/invoiceReceipt.css'

const amount = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export default function InvoiceReceipt({ paperRef, business, order, items, design = {}, style }) {
  const profile = business?.invoice_profile || {}
  const sold = new Date(order.sold_at || order.created_at || '')
  const validTime = Number.isFinite(sold.getTime())
  const date = order.invoice_date || (validTime ? localDate(sold) : '')
  const customer = order.customers
  const total = Number(order.total)
  const paid = Number(order.paid_amount ?? (order.payment_status === 'paid' ? total : 0))
  const discount = Number(order.discount_amount || 0)
  const note = design.notes ?? order.invoice_notes
  const terms = design.terms ?? order.invoice_terms

  return <article className="invoice-receipt" ref={paperRef} style={style}>
    <div className="receipt-brand">
      {profile.logo && <img src={profile.logo} alt="" />}
      <strong>{design.businessName || business?.name || 'Opulit'}</strong>
      {profile.address && <div>{profile.address}</div>}
      {profile.phone && <div>Ph. {profile.phone}</div>}
      {profile.gstin && <div>GSTIN {profile.gstin}</div>}
      {profile.details && <div>{profile.details}</div>}
    </div>
    <div className="receipt-meta">
      {date && <div>Date &nbsp;{date.split('-').reverse().join('-')} &nbsp;
        {validTime && sold.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}
      </div>}
      <div>{design.title || 'INVOICE'} #{order.invoice_number || order.id.slice(0, 6).toUpperCase()}</div>
      {customer?.name && <div>Bill to {customer.name}</div>}
      {(customer?.email || customer?.phone) && <div>{customer.email || customer.phone}</div>}
      {paid < total && order.due_date && <div>Due {order.due_date.split('-').reverse().join('-')}</div>}
      {paid < total && order.payment_terms && <div>{order.payment_terms}</div>}
    </div>
    <table>
      <thead><tr><th>Item name</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
      <tbody>{items.map((item, index) => <tr key={index}>
        <td>{item.inventory_products?.name || 'Product'}</td>
        <td>{item.quantity}</td>
        <td>{amount.format(item.unit_price)}</td>
        <td>{amount.format(item.quantity * item.unit_price)}</td>
      </tr>)}</tbody>
    </table>
    <div className="receipt-totals">
      {discount > 0 && <>
        <div>Subtotal <span>{amount.format(order.subtotal ?? total + discount)}</span></div>
        <div>Discount <span>−{amount.format(discount)}</span></div>
      </>}
      <div className="receipt-grand">Grand total <span>₹{amount.format(total)}</span></div>
      <div>Paid <span>₹{amount.format(paid)}</span></div>
      {paid < total && <div>Balance due <span>₹{amount.format(total - paid)}</span></div>}
    </div>
    {(profile.email || profile.contact || terms || note) && <div className="receipt-end">
      {profile.email && <div>{profile.email}</div>}
      {profile.contact && <div>{profile.contact}</div>}
      {terms && <div className="receipt-terms">{terms}</div>}
      {note && <div>{note}</div>}
    </div>}
  </article>
}
