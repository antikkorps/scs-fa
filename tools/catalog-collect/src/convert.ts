// `pnpm convert <supplier> <file>`: a supplier that hands resellers its whole
// catalogue as a file (Europarm) needs no crawl. Its export becomes the same
// work/collected/<supplier>.jsonl a collection writes, so `pnpm triage` treats
// it like any other. A new export replaces the previous one: it is a snapshot.

import { readFile, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import type { CollectedProduct } from "@armurier/shared"
import { readSpreadsheet } from "@armurier/shared/spreadsheet"
import { type ExportIssue, europarmProducts } from "./sources/europarm.js"

type Converter = (table: string[][]) => { products: CollectedProduct[]; issues: ExportIssue[] }

const CONVERTERS: Record<string, Converter> = { europarm: europarmProducts }

const jsonLines = (items: unknown[]) => items.map((item) => `${JSON.stringify(item)}\n`).join("")

export async function convert(args: string[], collectedDir: string, log: (message: string) => void): Promise<void> {
  const [id, file] = args
  const converter = id ? CONVERTERS[id] : undefined
  if (!converter || !file) {
    throw new Error(`Usage: convert <supplier> <file.xlsx|file.csv> — suppliers: ${Object.keys(CONVERTERS).join(", ")}`)
  }
  const { products, issues } = converter(await readSpreadsheet(await readFile(resolve(file))))
  await writeFile(join(collectedDir, `${id}.jsonl`), jsonLines(products))
  await writeFile(join(collectedDir, `${id}.errors.jsonl`), jsonLines(issues))
  log(`${id}: ${products.length} products converted, ${issues.length} unusable rows`)
  for (const issue of issues.slice(0, 10)) log(`   line ${issue.line}: ${issue.message}`)
}
