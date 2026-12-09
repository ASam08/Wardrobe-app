import nextJest from "next/jest.js"

const createJestConfig = nextJest({ dir: "./" })

const shared = {
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" },
  clearMocks: true,
}

const config = async () => {
  const [logic, ui] = await Promise.all([
    createJestConfig({
      ...shared,
      displayName: "logic",
      testEnvironment: "node",
      testMatch: ["<rootDir>/__tests__/**/*.test.ts"],
    })(),
    createJestConfig({
      ...shared,
      displayName: "ui",
      testEnvironment: "jsdom",
      testMatch: ["<rootDir>/__tests__/**/*.test.tsx"],
    })(),
  ])

  return {
    projects: [logic, ui],
    testTimeout: 30000,
    collectCoverage: true,
    collectCoverageFrom: [
      "app/**/*.{ts,tsx}",
      "lib/**/*.{ts,tsx}",
      "hooks/**/*.{ts,tsx}",
      "components/**/*.{ts,tsx}",
      "!components/ui/**",
      "!**/*.d.ts",
      "!**/node_modules/**",
      "!**/.next/**",
      "!app/**/layout.{ts,tsx}",
      "!**/fonts.ts",
      "!lib/constants.ts",
      "!lib/definitions.ts",
      "!lib/auth.ts",
      "!lib/auth-client.ts",
      "!app/api/auth/**/*.{ts,tsx}",
    ],
    coverageDirectory: "coverage",
    coverageProvider: "v8",
    coverageReporters: ["json", "text", "lcov"],
  }
}

export default config
