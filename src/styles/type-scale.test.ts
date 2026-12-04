import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const SRC = join(__dirname, "..")
const BANNED =
  /text-\[[0-9.]+px\]|\btext-(xs|sm|base|lg|xl|[2-9]xl)\b|text-\[clamp/

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) walk(full, out)
    else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full)
    }
  }
  return out
}

describe("type scale", () => {
  it("uses only text-1..text-8 tokens, no ad-hoc or default Tailwind sizes", () => {
    const hits: string[] = []
    for (const file of walk(SRC)) {
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (BANNED.test(line)) {
            hits.push(`${file.slice(SRC.length - 3)}:${i + 1}: ${line.trim()}`)
          }
        })
    }
    expect(hits, hits.join("\n")).toEqual([])
  })
})
