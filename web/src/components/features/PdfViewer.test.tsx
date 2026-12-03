import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  getDocument: vi.fn(),
  GlobalWorkerOptions: { workerSrc: '' },
}))
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => ({
  getDocument: mocks.getDocument,
  GlobalWorkerOptions: mocks.GlobalWorkerOptions,
}))

import { PdfViewer } from './PdfViewer'

const WIDTH = 400
// Page 1 is 100x200 points, so at 400px wide it is 800px tall; page 3 is square (400px) to exercise pages of different heights.
const sizes: Record<number, [number, number]> = { 1: [100, 200], 2: [100, 200], 3: [100, 100], 4: [100, 200] }

function fakeDocument(numPages: number) {
  const renderTasks: { cancel: ReturnType<typeof vi.fn>; page: number }[] = []
  const pages = Array.from({ length: numPages }, (_, i) => {
    const [w, h] = sizes[i + 1] ?? [100, 200]
    return {
      getViewport: ({ scale }: { scale: number }) => ({ width: w * scale, height: h * scale }),
      cleanup: vi.fn(),
      render: vi.fn(() => {
        const task = { cancel: vi.fn(), promise: Promise.resolve() }
        renderTasks.push({ cancel: task.cancel, page: i + 1 })
        return task
      }),
    }
  })
  const pdf = { numPages, getPage: vi.fn(async (n: number) => pages[n - 1]), destroy: vi.fn() }
  const task = { promise: Promise.resolve(pdf), destroy: vi.fn(async () => {}) }
  return { pdf, pages, task, renderTasks }
}

class FakeIntersectionObserver {
  static instances: FakeIntersectionObserver[] = []
  elements = new Set<Element>()
  constructor(public callback: IntersectionObserverCallback, public options?: IntersectionObserverInit) {
    FakeIntersectionObserver.instances.push(this)
  }
  observe(el: Element) { this.elements.add(el) }
  unobserve(el: Element) { this.elements.delete(el) }
  disconnect() { this.elements.clear() }
  takeRecords() { return [] }
  /** Reports the given pages as inside (or outside) this observer's margin. */
  report(pages: number[], isIntersecting: boolean) {
    const entries = [...this.elements]
      .filter((el) => pages.includes(Number((el as HTMLElement).dataset.page)))
      .map((target) => ({ target, isIntersecting }) as IntersectionObserverEntry)
    this.callback(entries, this as unknown as IntersectionObserver)
  }
}

class FakeResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const observerWithMargin = (margin: string) => FakeIntersectionObserver.instances.filter((o) => o.options?.rootMargin === margin && o.elements.size > 0).at(-1)!

