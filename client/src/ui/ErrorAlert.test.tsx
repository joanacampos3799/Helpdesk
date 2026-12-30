import { describe, expect, test } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ErrorAlert } from './ErrorAlert'

describe('ErrorAlert', () => {
  test('shows the title and the error as an alert', () => {
    render(<ErrorAlert title="Could not save" error="Email is taken." />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Could not save')
    expect(alert).toHaveTextContent('Email is taken.')
  })

  test('renders nothing without an error', () => {
    for (const error of [null, undefined, '']) {
      const { container, unmount } = render(
        <ErrorAlert title="Could not save" error={error} />,
      )
      expect(container).toBeEmptyDOMElement()
      unmount()
    }
  })
})
