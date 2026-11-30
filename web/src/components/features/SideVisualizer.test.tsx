import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SideVisualizer } from './SideVisualizer'

describe('SideVisualizer', () => {
  it('has a close control with an accessible name that closes the viewer', () => {
    const onCloseFile = vi.fn()
    render(
      <SideVisualizer activeFile="/api/files/topic/t1" activeFileKind="text" activeFileTitle="Topic" activeFilePage={null} activeFileHighlight={null} platform="mac"
        fileLoading={false} fileContent="hello" onCloseFile={onCloseFile} onViewFile={vi.fn()} onToggleExpand={vi.fn()} onToggleFullWidth={vi.fn()} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Close file viewer' }))
    expect(onCloseFile).toHaveBeenCalled()
  })

  const markdown = (highlight: string | null, content = '# A lecture\n\nIf the wage is lower than v star they are sent into the poverty trap.') =>
    render(
      <SideVisualizer activeFile="/api/files/topic/t1" activeFileKind="markdown" activeFileTitle="Topic" activeFilePage={null} activeFileHighlight={highlight} platform="mac"
        fileLoading={false} fileContent={content} onCloseFile={vi.fn()} onViewFile={vi.fn()} onToggleExpand={vi.fn()} onToggleFullWidth={vi.fn()} />,
    )

  it('marks the quote of a source link in a Markdown document', () => {
    const { container } = markdown('WAGE IS LOWER than v star')
    const marks = container.querySelectorAll('mark[data-quote]')
    expect(marks).toHaveLength(1)
    expect(marks[0].textContent).toBe('wage is lower than v star')
  })

  it('shows the document without a mark when the quote is not in it', () => {
    const { container } = markdown('a sentence that is not there')
    expect(container.querySelector('mark')).toBeNull()
    expect(screen.getByText(/sent into the poverty trap/)).toBeInTheDocument()
  })

  it('moves the mark when another quote is asked for', () => {
    const { container, rerender } = markdown('poverty trap')
    expect(container.querySelector('mark')?.textContent).toBe('poverty trap')
    rerender(
      <SideVisualizer activeFile="/api/files/topic/t1" activeFileKind="markdown" activeFileTitle="Topic" activeFilePage={null} activeFileHighlight="A lecture" platform="mac"
        fileLoading={false} fileContent={'# A lecture\n\nIf the wage is lower than v star they are sent into the poverty trap.'} onCloseFile={vi.fn()} onViewFile={vi.fn()} onToggleExpand={vi.fn()} onToggleFullWidth={vi.fn()} />,
    )
    const marks = container.querySelectorAll('mark[data-quote]')
    expect(marks).toHaveLength(1)
    expect(marks[0].textContent).toBe('A lecture')
  })
})
