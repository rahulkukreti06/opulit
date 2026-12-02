export function isInvoiceOverdue(invoice, now = new Date()) {
  if (!invoice.due_date || Number(invoice.total || 0) <= Number(invoice.paid_amount || 0)) return false
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return /^\d{4}-\d{2}-\d{2}$/.test(invoice.due_date) && invoice.due_date < today
}

export function getInvoiceDisplayStatus(invoice, now) {
  return isInvoiceOverdue(invoice, now) ? 'overdue' : invoice.payment_status
}
