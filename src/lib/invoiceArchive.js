import { getInvoiceDisplayStatus } from './invoiceStatus.js'

export function matchesInvoiceFilter(order, filter, now) {
  if (!filter) return !order.archived_at
  if (filter === 'archived') return Boolean(order.archived_at)
  // Payment follow-up must include archived sales.
  return getInvoiceDisplayStatus(order, now) === filter
}

export async function updateInvoiceArchive(client, businessId, ids, archive) {
  const { data, error } = await client.from('sales_orders')
    .update({ archived_at: archive ? new Date().toISOString() : null })
    .eq('business_id', businessId)
    .in('id', ids)
    .select('id, archived_at')
  if (error) throw error
  return new Map(data.map(row => [row.id, row.archived_at]))
}
