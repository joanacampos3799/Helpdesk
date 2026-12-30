// DOMPurify needs jsdom: under happy-dom it keeps <script> and drops allowed
// tags, so these tests would check happy-dom instead of the sanitizer.
// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { SafeHtml } from './SafeHtml'

/** SafeHtml's output element for `html`. */
function renderHtml(html: string) {
  const { container } = render(<SafeHtml html={html} />)
  return container.firstElementChild as HTMLElement
}

describe('SafeHtml', () => {
  test('keeps text formatting', () => {
    const root = renderHtml(
      '<p>Hi <strong>there</strong>, <em>see</em>:</p>' +
        '<ul><li>one</li></ul><blockquote>quoted</blockquote><br>',
    )
    expect(root.innerHTML).toBe(
      '<p>Hi <strong>there</strong>, <em>see</em>:</p>' +
        '<ul><li>one</li></ul><blockquote>quoted</blockquote><br>',
    )
  })

  test('removes scripts and styles with their content', () => {
    const root = renderHtml(
      '<p>Hello</p><script>alert(1)</script><style>p{display:none}</style>',
    )
    expect(root.innerHTML).toBe('<p>Hello</p>')
  })

  test('removes event handlers, style, class and id', () => {
    const root = renderHtml(
      '<p onclick="alert(1)" style="position:fixed" class="fixed inset-0" ' +
        'id="root" data-x="1" aria-hidden="true">Hello</p>',
    )
    expect(root.innerHTML).toBe('<p>Hello</p>')
  })

  test.each([
    ['an image (tracking pixel)', '<img src="https://t.example/p.gif">'],
    ['an image with onerror', '<img src="x" onerror="alert(1)">'],
    ['an iframe', '<iframe src="https://evil.example"></iframe>'],
    ['a form', '<form action="https://evil.example"><input></form>'],
    ['an SVG', '<svg onload="alert(1)"><circle r="4"></circle></svg>'],
  ])('removes %s', (_name, html) => {
    expect(renderHtml(html).innerHTML).toBe('')
  })

  test('keeps web and mail links, opening in a new tab without a referrer', () => {
    renderHtml(
      '<a href="https://uni.example/help">help</a> ' +
        '<a href="mailto:it@uni.example">mail</a>',
    )
    for (const [name, href] of [
      ['help', 'https://uni.example/help'],
      ['mail', 'mailto:it@uni.example'],
    ]) {
      const link = screen.getByRole('link', { name })
      expect(link).toHaveAttribute('href', href)
      expect(link).toHaveAttribute('target', '_blank')
      expect(link).toHaveAttribute('rel', 'noopener noreferrer nofollow')
    }
  })

  test.each([
    'javascript:alert(1)',
    ' JaVaScRiPt:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    '/logout',
    'tel:123',
  ])('drops the link target %s', (href) => {
    renderHtml(`<a href="${href}">x</a>`)
    expect(screen.getByText('x')).not.toHaveAttribute('href')
  })
})
