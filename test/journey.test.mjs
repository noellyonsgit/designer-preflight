import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { responded } from '../src/checks/journey.mjs'

const still = { url: 'https://example.com/', html: 10, text: 'Get started', dialog: false, invalid: false, scroll: 0, focus: 'body' }

describe('a click counts as an answer', () => {
  test('nothing changing, including focus landing on the button, is a dead control', () => {
    assert.equal(responded(still, { ...still, focus: 'self' }), false)
    assert.equal(responded(still, still), false)
  })

  test('a new page, a dialog, new text, a scrolled page or a moved focus is an answer', () => {
    assert.equal(responded(still, null), true)
    assert.equal(responded(still, still, { dialog: true }), true)
    assert.equal(responded(still, { ...still, url: 'https://example.com/signup' }), true)
    assert.equal(responded(still, { ...still, text: 'Welcome' }), true)
    assert.equal(responded(still, { ...still, html: 11 }), true)
    assert.equal(responded(still, { ...still, scroll: 40 }), true)
    assert.equal(responded(still, { ...still, scroll: 4 }), false)
    assert.equal(responded(still, { ...still, focus: 'INPUT' }), true)
    assert.equal(responded(still, { ...still, dialog: true }), true)
    assert.equal(responded(still, { ...still, invalid: true }), true)
  })
})
