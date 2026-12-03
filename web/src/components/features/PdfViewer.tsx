'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist'
import { Loader2, ZoomIn, ZoomOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { computeRenderScale, pageAtOffset, pageOffset } from '@/lib/pdfViewerSupport'

interface PdfViewerProps {
  url: string
  /** 1-based page to scroll to; null keeps the top of the document. Out-of-range values are clamped. */
  page: number | null
  title?: string
}

/** Space between pages, in CSS pixels. Also used by the scroll arithmetic, so the layout and the offsets cannot drift apart. */
const PAGE_GAP = 12
const ZOOM_MIN = 50
const ZOOM_MAX = 300
const ZOOM_STEP = 25
/** Pages within one viewport height of the visible area get rendered; pages farther than 2.5 viewports get their canvas released. */
const RENDER_MARGIN = '100% 0px'
const RELEASE_MARGIN = '250% 0px'
const RESIZE_DEBOUNCE_MS = 150

type PageSize = readonly [number, number]

interface LoadedPdf {
  url: string
  pdf: PDFDocumentProxy
  numPages: number
  /** Page 1 at scale 1; stands in for every page until its own size is known. */
  firstSize: PageSize
}

/** Loads the document, then hands it to the page viewer. Split in two so that everything below the loading state starts fresh for each url. */
export function PdfViewer({ url, page, title }: PdfViewerProps) {
  const [loaded, setLoaded] = useState<LoadedPdf | null>(null)
  const [failedUrl, setFailedUrl] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    let task: { promise: Promise<PDFDocumentProxy>; destroy: () => Promise<void> } | null = null
    ;(async () => {
      try {
        // pdf.js touches browser globals when it is evaluated, so it is only ever imported here, in the browser.
        // The legacy build runs on older iOS Safari versions than the modern one.
        const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
        if (cancelled) return
        // The worker and the data files are copied to public/pdfjs by scripts/copy-pdfjs-assets.mjs; they are not bundled.
        pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs'
        task = pdfjs.getDocument({
          url,
          cMapUrl: '/pdfjs/cmaps/',
          cMapPacked: true,
          standardFontDataUrl: '/pdfjs/standard_fonts/',
          wasmUrl: '/pdfjs/wasm/',
        })
        const pdf = await task.promise
        const first = await pdf.getPage(1)
        const viewport = first.getViewport({ scale: 1 })
        first.cleanup()
        // A url change or unmount while loading destroys the task; a result that arrives afterwards is dropped.
        if (cancelled) return
        setLoaded({ url, pdf, numPages: pdf.numPages, firstSize: [viewport.width, viewport.height] })
      } catch {
        if (!cancelled) setFailedUrl(url)
      }
    })()
    return () => {
      cancelled = true
      // Destroying the loading task also destroys the document and its worker transport.
      task?.destroy().catch(() => {})
    }
  }, [url])

  if (failedUrl === url) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
        <p>This PDF could not be displayed here.</p>
        <a href={url} target="_blank" rel="noopener noreferrer" className="font-semibold text-fountain-ink hover:underline">
          Open PDF
        </a>
      </div>
    )
  }
  if (!loaded || loaded.url !== url) {
    return (
      <div className="flex h-full items-center justify-center" role="status" aria-label="Loading PDF">
        <Loader2 className="h-6 w-6 animate-spin text-fountain-ink" />
      </div>
    )
  }
  return <PdfPages key={url} loaded={loaded} page={page} title={title} />
}

/** Cancellation handle of the work done for one page: a render in flight or a finished one. */
interface PageRender {
  /** Layout generation the pixels were drawn for; a newer generation (zoom, width) makes them stale. */
  generation: number
  cancelled: boolean
  /** True once the pixels are on the canvas; a page that leaves the viewport before this only wastes work. */
  done: boolean
  task: RenderTask | null
}