describe('PdfViewer', () => {
  let widthSpy: ReturnType<typeof vi.spyOn>

  beforeEach(() => {
    mocks.getDocument.mockReset()
    FakeIntersectionObserver.instances = []
    vi.stubGlobal('IntersectionObserver', FakeIntersectionObserver)
    vi.stubGlobal('ResizeObserver', FakeResizeObserver)
    // jsdom does no layout: give the scroll container a width.
    widthSpy = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(WIDTH)
  })

  afterEach(() => {
    widthSpy.mockRestore()
    vi.unstubAllGlobals()
  })

  const open = async (numPages: number, props: { page?: number | null; url?: string } = {}) => {
    const doc = fakeDocument(numPages)
    mocks.getDocument.mockReturnValue(doc.task)
    const utils = render(<PdfViewer url={props.url ?? '/api/files/a.pdf'} page={props.page ?? null} title="Paper" />)
    await screen.findAllByTestId('pdf-page')
    return { ...utils, ...doc }
  }
  const container = () => screen.getByTestId('pdf-scroll-container')

  it('loads with the static worker and data files', async () => {
    await open(3)
    expect(mocks.GlobalWorkerOptions.workerSrc).toBe('/pdfjs/pdf.worker.min.mjs')
    expect(mocks.getDocument).toHaveBeenCalledWith(expect.objectContaining({
      url: '/api/files/a.pdf',
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      wasmUrl: '/pdfjs/wasm/',
    }))
  })

  it('renders one wrapper with a labelled canvas per page and the page indicator', async () => {
    await open(4)
    expect(screen.getAllByTestId('pdf-page')).toHaveLength(4)
    expect(screen.getByRole('img', { name: 'Page 2 of 4' })).toBeInTheDocument()
    expect(screen.getByText('1 / 4')).toHaveAttribute('aria-live', 'off')
  })

  it('does not render any page until it comes near the viewport', async () => {
    const { pages } = await open(4)
    expect(pages.every((p) => p.render.mock.calls.length === 0)).toBe(true)
  })

  it('renders a page that comes near, cancels it if it leaves first, and frees canvases that are far away', async () => {
    const { pages, renderTasks } = await open(4)
    const near = observerWithMargin('100% 0px')
    const far = observerWithMargin('250% 0px')
    const canvas = screen.getByRole('img', { name: 'Page 1 of 4' }) as HTMLCanvasElement

    await act(async () => { near.report([1], true) })
    await waitFor(() => expect(pages[0].render).toHaveBeenCalledTimes(1))
    expect(canvas.width).toBeGreaterThan(0)

    // Page 2 starts rendering and leaves before it finishes: its task is cancelled.
    pages[1].render.mockImplementationOnce(() => {
      const task = { cancel: vi.fn(), promise: new Promise<void>(() => {}) }
      renderTasks.push({ cancel: task.cancel, page: 2 })
      return task
    })
    await act(async () => { near.report([2], true) })
    await waitFor(() => expect(pages[1].render).toHaveBeenCalled())
    await act(async () => { near.report([2], false) })
    expect(renderTasks.find((t) => t.page === 2)!.cancel).toHaveBeenCalled()

    // Page 1 is now far from the viewport: its bitmap is released.
    await act(async () => { far.report([1], false) })
    expect(canvas.width).toBe(0)
    expect(canvas.height).toBe(0)
  })

  it('scrolls the requested page to the top, using the sizes of the pages above it', async () => {
    await open(4, { page: 3 })
    // Pages 1 and 2 are 800px tall, plus two 12px gaps.
    expect(container().scrollTop).toBe(800 * 2 + 12 * 2)
  })

  it('scrolls again when the page changes, and clamps out-of-range pages', async () => {
    const { rerender } = await open(4, { page: 2 })
    expect(container().scrollTop).toBe(800 + 12)
    rerender(<PdfViewer url="/api/files/a.pdf" page={1} title="Paper" />)
    expect(container().scrollTop).toBe(0)
    rerender(<PdfViewer url="/api/files/a.pdf" page={99} title="Paper" />)
    // Page 3 has not been rendered, so its real (shorter) size is not known yet and page 1's 800px stands in for it.
    expect(container().scrollTop).toBe(800 * 3 + 12 * 3)
    expect(screen.getByText('4 / 4')).toBeInTheDocument()
  })

  it('updates the page indicator while scrolling', async () => {
    await open(4)
    container().scrollTop = 800 + 12 + 10
    fireEvent.scroll(container())
    expect(screen.getByText('2 / 4')).toBeInTheDocument()
  })

  it('zooms in steps of 25% between 50% and 300%', async () => {
    await open(2)
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' })
    const zoomOut = screen.getByRole('button', { name: 'Zoom out' })
    fireEvent.click(zoomIn)
    expect(screen.getByText('125%')).toBeInTheDocument()
    for (let i = 0; i < 20; i++) fireEvent.click(zoomIn)
    expect(screen.getByText('300%')).toBeInTheDocument()
    expect(zoomIn).toBeDisabled()
    for (let i = 0; i < 20; i++) fireEvent.click(zoomOut)
    expect(screen.getByText('50%')).toBeInTheDocument()
    expect(zoomOut).toBeDisabled()
  })

  it('shows the error state with an Open PDF link when loading fails', async () => {
    mocks.getDocument.mockReturnValue({ promise: Promise.reject(new Error('bad pdf')), destroy: vi.fn(async () => {}) })
    render(<PdfViewer url="/api/files/broken.pdf" page={null} />)
    const link = await screen.findByRole('link', { name: 'Open PDF' })
    expect(link).toHaveAttribute('href', '/api/files/broken.pdf')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  })

  it('destroys the loading task (and with it the document) on unmount', async () => {
    const { task, unmount } = await open(2)
    unmount()
    expect(task.destroy).toHaveBeenCalled()
  })

  it('destroys the old task when the url changes and shows the new document', async () => {
    const first = fakeDocument(2)
    const second = fakeDocument(5)
    mocks.getDocument.mockImplementation(({ url }: { url: string }) => (url === '/a.pdf' ? first.task : second.task))
    const { rerender } = render(<PdfViewer url="/a.pdf" page={null} />)
    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
    rerender(<PdfViewer url="/b.pdf" page={null} />)
    expect(await screen.findByText('1 / 5')).toBeInTheDocument()
    expect(first.task.destroy).toHaveBeenCalled()
    expect(screen.getAllByTestId('pdf-page')).toHaveLength(5)
  })

  it('drops a result that arrives after the url changed', async () => {
    let resolveFirst: (pdf: unknown) => void = () => {}
    const slow = { promise: new Promise((r) => { resolveFirst = r }), destroy: vi.fn(async () => {}) }
    const second = fakeDocument(3)
    mocks.getDocument.mockImplementation(({ url }: { url: string }) => (url === '/a.pdf' ? slow : second.task))
    const { rerender } = render(<PdfViewer url="/a.pdf" page={null} />)
    await waitFor(() => expect(mocks.getDocument).toHaveBeenCalledTimes(1))
    rerender(<PdfViewer url="/b.pdf" page={null} />)
    expect(await screen.findByText('1 / 3')).toBeInTheDocument()
    await act(async () => { resolveFirst(fakeDocument(9).pdf) })
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
    expect(slow.destroy).toHaveBeenCalled()
  })
})
