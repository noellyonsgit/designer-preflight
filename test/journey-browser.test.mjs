import assert from 'node:assert/strict'
import { after, before, describe, test } from 'node:test'
import { launchBrowser } from '../src/browser.mjs'
import { pressPrimary } from '../src/checks/journey.mjs'
import { chromePath } from '../src/util.mjs'

const chrome = chromePath()

describe('main button press in Chrome', { skip: chrome ? false : 'Chrome is not installed' }, () => {
  let browser

  before(async () => {
    browser = await launchBrowser()
  })

  after(async () => {
    await browser?.close()
  })

  async function press(html) {
    const page = await browser.newPage()
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 })
    await page.setContent(html, { waitUntil: 'load' })
    try {
      return await pressPrimary(page)
    } finally {
      await page.close()
    }
  }

  test('a main button with no effect is reported', { timeout: 30_000 }, async () => {
    const result = await press('<!doctype html><button>Get started</button>')
    assert.equal(result.pressed, true)
    assert.equal(result.dead, true)
    assert.equal(result.name, 'Get started')
  })

  test('a main button that changes the page is not a finding', { timeout: 30_000 }, async () => {
    const result = await press(`<!doctype html>
      <a href="#top">Get started</a>
      <main><button id="go">Get started</button><p id="out"></p></main>
      <script>
        document.getElementById('go').addEventListener('click', () => { document.getElementById('out').textContent = 'Welcome' })
      </script>`)
    assert.equal(result.pressed, true, JSON.stringify(result))
    assert.equal(result.dead, false, JSON.stringify(result))
    assert.equal(result.name, 'Get started')
  })

  test('an empty required form is pressed, and the browser answers by pointing at the field', { timeout: 30_000 }, async () => {
    const result = await press(`<!doctype html><form>
      <label>Email <input name="email" required></label>
      <button>Sign up</button>
    </form>`)
    assert.equal(result.pressed, true, JSON.stringify(result))
    assert.equal(result.dead, false, JSON.stringify(result))
  })

  test('a sign-up button that would submit is not pressed', { timeout: 30_000 }, async () => {
    const result = await press('<!doctype html><form><button>Sign up</button></form>')
    assert.equal(result.pressed, false, JSON.stringify(result))
    assert.equal(result.reason, 'would-submit')
    assert.equal(result.name, 'Sign up')
  })

  test('pay, start over, and a link that leaves the site are not pressed', { timeout: 30_000 }, async () => {
    const pay = await press('<!doctype html><button>Pay now</button><button>Learn more</button>')
    assert.equal(pay.pressed, false)
    assert.equal(pay.reason, 'none')
    const again = await press('<!doctype html><button>Start over</button>')
    assert.equal(again.pressed, false, JSON.stringify(again))
    const leaves = await press('<!doctype html><a href="https://example.com/start">Get started</a>')
    assert.equal(leaves.pressed, false, JSON.stringify(leaves))
    assert.equal(leaves.reason, 'leaves')
  })

  test('a hidden main button is ignored', { timeout: 30_000 }, async () => {
    const result = await press('<!doctype html><button style="display:none">Get started</button><button>Learn more</button>')
    assert.equal(result.pressed, false)
    assert.equal(result.reason, 'none')
  })
})
