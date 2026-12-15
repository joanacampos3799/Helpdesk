// Runs before every test file (setupFiles in vite.config.ts).
import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Vitest globals are off, so Testing Library can't clean up by itself:
// unmount what each test rendered.
afterEach(cleanup)
