import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SideVisualizer } from './SideVisualizer'

vi.mock('./PdfViewer', () => ({
  PdfViewer: ({ url, page, title }: { url: string; page: number | null; title?: string }) => (
    <div data-testid="pdf-viewer" data-url={url} data-page={page ?? ''} data-title={title} />
  ),
}))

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

  describe('PDF files', () => {
    const desktop = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/130.0', platform: 'MacIntel', maxTouchPoints: 0, pdfViewerEnabled: true }
    const iphone = { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', platform: 'iPhone', maxTouchPoints: 5, pdfViewerEnabled: true }
    const withNavigator = (values: object) => vi.stubGlobal('navigator', values)
    afterEach(() => vi.unstubAllGlobals())

    const pdf = () =>
      render(
        <SideVisualizer activeFile="/api/files/lecture.pdf" activeFileKind="pdf" activeFileTitle="Lecture" activeFilePage={4} activeFileHighlight={null} platform="mac"
          fileLoading={false} fileContent="" onCloseFile={vi.fn()} onViewFile={vi.fn()} />,
      )

    it('uses the native iframe, with the page fragment and the search hint, where the browser can embed PDFs', () => {
      withNavigator(desktop)
      const { container } = pdf()
      expect(container.querySelector('iframe')).toHaveAttribute('src', '/api/files/lecture.pdf#page=4')
      expect(screen.queryByTestId('pdf-viewer')).toBeNull()
      expect(screen.getByText(/to search PDF/)).toBeInTheDocument()
    })

    it('renders the pdf.js viewer, without iframe or search hint, where it cannot (iOS)', () => {
      withNavigator(iphone)
      const { container } = pdf()
      expect(container.querySelector('iframe')).toBeNull()
      expect(screen.queryByText(/to search PDF/)).toBeNull()
      const viewer = screen.getByTestId('pdf-viewer')
      expect(viewer).toHaveAttribute('data-url', '/api/files/lecture.pdf')
      expect(viewer).toHaveAttribute('data-page', '4')
      expect(viewer).toHaveAttribute('data-title', 'Lecture')
    })
  })
})
