/**
 * Pure helpers for the PDF viewer. Kept free of DOM and pdf.js so the decisions and the arithmetic can be tested without a browser.
 */

/** The few Navigator fields the detection reads; a structural type so tests (and non-browser callers) can pass plain objects. */
export interface NavigatorLike {
  userAgent?: string
  platform?: string
  maxTouchPoints?: number
  pdfViewerEnabled?: boolean
}

/** iPhone, iPod, iPad, and iPadOS in desktop mode, which reports itself as a Mac but is the only "Mac" with a touch screen. */
export function isIosDevice(nav: NavigatorLike): boolean {
  if (/iPhone|iPad|iPod/.test(nav.userAgent ?? '')) return true
  return nav.platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1
}

/**
 * Whether an <iframe> can show the PDF with the browser's own viewer. iOS/iPadOS WebKit reports pdfViewerEnabled but draws only the
 * first page as a static image in an iframe, so it is excluded explicitly. An unknown value counts as "no": rendering it ourselves is
 * the safe choice.
 */
export function canEmbedNativePdf(nav: NavigatorLike): boolean {
  return nav.pdfViewerEnabled === true && !isIosDevice(nav)
}

/** iOS limits the size of one canvas and the total canvas memory of a page; this keeps one page at roughly 20 MB of pixels. */
export const MAX_CANVAS_PIXELS = 5_000_000
export const MAX_DEVICE_PIXEL_RATIO = 2

export interface RenderScaleInput {
  /** Width available for the page, in CSS pixels. */
  containerWidth: number
  /** Page size at pdf.js scale 1. */
  pageWidth: number
  pageHeight: number
  /** 1 = fit width. */
  zoom: number
  devicePixelRatio: number
}

export interface RenderScale {
  /** pdf.js scale that makes the page as wide as the container times the zoom (its size on screen). */
  cssScale: number
  /** Canvas pixels per CSS pixel: the device pixel ratio, capped at 2 and lowered further when the canvas would get too large. */
  outputScale: number
  cssWidth: number
  cssHeight: number
}

export function computeRenderScale({ containerWidth, pageWidth, pageHeight, zoom, devicePixelRatio }: RenderScaleInput): RenderScale {
  const cssScale = (containerWidth / pageWidth) * zoom
  const cssWidth = pageWidth * cssScale
  const cssHeight = pageHeight * cssScale
  const dpr = Math.min(Math.max(devicePixelRatio || 1, 1), MAX_DEVICE_PIXEL_RATIO)
  const areaCap = Math.sqrt(MAX_CANVAS_PIXELS / (cssWidth * cssHeight))
  return { cssScale, outputScale: Math.min(dpr, areaCap), cssWidth, cssHeight }
}

/** Distance from the top of the page stack to the top of page `page` (1-based, clamped), given every page's height and the gap between pages. */
export function pageOffset(heights: readonly number[], gap: number, page: number): number {
  if (heights.length === 0) return 0
  const index = Math.min(Math.max(Math.round(page), 1), heights.length) - 1
  let offset = 0
  for (let i = 0; i < index; i++) offset += heights[i] + gap
  return offset
}

/** The page at the top of the viewport for a scroll offset, with how far into it (0..1) the offset is. Inverse of pageOffset. */
export function pageAtOffset(heights: readonly number[], gap: number, offset: number): { page: number; fraction: number } {
  if (heights.length === 0) return { page: 1, fraction: 0 }
  let top = 0
  for (let i = 0; i < heights.length; i++) {
    const isLast = i === heights.length - 1
    // An offset inside the gap below a page belongs to the next page (fraction 0). Browsers round scrollTop to whole pixels, so a jump
    // to a page whose top is at a fractional offset lands a hair inside that gap; counting it as the previous page would show the wrong
    // page number and, when the position is restored, leave the gap on screen. The last page takes everything beyond it.
    if (offset < top + heights[i] || isLast) {
      const fraction = heights[i] > 0 ? Math.min(Math.max((offset - top) / heights[i], 0), 1) : 0
      return { page: i + 1, fraction }
    }
    top += heights[i] + gap
  }
  return { page: heights.length, fraction: 1 }
}
