import { Client } from "pg"

type DbModule = typeof import("@/lib/db")

const ENV_KEYS = [
  "POSTGRES_HOST",
  "POSTGRES_PORT",
  "POSTGRES_USER",
  "POSTGRES_PASSWORD",
  "POSTGRES_DB",
] as const

const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
)

const loaded: DbModule[] = []

function loadDb(env: Partial<Record<(typeof ENV_KEYS)[number], string>> = {}) {
  for (const key of ENV_KEYS) delete process.env[key]
  Object.assign(process.env, env)
  let mod!: DbModule
  jest.isolateModules(() => {
    mod = require("@/lib/db")
  })
  loaded.push(mod)
  return mod
}

function parsedBy(url: string) {
  const client = new Client({ connectionString: url })
  return {
    user: client.user,
    password: client.password,
    host: client.host,
    port: client.port,
    database: client.database,
  }
}

afterEach(async () => {
  await Promise.all(loaded.splice(0).map((mod) => mod.sqlConn.$client.end()))
  for (const key of ENV_KEYS) {
    if (originalEnv[key] === undefined) delete process.env[key]
    else process.env[key] = originalEnv[key]
  }
})

describe("DATABASE_URL", () => {
  it("falls back to the local development defaults", () => {
    const { DATABASE_URL } = loadDb()
    expect(DATABASE_URL).toBe(
      "postgres://wardrobe_user:wardrobe@db:5432/wardrobedb"
    )
  })

  it("is built from the POSTGRES_* variables", () => {
    const { DATABASE_URL } = loadDb({
      POSTGRES_HOST: "10.0.0.5",
      POSTGRES_PORT: "6543",
      POSTGRES_USER: "sam",
      POSTGRES_PASSWORD: "secret",
      POSTGRES_DB: "closet",
    })
    expect(DATABASE_URL).toBe("postgres://sam:secret@10.0.0.5:6543/closet")
  })

  it("overrides each variable independently", () => {
    expect(loadDb({ POSTGRES_HOST: "localhost" }).DATABASE_URL).toBe(
      "postgres://wardrobe_user:wardrobe@localhost:5432/wardrobedb"
    )
    expect(loadDb({ POSTGRES_PORT: "5433" }).DATABASE_URL).toBe(
      "postgres://wardrobe_user:wardrobe@db:5433/wardrobedb"
    )
    expect(loadDb({ POSTGRES_DB: "other" }).DATABASE_URL).toBe(
      "postgres://wardrobe_user:wardrobe@db:5432/other"
    )
  })

  it.each([
    "p@ss",
    "ab/cd",
    "hash#tag",
    "what?",
    "50%off",
    "a:b",
    "sp ace",
    "AbC+/dEf==",
  ])("round-trips the password %j through the pg driver", (password) => {
    const { DATABASE_URL } = loadDb({ POSTGRES_PASSWORD: password })
    expect(parsedBy(DATABASE_URL)).toMatchObject({
      user: "wardrobe_user",
      password,
      host: "db",
      port: 5432,
      database: "wardrobedb",
    })
  })

  it("round-trips a username with special characters", () => {
    const { DATABASE_URL } = loadDb({ POSTGRES_USER: "sam/home#1" })
    expect(parsedBy(DATABASE_URL)).toMatchObject({
      user: "sam/home#1",
      password: "wardrobe",
      host: "db",
      database: "wardrobedb",
    })
  })
})

describe("configuration guard", () => {
  it("throws when POSTGRES_USER is set but empty", () => {
    expect(() => loadDb({ POSTGRES_USER: "" })).toThrow(
      "Missing database configuration. Set POSTGRES_USER/POSTGRES_PASSWORD."
    )
  })

  it("throws when POSTGRES_PASSWORD is set but empty", () => {
    expect(() => loadDb({ POSTGRES_PASSWORD: "" })).toThrow(
      "Missing database configuration"
    )
  })

  it("does not throw when they are unset, because defaults apply", () => {
    expect(() => loadDb()).not.toThrow()
  })
})

describe("sqlConn", () => {
  it("is backed by a pg pool configured with the connection string", () => {
    const { sqlConn, DATABASE_URL } = loadDb({ POSTGRES_PASSWORD: "x/y" })
    expect(typeof sqlConn.$client.connect).toBe("function")
    expect(sqlConn.$client.options.connectionString).toBe(DATABASE_URL)
  })

  it("does not open a connection when the module loads", () => {
    const { sqlConn } = loadDb()
    expect(sqlConn.$client.totalCount).toBe(0)
  })

  it("knows the schema's tables for relational queries", () => {
    const { sqlConn } = loadDb()
    expect(Object.keys(sqlConn.query)).toEqual(
      expect.arrayContaining(["users", "items", "categories", "itemImages"])
    )
  })

  it("has the relations wired so related rows can be loaded", () => {
    const { sqlConn } = loadDb()
    const { sql } = sqlConn.query.items
      .findMany({ with: { category: true, images: true } })
      .toSQL()
    expect(sql).toContain('"categories"')
    expect(sql).toContain('"item_images"')
  })
})
