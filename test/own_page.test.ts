import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { describe, it } from 'node:test'
import { isOwnPage } from '../src/main/ownPage'

describe('isOwnPage', () => {
  const built = pathToFileURL('/opt/lịch nói/app.asar/out/renderer/index.html').href

  it('knows the built page, by its address or its origin', () => {
    assert.ok(isOwnPage(built, built))
    assert.ok(isOwnPage(`${built}#top`, built))
    assert.ok(isOwnPage('file:///', built))
  })

  it('knows every page of the development server', () => {
    assert.ok(isOwnPage('http://localhost:5173/', 'http://localhost:5173'))
    assert.ok(isOwnPage('http://localhost:5173/index.html', 'http://localhost:5173'))
  })

  it('knows no other page', () => {
    for (const other of [
      'file:///opt/other/index.html',
      'https://calendar.google.com/',
      'http://localhost:5173/',
      'data:text/html,x',
      'about:blank',
      'null',
      ''
    ]) {
      assert.equal(isOwnPage(other, built), false, other)
    }
    for (const other of [
      'http://localhost:5174/',
      'https://localhost:5173/',
      'http://localhost.example.com:5173/',
      built
    ]) {
      assert.equal(isOwnPage(other, 'http://localhost:5173'), false, other)
    }
  })
})
