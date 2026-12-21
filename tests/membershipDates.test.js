import test from 'node:test'
import assert from 'node:assert/strict'
import { dateForDuration, renewalDate } from '../src/dashboard/membershipDates.js'

test('calendar plans clamp month ends and day plans keep local dates', () => {
  assert.equal(dateForDuration('2024-01-31', 1), '2024-02-29')
  assert.equal(dateForDuration('2026-01-31', 1), '2026-02-28')
  assert.equal(dateForDuration('2026-12-30', 2, 'days'), '2027-01-01')
})

test('early renewal preserves remaining days and late renewal starts on payment', () => {
  const member = { paid_monthly: true, next_payment_due_at: '2026-03-20' }
  assert.equal(renewalDate(member, '2026-03-15', { months: 1 }), '2026-04-20')
  assert.equal(renewalDate(member, '2026-03-23', { months: 1 }), '2026-04-23')
  assert.equal(renewalDate(member, '2026-03-23', null), '')
  assert.equal(renewalDate({ ...member, paid_monthly: false }, '2026-03-15', { months: 1 }), '2026-03-20')
})
