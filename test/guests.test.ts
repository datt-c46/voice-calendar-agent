import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { EventGuest } from '../src/shared/backend'
import {
  addressesNotIn,
  guestName,
  readAddresses,
  withGuests,
  withoutGuests
} from '../src/renderer/src/utils/guests'

const lan: EventGuest = { email: 'lan@example.com', name: 'Lan Nguyễn', response: 'yes' }
const nam: EventGuest = { email: 'Nam@example.com', response: 'none' }

describe('readAddresses', () => {
  const read = (typed: string): [string[], string] => {
    const { addresses, rest } = readAddresses(typed)
    return [addresses, rest]
  }

  it('finds addresses as they are typed and pasted, each once', () => {
    assert.deepEqual(read(' Lan@Example.com '), [['lan@example.com'], ''])
    assert.deepEqual(read('lan@example.com, nam@example.com;lan@example.com'), [
      ['lan@example.com', 'nam@example.com'],
      ''
    ])
    assert.deepEqual(read('lan@example.com nam@example.com'), [
      ['lan@example.com', 'nam@example.com'],
      ''
    ])
    assert.deepEqual(read('"Nguyễn, Lan" <lan@example.com>'), [['lan@example.com'], '"Nguyễn'])
    assert.deepEqual(read('Lan Nguyễn <lan@example.com>,\nNam <nam@example.com>'), [
      ['lan@example.com', 'nam@example.com'],
      ''
    ])
    assert.deepEqual(read(''), [[], ''])
    assert.deepEqual(read(' , '), [[], ''])
  })

  it('leaves over what is no address', () => {
    for (const bad of [
      'Lan',
      'lan@',
      '@example.com',
      'lan@home',
      'lan@@example.com',
      'lan@example.',
      'lan@example.c',
      'mailto:lan@example.com',
      '(lan@example.com)'
    ])
      assert.deepEqual(read(bad), [[], bad])
    assert.deepEqual(read(`${'a'.repeat(250)}@example.com`)[0], [])
    assert.deepEqual(read('lan@example.com, Nam'), [['lan@example.com'], 'Nam'])
  })

  it('reads a very long text at once', () => {
    const started = performance.now()
    readAddresses('a '.repeat(200_000))
    readAddresses('<'.repeat(200_000))
    readAddresses('a@'.repeat(200_000))
    assert.ok(performance.now() - started < 1000)
  })
})

describe('the guest list', () => {
  it('has everybody once, whatever the case of the address', () => {
    assert.deepEqual(withGuests([lan, nam], ['LAN@example.com', 'nam@example.com']), [lan, nam])
    assert.deepEqual(withGuests([lan], ['binh@example.com']), [
      lan,
      { email: 'binh@example.com', response: 'none' }
    ])
    assert.deepEqual(withoutGuests([lan, nam], ['nam@example.com']), [lan])
  })

  it('remembers who comes back', () => {
    assert.deepEqual(withGuests([], ['lan@example.com'], [lan, nam]), [lan])
  })

  it('tells who is new and who is gone', () => {
    assert.deepEqual(addressesNotIn([lan, nam], [nam]), ['lan@example.com'])
    assert.deepEqual(addressesNotIn([nam], [{ ...nam, email: 'nam@example.com' }]), [])
  })

  it('calls a guest by name when there is one', () => {
    assert.equal(guestName(lan), 'Lan Nguyễn')
    assert.equal(guestName({ ...lan, name: ' ' }), 'lan@example.com')
    assert.equal(guestName(nam), 'Nam@example.com')
  })
})
