import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeBookRecord, type BookRecord } from './books.ts'

let migratedLegacy = false

/**
 * One-shot import of older `data/books/*.json` files into the DB.
 * Safe to call repeatedly — skips wallets that already exist in DB.
 */
export async function migrateLegacyBookFiles(): Promise<void> {
  if (migratedLegacy) return
  migratedLegacy = true

  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../..',
  )
  const dir = path.join(root, 'data', 'books')
  let files: string[] = []
  try {
    files = (await readdir(dir)).filter((f) => f.endsWith('.json'))
  } catch {
    return
  }

  for (const file of files) {
    try {
      const raw = await readFile(path.join(dir, file), 'utf8')
      const parsed = JSON.parse(raw, (_k, v) => {
        if (
          v &&
          typeof v === 'object' &&
          '__bigint' in v &&
          Object.keys(v).length === 1
        ) {
          return BigInt((v as { __bigint: string }).__bigint)
        }
        return v
      }) as BookRecord
      if (!parsed?.userId || !parsed.bucket || !parsed.budget) continue
      const { readBookRecord } = await import('./books.ts')
      const existing = await readBookRecord(parsed.userId)
      if (existing) continue
      await writeBookRecord(parsed.userId, {
        ...parsed,
        watchedSymbols: Array.isArray(parsed.watchedSymbols)
          ? parsed.watchedSymbols
          : [],
      })
    } catch {
      /* skip corrupt legacy files */
    }
  }
}
