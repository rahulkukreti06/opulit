import test from 'node:test'
import assert from 'node:assert/strict'
import { calculateInvoice } from '../src/lib/invoiceLines.js'

const first = { product: { id: 'a', selling_price: '10.05' }, quantity: '1', discount: '10' }
const second = { product: { id: 'b', selling_price: '20' }, quantity: '2', discount: '0' }

test('invoice totals include each quantity and round each discount to paise', () => {
  const result = calculateInvoice([first, second])
  assert.equal(result.total, 49.04)
  assert.equal(result.discountAmount, 1.01)
  assert.deepEqual(result.items.map(item => [item.inventory_products.id, item.quantity, item.lineTotal]),
    [['a', 1, 9.04], ['b', 2, 40]])
})

test('changing quantities and removing lines recalculates the invoice', () => {
  assert.equal(calculateInvoice([first, { ...second, quantity: '3' }]).total, 69.04)
  assert.equal(calculateInvoice([first]).total, 9.04)
  assert.deepEqual(calculateInvoice([]), { items: [], total: 0, discountAmount: 0 })
})
