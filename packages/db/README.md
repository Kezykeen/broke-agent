# @broke-agent/db

One Postgres store (`POSTGRES_URL`):

- `src/books.ts` — per-wallet books (`wallet_books`), also exported from `@broke-agent/db`.
- `src/bucketSync.ts` — upserts UI buckets into relational `buckets` / `bucket_allocations` so `decisions.run` sees plans.
- `src/pg/` — system schema (research, listening, inference), exported from `@broke-agent/db/pg`.

## Postgres with pgvector

The system schema needs the pgvector extension. Listening stores claim embeddings and cluster centroids as `vector(512)` and searches them with an HNSW cosine index. Migration `0001_listening` runs `CREATE EXTENSION IF NOT EXISTS vector`. Wallet books (`0002_wallet_books`) do not need pgvector.

### Local server (Docker)

Start Docker Desktop, then from the repo root:

```powershell
docker compose up -d db
```

```powershell
$env:POSTGRES_URL = "postgres://broke:broke@localhost:5434/broke_agent"
```

```powershell
yarn workspace @broke-agent/db db:migrate
```

The container uses the `pgvector/pgvector:pg17` image on port 5434, so it doesn't clash with a Postgres already installed on 5432 or 5433. Data lives in the `broke-agent-pg` volume. `openSystemDb()` also applies migrations whenever the worker or CLI opens the database. Book API cold starts also `CREATE TABLE IF NOT EXISTS wallet_books`.

### Hosted Postgres

Use any provider that offers pgvector, such as Neon, Supabase or RDS. Set `POSTGRES_URL` and run `db:migrate`. The migrating role must be allowed to create the extension, or someone must run `CREATE EXTENSION vector` first.

### No server (PGlite)

Set `PGLITE_DIR` to a folder instead of `POSTGRES_URL`. You get real Postgres in-process, with pgvector loaded from `@electric-sql/pglite-pgvector`. This is fine for trying the CLI, but pg-boss needs a real server for the worker. Tests use `createTestDb()` from `@broke-agent/db/pg/testing`, which gives a fresh in-memory PGlite with pgvector loaded.

## Changing the schema

Edit `src/pg/schema.ts`, then generate a migration:

```powershell
yarn workspace @broke-agent/db db:generate
```

drizzle-kit does not write `CREATE EXTENSION`. A new extension goes at the top of the generated SQL by hand.
