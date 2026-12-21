import test from 'node:test'
import assert from 'node:assert/strict'
import { searchDashboard } from '../src/dashboard/searchDashboard.js'

const members = [
  { id: 'a', name: 'Anita Rao', phone: '+91 98765-43210', email: 'Rao@example.com' },
  { id: 'b', name: 'Anita Rao', phone: null, email: null },
]

test('members with the same name retain separate identities', () => {
  assert.deepEqual(searchDashboard([], members, 'anita').map(item => item.id), ['a', 'b'])
  assert.equal(searchDashboard([], members, '').length, 0)
})

test('member search handles formatted phones and mixed-case emails', () => {
  assert.equal(searchDashboard([], members, '9876543210')[0].id, 'a')
  assert.equal(searchDashboard([], members, 'rao@')[0].contact, 'Rao@example.com')
})

test('an exact member match stays visible among partial customer matches', () => {
  const customers = Array.from({ length: 12 }, (_, id) => ({ id, label: 'Anita Rao ' + id, type: 'Customer' }))
  const results = searchDashboard(customers, members, 'anita rao')
  assert.equal(results.length, 10)
  assert.equal(results[0].type, 'Member')
  assert.equal(results[2].type, 'Customer')
})
