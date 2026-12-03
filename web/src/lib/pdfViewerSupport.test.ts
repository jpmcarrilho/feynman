import { describe, it, expect } from 'vitest'
import { canEmbedNativePdf, computeRenderScale, MAX_CANVAS_PIXELS, pageAtOffset, pageOffset } from './pdfViewerSupport'

describe('canEmbedNativePdf', () => {
  it('is true for desktop Chrome and Safari that report a built-in viewer', () => {
    expect(canEmbedNativePdf({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0 Safari/537.36', platform: 'MacIntel', maxTouchPoints: 0, pdfViewerEnabled: true })).toBe(true)
    expect(canEmbedNativePdf({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 0, pdfViewerEnabled: true })).toBe(true)
  })

  it('is false on an iPhone even though WebKit reports a viewer', () => {
    expect(canEmbedNativePdf({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', platform: 'iPhone', maxTouchPoints: 5, pdfViewerEnabled: true })).toBe(false)
  })

  it('is false on an iPad, including iPadOS in desktop mode where it looks like a Mac', () => {
    expect(canEmbedNativePdf({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148', platform: 'iPad', maxTouchPoints: 5, pdfViewerEnabled: true })).toBe(false)
    expect(canEmbedNativePdf({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 5, pdfViewerEnabled: true })).toBe(false)
  })

  it('is false on Android without a built-in viewer', () => {
    expect(canEmbedNativePdf({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36', platform: 'Linux armv81', maxTouchPoints: 5, pdfViewerEnabled: false })).toBe(false)
  })

  it('is false when pdfViewerEnabled is missing', () => {
    expect(canEmbedNativePdf({ userAgent: 'Mozilla/5.0 (X11; Linux x86_64) Firefox/100.0', platform: 'Linux x86_64', maxTouchPoints: 0 })).toBe(false)
  })
})

describe('computeRenderScale', () => {
  const page = { pageWidth: 600, pageHeight: 800 }

  it('fits the container width and multiplies by the zoom', () => {
    expect(computeRenderScale({ ...page, containerWidth: 300, zoom: 1, devicePixelRatio: 1 }).cssScale).toBeCloseTo(0.5)
    const zoomed = computeRenderScale({ ...page, containerWidth: 300, zoom: 2, devicePixelRatio: 1 })
    expect(zoomed.cssScale).toBeCloseTo(1)
    expect(zoomed.cssWidth).toBeCloseTo(600)
    expect(zoomed.cssHeight).toBeCloseTo(800)
  })

  it('caps the device pixel ratio at 2', () => {
    expect(computeRenderScale({ ...page, containerWidth: 300, zoom: 1, devicePixelRatio: 3 }).outputScale).toBe(2)
    expect(computeRenderScale({ ...page, containerWidth: 300, zoom: 1, devicePixelRatio: 1.5 }).outputScale).toBe(1.5)
  })

  it('treats a missing pixel ratio as 1', () => {
    expect(computeRenderScale({ ...page, containerWidth: 300, zoom: 1, devicePixelRatio: 0 }).outputScale).toBe(1)
  })

  it('lowers the output scale so the canvas stays within the area cap', () => {
    const big = computeRenderScale({ ...page, containerWidth: 1800, zoom: 3, devicePixelRatio: 2 })
    expect(big.outputScale).toBeLessThan(2)
    expect(big.cssWidth * big.outputScale * big.cssHeight * big.outputScale).toBeLessThanOrEqual(MAX_CANVAS_PIXELS * 1.0001)
  })
})

describe('pageOffset and pageAtOffset', () => {
  const heights = [100, 200, 50]

  it('adds up the heights and gaps of the pages above', () => {
    expect(pageOffset(heights, 10, 1)).toBe(0)
    expect(pageOffset(heights, 10, 2)).toBe(110)
    expect(pageOffset(heights, 10, 3)).toBe(320)
  })

  it('clamps out-of-range pages', () => {
    expect(pageOffset(heights, 10, 0)).toBe(0)
    expect(pageOffset(heights, 10, 99)).toBe(320)
    expect(pageOffset([], 10, 3)).toBe(0)
  })

  it('finds the page and the fraction into it for an offset', () => {
    expect(pageAtOffset(heights, 10, 0)).toEqual({ page: 1, fraction: 0 })
    expect(pageAtOffset(heights, 10, 110)).toEqual({ page: 2, fraction: 0 })
    expect(pageAtOffset(heights, 10, 210)).toEqual({ page: 2, fraction: 0.5 })
    expect(pageAtOffset(heights, 10, 325)).toEqual({ page: 3, fraction: 0.1 })
  })

  it('counts an offset in the gap above a page as that page, so a jump rounded down by the browser is not the previous page', () => {
    // Page 2 starts at 110; scrollTop rounded down from a fractional offset lands in the 100..110 gap
    expect(pageAtOffset(heights, 10, 109.5)).toEqual({ page: 2, fraction: 0 })
    expect(pageAtOffset(heights, 10, 100)).toEqual({ page: 2, fraction: 0 })
    expect(pageAtOffset(heights, 10, 99)).toEqual({ page: 1, fraction: 0.99 })
    // Beyond the last page there is no next page to give it to
    expect(pageAtOffset(heights, 10, 400)).toEqual({ page: 3, fraction: 1 })
  })

  it('round-trips with pageOffset', () => {
    for (const n of [1, 2, 3]) expect(pageAtOffset(heights, 10, pageOffset(heights, 10, n)).page).toBe(n)
  })
})
