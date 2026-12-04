import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { canonicalPath } from "../server/utils/canonicalPath"
import { isPageRequest } from "../shared/utils/launch"

// Only the fields under test: the full NuxtConfig type is not needed here.
interface ConfigUnderTest {
  app: { buildAssetsDir?: string }
  experimental?: { emitRouteChunkError?: string | false }
}

// The config file calls the global `defineNuxtConfig` that Nuxt provides at build
// time. Here it is stubbed to an identity, so the test reads the plain object.
// Each call evaluates the file anew, as each build does, at the given time.
async function configBuiltAt(time: Date): Promise<ConfigUnderTest> {
  vi.setSystemTime(time)
  vi.resetModules()
  return (await import("../nuxt.config")).default as ConfigUnderTest
}

beforeEach(() => {
  vi.stubGlobal("defineNuxtConfig", (value: unknown) => value)
  vi.useFakeTimers({ toFake: ["Date"] })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe("build assets directory", () => {
  it("puts the build's files under a folder of their own inside /_nuxt/", async () => {
    const config = await configBuiltAt(new Date("2026-12-04T10:00:00Z"))
    expect(config.app.buildAssetsDir).toMatch(/^\/_nuxt\/[0-9a-z]+\/$/)
  })

  it("gives the next build a different folder", async () => {
    const first = await configBuiltAt(new Date("2026-12-04T10:00:00Z"))
    const next = await configBuiltAt(new Date("2026-12-04T10:05:00Z"))
    expect(next.app.buildAssetsDir).not.toBe(first.app.buildAssetsDir)
  })

  it("keeps the asset paths out of the waiting page and the canonical redirects", async () => {
    const config = await configBuiltAt(new Date("2026-12-04T10:00:00Z"))
    const asset = `${config.app.buildAssetsDir}Bx1aQ.js`
    expect(isPageRequest("GET", asset)).toBe(false)
    expect(canonicalPath(asset)).toBeNull()
  })

  // "manual" or false would leave a tab opened before a deploy broken.
  it("lets Nuxt reload the page on its own when a chunk is gone", async () => {
    const config = await configBuiltAt(new Date("2026-12-04T10:00:00Z"))
    expect([undefined, "automatic"]).toContain(config.experimental?.emitRouteChunkError)
  })
})
