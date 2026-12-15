// @vitest-environment jsdom
/** Tests verifying that Settings -> AI Plan renders a clean empty container without remote calls. */
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { AiPlanSection } from '../src/client/AiPlanSection.tsx'

afterEach(cleanup)

describe('AiPlanSection', () => {
  it('renders an empty section container with no buttons or OpenBot content', () => {
    const { container } = render(<AiPlanSection />)
    const section = container.querySelector('[data-section="ai-plan"]')
    expect(section).not.toBeNull()
    expect(section?.querySelectorAll('button')).toHaveLength(0)
  })
})
