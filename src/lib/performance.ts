/** Bounded, payload-free browser timings; inspect Performance > User Timing in DevTools. */
export async function timed<T>(name: string, action: () => Promise<T>): Promise<T> {
  const start = performance.now()
  try {
    return await action()
  } finally {
    performance.measure(`rokai:${name}`, { start, end: performance.now() })
    // Retain a small rolling window for diagnostics without growing forever in an open tab.
    if (performance.getEntriesByName(`rokai:${name}`, 'measure').length > 100)
      performance.clearMeasures(`rokai:${name}`)
  }
}