function PdfPages({ loaded, page, title }: { loaded: LoadedPdf; page: number | null; title?: string }) {
  const { pdf, numPages, firstSize } = loaded
  const [zoomPercent, setZoomPercent] = useState(100)
  const [containerWidth, setContainerWidth] = useState(0)
  const [pageSizes, setPageSizes] = useState<Record<number, PageSize>>({})
  const [currentPage, setCurrentPage] = useState(() => clampPage(page, numPages))

  const containerRef = useRef<HTMLDivElement>(null)
  const wrappers = useRef(new Map<number, HTMLDivElement>())
  const canvases = useRef(new Map<number, HTMLCanvasElement>())
  const renders = useRef(new Map<number, PageRender>())
  /** Pages currently inside the render margin. */
  const nearPages = useRef(new Set<number>())
  const generation = useRef(0)
  const alive = useRef(true)
  /** The page at the top of the viewport and how far into it, kept up to date by scrolling. Layout changes restore it, which is also what makes a jump survive pages being corrected to their real size. */
  const anchor = useRef({ page: clampPage(page, numPages), fraction: 0 })

  const zoom = zoomPercent / 100

  // Height of every page on screen: the real aspect ratio where known, page 1's elsewhere.
  const heights = useMemo(
    () => Array.from({ length: numPages }, (_, i) => {
      const [w, h] = pageSizes[i + 1] ?? firstSize
      return containerWidth > 0 ? (h / w) * containerWidth * zoom : 0
    }),
    [numPages, pageSizes, firstSize, containerWidth, zoom],
  )
  const heightsRef = useRef(heights)
  useLayoutEffect(() => { heightsRef.current = heights }, [heights])

  // Everything the async render code reads, so that callbacks created once never see stale values.
  const live = useRef({ containerWidth, zoom, pageSizes })
  useLayoutEffect(() => { live.current = { containerWidth, zoom, pageSizes } }, [containerWidth, zoom, pageSizes])

  const applyAnchor = useCallback(() => {
    const el = containerRef.current
    const hs = heightsRef.current
    if (!el || hs.length === 0 || hs[0] === 0) return
    const { page: n, fraction } = anchor.current
    el.scrollTop = pageOffset(hs, PAGE_GAP, n) + fraction * hs[n - 1]
  }, [])

  // Measure before paint, then follow resizes (rotation, split panes) with a debounce.
  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return
    setContainerWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    let timer: ReturnType<typeof setTimeout> | undefined
    const observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(() => setContainerWidth(el.clientWidth), RESIZE_DEBOUNCE_MS)
    })
    observer.observe(el)
    return () => {
      clearTimeout(timer)
      observer.disconnect()
    }
  }, [])

  // Heights changed (width, zoom, a page corrected to its real size): keep what the reader was looking at in place.
  useLayoutEffect(() => { applyAnchor() }, [heights, applyAnchor])

  // A new page request jumps there; clamped, and the same effect covers the first render.
  useEffect(() => {
    anchor.current = { page: clampPage(page, numPages), fraction: 0 }
    applyAnchor()
    setCurrentPage(anchor.current.page)
  }, [page, numPages, applyAnchor])

  const cancelRender = useCallback((n: number) => {
    const r = renders.current.get(n)
    if (!r) return
    r.cancelled = true
    r.task?.cancel()
    renders.current.delete(n)
  }, [])

  const releaseCanvas = useCallback((n: number) => {
    cancelRender(n)
    const canvas = canvases.current.get(n)
    // Zero size frees the bitmap; iOS counts every canvas against a total memory budget.
    if (canvas) { canvas.width = 0; canvas.height = 0 }
  }, [cancelRender])

  const renderPage = useCallback((n: number) => {
    const existing = renders.current.get(n)
    if (existing && existing.generation === generation.current) return
    cancelRender(n)
    const render: PageRender = { generation: generation.current, cancelled: false, done: false, task: null }
    renders.current.set(n, render)
    ;(async () => {
      try {
        const pdfPage = await pdf.getPage(n)
        if (render.cancelled || !alive.current) return
        const base = pdfPage.getViewport({ scale: 1 })
        const known = live.current.pageSizes[n] ?? firstSize
        if (Math.abs(known[0] - base.width) > 0.5 || Math.abs(known[1] - base.height) > 0.5) {
          setPageSizes((prev) => ({ ...prev, [n]: [base.width, base.height] }))
        }
        const canvas = canvases.current.get(n)
        const width = live.current.containerWidth
        if (!canvas || width <= 0) return
        const { cssScale, outputScale } = computeRenderScale({
          containerWidth: width,
          pageWidth: base.width,
          pageHeight: base.height,
          zoom: live.current.zoom,
          devicePixelRatio: window.devicePixelRatio,
        })
        const viewport = pdfPage.getViewport({ scale: cssScale * outputScale })
        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)
        render.task = pdfPage.render({ canvas, viewport })
        await render.task.promise
        render.done = true
      } catch {
        // A cancelled render rejects by design. Any other failure leaves just this page blank; it is retried when it comes near again.
      }
    })()
  }, [pdf, firstSize, cancelRender])

  // Layout generation changed: pixels drawn for the old width or zoom are stale, so redraw what is near.
  useEffect(() => {
    if (containerWidth <= 0) return
    generation.current += 1
    nearPages.current.forEach((n) => renderPage(n))
  }, [containerWidth, zoom, renderPage])

  // Render near the viewport, release far from it.
  useEffect(() => {
    const root = containerRef.current
    if (!root || typeof IntersectionObserver === 'undefined') return
    const pageOf = (entry: IntersectionObserverEntry) => Number((entry.target as HTMLElement).dataset.page)
    const near = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const n = pageOf(entry)
        if (entry.isIntersecting) {
          nearPages.current.add(n)
          if (live.current.containerWidth > 0) renderPage(n)
        } else {
          nearPages.current.delete(n)
          // Left before it finished: stop the work. A finished page keeps its pixels until it is far away.
          const r = renders.current.get(n)
          if (r && !r.done) cancelRender(n)
        }
      }
    }, { root, rootMargin: RENDER_MARGIN })
    const far = new IntersectionObserver((entries) => {
      for (const entry of entries) if (!entry.isIntersecting) releaseCanvas(pageOf(entry))
    }, { root, rootMargin: RELEASE_MARGIN })
    wrappers.current.forEach((el) => { near.observe(el); far.observe(el) })
    return () => {
      near.disconnect()
      far.disconnect()
    }
  }, [numPages, renderPage, releaseCanvas, cancelRender])

  useEffect(() => {
    const pageRenders = renders.current
    const pageCanvases = canvases.current
    alive.current = true
    return () => {
      alive.current = false
      pageRenders.forEach((r) => { r.cancelled = true; r.task?.cancel() })
      pageRenders.clear()
      pageCanvases.forEach((c) => { c.width = 0; c.height = 0 })
    }
  }, [])

  const handleScroll = () => {
    const el = containerRef.current
    if (!el || heights.length === 0) return
    const { page: n, fraction } = pageAtOffset(heights, PAGE_GAP, el.scrollTop)
    anchor.current = { page: n, fraction }
    setCurrentPage(n)
  }

  const zoomBy = (delta: number) => setZoomPercent((z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z + delta)))
  const toolbarButton = 'size-11 sm:size-8 text-muted-foreground hover:text-foreground'

  return (
    <div className="flex h-full w-full flex-col bg-muted/30">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b bg-background px-2">
        <span className="px-2 text-xs font-medium tabular-nums text-muted-foreground" aria-live="off">
          {currentPage} / {numPages}
        </span>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" className={toolbarButton} aria-label="Zoom out" disabled={zoomPercent <= ZOOM_MIN} onClick={() => zoomBy(-ZOOM_STEP)}>
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="w-10 text-center text-xs tabular-nums text-muted-foreground">{zoomPercent}%</span>
          <Button variant="ghost" size="icon" className={toolbarButton} aria-label="Zoom in" disabled={zoomPercent >= ZOOM_MAX} onClick={() => zoomBy(ZOOM_STEP)}>
            <ZoomIn className="h-4 w-4" />
          </Button>
        </div>
      </div>
      <div
        ref={containerRef}
        data-testid="pdf-scroll-container"
        className="min-h-0 flex-1 overflow-auto overscroll-contain"
        // The reader's position is tracked by hand; the browser's own scroll anchoring would fight it when page heights change.
        style={{ overflowAnchor: 'none' }}
        tabIndex={0}
        aria-label={title ? `PDF: ${title}` : 'PDF document'}
        onScroll={handleScroll}
      >
        {/* min-width 100% + max-content: centered when narrower than the container, scrollable sideways when zoomed in. */}
        <div className="flex flex-col items-center" style={{ gap: PAGE_GAP, minWidth: '100%', width: 'max-content' }}>
          {Array.from({ length: numPages }, (_, i) => {
            const n = i + 1
            return (
              <div
                key={n}
                ref={(el) => { if (el) wrappers.current.set(n, el); else wrappers.current.delete(n) }}
                data-page={n}
                data-testid="pdf-page"
                className="shrink-0 bg-white shadow-sm"
                style={{ width: containerWidth > 0 ? containerWidth * zoom : undefined, height: heights[i] || undefined }}
              >
                <canvas
                  ref={(el) => { if (el) canvases.current.set(n, el); else canvases.current.delete(n) }}
                  role="img"
                  aria-label={`Page ${n} of ${numPages}`}
                  // Zero until rendered, so an empty page does not hold a default 300x150 bitmap.
                  width={0}
                  height={0}
                  className="block h-full w-full"
                />
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function clampPage(page: number | null, numPages: number): number {
  if (page === null || !Number.isFinite(page)) return 1
  return Math.min(Math.max(Math.round(page), 1), Math.max(numPages, 1))
}
