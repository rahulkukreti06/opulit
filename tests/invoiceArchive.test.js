import test from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { matchesInvoiceFilter, updateInvoiceArchive } from '../src/lib/invoiceArchive.js'

test('archive changes list visibility while preserving payment filters', () => {
  const now = new Date(2026, 11, 18)
  for (const status of ['unpaid', 'partial', 'paid', 'overdue']) {
    const sale = {
      total: 100, paid_amount: status === 'paid' ? 100 : status === 'partial' ? 50 : 0,
      payment_status: status === 'overdue' ? 'unpaid' : status,
      due_date: status === 'overdue' ? '2026-12-17' : null,
      archived_at: null,
    }
    const archived = { ...sale, archived_at: now.toISOString() }
    assert.equal(matchesInvoiceFilter(sale, '', now), true)
    assert.equal(matchesInvoiceFilter(archived, '', now), false)
    assert.equal(matchesInvoiceFilter(sale, 'archived', now), false)
    assert.equal(matchesInvoiceFilter(archived, 'archived', now), true)
    assert.equal(matchesInvoiceFilter(archived, status, now), true)
    assert.equal(matchesInvoiceFilter(archived, 'paid', now), status === 'paid')
  }
})

test('single and bulk actions only patch archived_at for the requested business and IDs', async () => {
  const requests = []
  const client = createClient('https://example.invalid', 'test', {
    auth: { persistSession: false },
    global: { fetch: async (url, options) => {
      const body = JSON.parse(options.body)
      requests.push({ url: new URL(url), method: options.method, body })
      return Response.json([{ id: 'a', ...body }])
    } },
  })
  for (const ids of [['a'], ['a', 'b']]) {
    for (const archive of [true, false]) {
      const result = await updateInvoiceArchive(client, 'shop', ids, archive)
      assert.equal(requests.length, 1)
      const { url, method, body } = requests.pop()
      assert.equal(method, 'PATCH')
      assert.equal(url.pathname, '/rest/v1/sales_orders')
      assert.equal(url.searchParams.get('business_id'), 'eq.shop')
      assert.equal(url.searchParams.get('id'), 'in.(' + ids.join(',') + ')')
      assert.deepEqual(Object.keys(body), ['archived_at'])
      if (archive) assert.ok(Number.isFinite(Date.parse(body.archived_at)))
      else assert.equal(body.archived_at, null)
      assert.deepEqual([...result], [['a', body.archived_at]])
    }
  }
})
