import DOMPurify from 'dompurify'
import type { Config } from 'dompurify'

/**
 * Tags kept from untrusted HTML (emails, later AI drafts): text structure and
 * formatting only. Everything else is removed; the text inside most removed
 * tags stays, but never the content of <script>, <style>, <head>...
 * No <img>: remote images in emails are tracking pixels and would tell the
 * sender when an agent opened the ticket. No <form>, <input>, <iframe>, SVG or
 * MathML.
 */
const ALLOWED_TAGS = [
  'a',
  'b',
  'blockquote',
  'br',
  'code',
  'div',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'span',
  'strong',
  'sub',
  'sup',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'u',
  'ul',
]

/**
 * No `style` (CSS can overlay the page or leak data), no `class` (it would pick
 * up the app's own Tailwind classes, e.g. `fixed inset-0`), no `id` / `name`
 * (DOM clobbering), no event handlers.
 */
const ALLOWED_ATTR = ['href', 'title', 'colspan', 'rowspan']

const config: Config = {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  // Links only to web and mail addresses: no javascript:, data:, relative
  // paths into the app, tel: or anything else.
  ALLOWED_URI_REGEXP: /^(?:https?|mailto):/i,
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
}

// An instance of our own, so the hook below never changes how any other code
// using DOMPurify behaves.
const purify = DOMPurify(window)

// Links open in a new tab and don't give the page they open a handle on this
// one, nor the ticket's URL.
purify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    node.setAttribute('target', '_blank')
    node.setAttribute('rel', 'noopener noreferrer nofollow')
  }
})

/** Untrusted HTML reduced to safe formatting. The only way to clean HTML. */
export function sanitizeHtml(dirty: string): string {
  return purify.sanitize(dirty, config)
}
