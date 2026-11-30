import nextJest from "next/jest.js"

const createJestConfig = nextJest({ dir: "./" })

const shared = {
  setupFilesAfterEnv: ["<rootDir>/jest.setup.ts"],
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/$1" },
  clearMocks: true,
}

export default async () => {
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
    collectCoverageFrom: [
      "lib/**/*.{ts,tsx}",
      "components/**/*.{ts,tsx}",
      "hooks/**/*.{ts,tsx}",
      "!**/*.d.ts",
      "!components/ui/**",
    ],
  }
}
