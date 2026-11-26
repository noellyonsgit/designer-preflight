/** Press the main button once, and only when that press cannot submit, pay, delete or leave the site. */

const SETTLE_MS = 400

/**
 * Did the page answer the click? Focus landing on the button itself does not count.
 * A missing after-snapshot means the page navigated away, which is an answer.
 */
export function responded(before, after, { dialog = false } = {}) {
  if (dialog || !after) return true
  if (!before) return false
  if (before.url !== after.url) return true
  if (before.html !== after.html || before.text !== after.text) return true
  if (before.dialog !== after.dialog || before.invalid !== after.invalid) return true
  if (Math.abs((before.scroll || 0) - (after.scroll || 0)) > 8) return true
  if (after.focus !== 'self' && after.focus !== before.focus) return true
  return false
}

function pickPrimary() {
  const PRIMARY = /\b(sign[\s-]?up|register|get started|start free|start|contact us|contact|send message|send|subscribe|generate|try it|try free|continue|book now|join|log[\s-]?in|sign[\s-]?in|create account)\b/i
  const RISKY = /\b(pay|buy|purchase|checkout|delete|remove|log[\s-]?out|sign[\s-]?out|unsubscribe|reset|destroy|cancel|order|add to cart|add to bag|start over|start again)\b/i
  const OVERLAY = 'nextjs-portal, vite-error-overlay, #__next-build-watcher, [data-nextjs-toast], astro-dev-toolbar'

  function nameOf(el) {
    const fromLabel = el.labels && el.labels[0] ? el.labels[0].innerText : ''
    return (el.getAttribute('aria-label') || fromLabel || el.innerText || el.value || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 80)
  }

  function visible(el) {
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) return false
    const box = el.getBoundingClientRect()
    return box.width > 0 && box.height > 0
  }

  function selectorOf(el) {
    if (el.id && /^[A-Za-z][\w:-]*$/.test(el.id)) return `#${CSS.escape(el.id)}`
    const parts = []
    let node = el
    while (node && node.nodeType === 1 && node !== document.body) {
      let part = node.tagName.toLowerCase()
      const parent = node.parentElement
      if (parent) {
        const same = [...parent.children].filter((child) => child.tagName === node.tagName)
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(node) + 1})`
      }
      parts.unshift(part)
      node = node.parentElement
    }
    return `body > ${parts.join(' > ')}`
  }

  function blockReason(el) {
    const type = (el.getAttribute('type') || '').toLowerCase()
    const form = el.form || el.closest('form')
    const submits = (el.tagName === 'INPUT' && type === 'submit') || (el.tagName === 'BUTTON' && type !== 'button' && type !== 'reset')
    if (form && submits) {
      const fields = [...form.querySelectorAll('input, textarea, select')]
      const required = fields.filter((field) => field.required || field.getAttribute('aria-required') === 'true')
      const empty = required.some((field) => ((field.type === 'checkbox' || field.type === 'radio') ? !field.checked : !String(field.value || '').trim()))
      if (!required.length || !empty) return 'would-submit'
    }
    if (el.tagName === 'A') {
      const href = el.getAttribute('href') || ''
      if (!href || href === '#' || href.startsWith('#')) return null
      if (/^(mailto|tel|sms):/i.test(href)) return 'leaves'
      try {
        const url = new URL(href, location.href)
        if (url.origin !== location.origin) return 'leaves'
        if (/log-?out|sign-?out|delete|remove|unsubscribe|cancel|destroy|reset/i.test(url.pathname)) return 'risky'
      } catch {
        return 'leaves'
      }
    }
    return null
  }

  const root = document.querySelector('main') || document.body
  const nodes = [...document.querySelectorAll('button, a, [role="button"], input[type="submit"], input[type="button"]')]
  const found = []
  for (const el of nodes) {
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue
    if (el.closest(OVERLAY)) continue
    if (!visible(el)) continue
    const name = nameOf(el)
    if (!name || !PRIMARY.test(name) || RISKY.test(name)) continue
    found.push({ el, name, reason: blockReason(el) })
  }
  found.sort((a, b) => (root.contains(a.el) ? 0 : 1) - (root.contains(b.el) ? 0 : 1))
  const safe = found.find((item) => !item.reason) || null
  const chosen = safe || found[0]
  if (!chosen) return { reason: 'none' }
  if (chosen.reason) return { reason: chosen.reason, name: chosen.name }
  return { reason: 'ok', name: chosen.name, selector: selectorOf(chosen.el) }
}

function snapshot() {
  const active = document.activeElement
  const dialog = document.querySelector('dialog[open], [role="dialog"]:not([hidden]), [aria-modal="true"]')
  return {
    url: location.href,
    html: document.body ? document.body.innerHTML.length : 0,
    text: document.body ? (document.body.innerText || '').slice(0, 2000) : '',
    dialog: !!dialog,
    invalid: !!document.querySelector('[aria-invalid="true"], :invalid'),
    scroll: Math.round(window.scrollY || 0),
    focus: !active || active === document.body || active === document.documentElement ? 'body' : active.tagName,
  }
}

/**
 * Press the main action on the current page.
 * Returns { pressed, reason, name, dead }.
 * reason is none, would-submit, risky or leaves when nothing was pressed.
 */
export async function pressPrimary(page) {
  const choice = await page.evaluate(pickPrimary)
  if (!choice || choice.reason === 'none') return { pressed: false, reason: 'none' }
  if (choice.reason !== 'ok') return { pressed: false, reason: choice.reason, name: choice.name }

  const before = await page.evaluate(snapshot)
  let dialog = false
  const onDialog = (popup) => {
    dialog = true
    popup.dismiss().catch(() => {})
  }
  page.on('dialog', onDialog)
  try {
    try {
      await page.evaluate((selector, settleMs) => new Promise((resolve) => {
        const el = document.querySelector(selector)
        const mark = () => `${location.href}|${document.body.innerHTML.length}|${(document.body.innerText || '').slice(0, 500)}`
        const start = mark()
        el?.click()
        const begin = performance.now()
        const tick = () => {
          if (mark() !== start || performance.now() - begin > settleMs) resolve()
          else requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      }), choice.selector, SETTLE_MS)
    } catch (err) {
      let url = ''
      try { url = page.url() } catch { /* the page has already gone */ }
      const message = String(err && err.message || err)
      if ((url && url !== before.url) || /destroy|navigat|detached|Target closed/i.test(message)) {
        return { pressed: true, name: choice.name, dead: false }
      }
      throw err
    }
    const after = await page.evaluate(snapshot).catch(() => null)
    const clicked = await page.evaluate((selector) => {
      const el = document.querySelector(selector)
      return !!(el && document.activeElement === el)
    }, choice.selector).catch(() => false)
    if (after && clicked) after.focus = 'self'
    return { pressed: true, name: choice.name, dead: !responded(before, after, { dialog }) }
  } finally {
    page.off('dialog', onDialog)
  }
}
