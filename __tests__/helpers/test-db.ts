import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { migrate } from "drizzle-orm/pglite/migrator"
import { getTableName, is, sql } from "drizzle-orm"
import { PgTable } from "drizzle-orm/pg-core"
import * as relations from "@/db/relations"
import * as schema from "@/db/schema"

const tableNames = Object.values(schema as Record<string, unknown>)
  .filter((value): value is PgTable => is(value, PgTable))
  .map((table) => `"${getTableName(table)}"`)

let client: PGlite | undefined
let instance: ReturnType<typeof create> | undefined
let migrated: Promise<void> | undefined

function create() {
  client = new PGlite()
  return drizzle(client, { schema: { ...schema, ...relations } })
}

export function testDb() {
  return (instance ??= create())
}

export async function setupTestDb() {
  migrated ??= migrate(testDb(), { migrationsFolder: "./db/migrations" })
  await migrated
}

export async function resetTestDb() {
  await testDb().execute(
    sql.raw(`TRUNCATE TABLE ${tableNames.join(", ")} RESTART IDENTITY CASCADE`)
  )
}

export async function closeTestDb() {
  await client?.close()
  client = undefined
  instance = undefined
  migrated = undefined
}
