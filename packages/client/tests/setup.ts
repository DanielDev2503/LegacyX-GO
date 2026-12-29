import '@testing-library/jest-dom/vitest';

if (typeof window !== 'undefined') {
  if (typeof window.matchMedia !== 'function') {
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false
      })
    });
  }

  if (typeof globalThis.ResizeObserver === 'undefined') {
    class MockResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  }

  if (typeof HTMLCanvasElement !== 'undefined') {
    const noop = () => {};
    const mockGradient = () => ({ addColorStop: noop });
    const createMock2dContext = () => ({
      save: noop,
      restore: noop,
      beginPath: noop,
      closePath: noop,
      arc: noop,
      ellipse: noop,
      clip: noop,
      fill: noop,
      stroke: noop,
      moveTo: noop,
      lineTo: noop,
      quadraticCurveTo: noop,
      bezierCurveTo: noop,
      rect: noop,
      roundRect: noop,
      fillRect: noop,
      strokeRect: noop,
      clearRect: noop,
      translate: noop,
      rotate: noop,
      scale: noop,
      setTransform: noop,
      resetTransform: noop,
      setLineDash: noop,
      drawImage: noop,
      fillText: noop,
      strokeText: noop,
      measureText: (t: string) => ({ width: t.length * 7 }),
      createRadialGradient: mockGradient,
      createLinearGradient: mockGradient,
      createPattern: () => null,
      getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
      putImageData: noop,
      canvas: { width: 300, height: 150 }
    });

    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      writable: true,
      configurable: true,
      value: function getContext(contextId: string) {
        if (contextId === '2d') {
          return createMock2dContext();
        }
        return null;
      }
    });
  }

  if (typeof Element !== 'undefined' && typeof Element.prototype.scrollIntoView !== 'function') {
    Element.prototype.scrollIntoView = () => {};
  }

  // Prevent happy-dom component mounts from making real HTTP requests to localhost:3000
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({}), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })) as unknown as typeof fetch;
}
