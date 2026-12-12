export {}

const mockSend = jest.fn()
const mockResendCtor = jest.fn()
const mockWelcomeEmail = jest.fn()
const mockPasswordResetEmail = jest.fn()

jest.mock("resend", () => ({
  Resend: function (apiKey: string) {
    mockResendCtor(apiKey)
    return { emails: { send: mockSend } }
  },
}))

jest.mock("@/components/emails/welcome-email", () => ({
  __esModule: true,
  default: (props: unknown) => mockWelcomeEmail(props),
}))

jest.mock("@/components/emails/password-reset-email", () => ({
  __esModule: true,
  default: (props: unknown) => mockPasswordResetEmail(props),
}))

const ENV_KEYS = ["RESEND_API_KEY", "EMAIL_DOMAIN", "BETTER_AUTH_URL"] as const
const originalEnv = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
)

type Env = Partial<Record<(typeof ENV_KEYS)[number], string>>

const fullEnv: Env = {
  RESEND_API_KEY: "re_test_key",
  EMAIL_DOMAIN: "wardrobe.example.com",
  BETTER_AUTH_URL: "https://wardrobe.example.com",
}

const disabledEnvs: [string, Env][] = [
  ["the API key is missing", { EMAIL_DOMAIN: "wardrobe.example.com" }],
  ["the domain is missing", { RESEND_API_KEY: "re_test_key" }],
  ["neither is set", {}],
  ["the API key is empty", { ...fullEnv, RESEND_API_KEY: "" }],
  ["the domain is empty", { ...fullEnv, EMAIL_DOMAIN: "" }],
]

function load(env: Env = fullEnv) {
  for (const key of ENV_KEYS) {
    const value = env[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  let mod!: typeof import("@/lib/email")
  jest.isolateModules(() => {
    mod = require("@/lib/email")
  })
  return mod
}

let warnSpy: jest.SpyInstance
let logSpy: jest.SpyInstance

beforeEach(() => {
  mockSend.mockResolvedValue({ data: { id: "email-1" }, error: null })
  mockWelcomeEmail.mockReturnValue("welcome-element")
  mockPasswordResetEmail.mockReturnValue("reset-element")
  warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {})
  logSpy = jest.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(() => {
  jest.restoreAllMocks()
  for (const key of ENV_KEYS) {
    const value = originalEnv[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
})

describe("email client setup", () => {
  it("creates the Resend client with the API key", () => {
    load()
    expect(mockResendCtor).toHaveBeenCalledTimes(1)
    expect(mockResendCtor).toHaveBeenCalledWith("re_test_key")
  })

  it.each([
    ["the API key is missing", { EMAIL_DOMAIN: "wardrobe.example.com" }],
    ["the API key is empty", { ...fullEnv, RESEND_API_KEY: "" }],
  ])("does not create a Resend client when %s", (_label, env) => {
    load(env)
    expect(mockResendCtor).not.toHaveBeenCalled()
  })
})

describe("sendWelcomeEmail", () => {
  it("sends the welcome email from the configured domain", async () => {
    const { sendWelcomeEmail } = load()
    await sendWelcomeEmail("sam@example.com", "Sam")
    expect(mockSend).toHaveBeenCalledTimes(1)
    expect(mockSend).toHaveBeenCalledWith({
      from: "Wardrobe <noreply@wardrobe.example.com>",
      to: ["sam@example.com"],
      subject: "Welcome to Wardrobe",
      react: "welcome-element",
    })
  })

  it("links the email to the login page of the app", async () => {
    const { sendWelcomeEmail } = load()
    await sendWelcomeEmail("sam@example.com", "Sam")
    expect(mockWelcomeEmail).toHaveBeenCalledTimes(1)
    expect(mockWelcomeEmail).toHaveBeenCalledWith({
      name: "Sam",
      loginLink: "https://wardrobe.example.com/login",
    })
  })

  it("ignores trailing slashes on the app URL", async () => {
    const { sendWelcomeEmail } = load({
      ...fullEnv,
      BETTER_AUTH_URL: "https://wardrobe.example.com//",
    })
    await sendWelcomeEmail("sam@example.com", "Sam")
    expect(mockWelcomeEmail).toHaveBeenCalledWith({
      name: "Sam",
      loginLink: "https://wardrobe.example.com/login",
    })
  })

  it("falls back to localhost when the app URL is not set", async () => {
    const { sendWelcomeEmail } = load({
      RESEND_API_KEY: "re_test_key",
      EMAIL_DOMAIN: "wardrobe.example.com",
    })
    await sendWelcomeEmail("sam@example.com", "Sam")
    expect(mockWelcomeEmail).toHaveBeenCalledWith({
      name: "Sam",
      loginLink: "http://localhost:3000/login",
    })
  })

  it("reports success and logs who it was sent to", async () => {
    const { sendWelcomeEmail } = load()
    await expect(sendWelcomeEmail("sam@example.com", "Sam")).resolves.toEqual({
      success: true,
    })
    expect(logSpy).toHaveBeenCalledTimes(1)
    expect(logSpy).toHaveBeenCalledWith("Sent welcome email to sam@example.com")
  })

  it("returns the provider's message when Resend reports an error", async () => {
    mockSend.mockResolvedValue({
      data: null,
      error: { name: "validation_error", message: "Domain is not verified" },
    })
    const { sendWelcomeEmail } = load()
    await expect(sendWelcomeEmail("sam@example.com", "Sam")).resolves.toEqual({
      success: false,
      error: "Domain is not verified",
    })
  })

  it("does not log a success line when the send fails", async () => {
    mockSend.mockResolvedValue({ data: null, error: { message: "boom" } })
    const { sendWelcomeEmail } = load()
    await sendWelcomeEmail("sam@example.com", "Sam")
    expect(logSpy).not.toHaveBeenCalled()
  })

  it.each(disabledEnvs)(
    "skips sending and says why when %s",
    async (_label, env) => {
      const { sendWelcomeEmail } = load(env)
      await expect(sendWelcomeEmail("sam@example.com", "Sam")).resolves.toEqual(
        { success: false, error: "Email service disabled" }
      )
      expect(mockSend).not.toHaveBeenCalled()
      expect(mockWelcomeEmail).not.toHaveBeenCalled()
      expect(warnSpy).toHaveBeenCalledWith(
        "Resend API key or email domain is missing. Skipping email send."
      )
    }
  )
})

describe("sendPasswordResetEmail", () => {
  const url = "https://wardrobe.example.com/api/auth/reset-password/tok?cb=%2Fx"

  it("sends the reset email from the configured domain", async () => {
    const { sendPasswordResetEmail } = load()
    await sendPasswordResetEmail({ email: "sam@example.com", url })
    expect(mockSend).toHaveBeenCalledTimes(1)
    expect(mockSend).toHaveBeenCalledWith({
      from: "Wardrobe <noreply@wardrobe.example.com>",
      to: ["sam@example.com"],
      subject: "Reset your Wardrobe password",
      react: "reset-element",
    })
  })

  it("puts the reset link in the template", async () => {
    const { sendPasswordResetEmail } = load()
    await sendPasswordResetEmail({ email: "sam@example.com", url })
    expect(mockPasswordResetEmail).toHaveBeenCalledTimes(1)
    expect(mockPasswordResetEmail).toHaveBeenCalledWith({ resetLink: url })
  })

  it("resolves without waiting for the provider", async () => {
    mockSend.mockReturnValue(new Promise(() => {}))
    const { sendPasswordResetEmail } = load()
    await expect(
      sendPasswordResetEmail({ email: "sam@example.com", url })
    ).resolves.toBeUndefined()
    expect(mockSend).toHaveBeenCalledTimes(1)
  })

  it("resolves even when Resend reports an error", async () => {
    mockSend.mockResolvedValue({ data: null, error: { message: "boom" } })
    const { sendPasswordResetEmail } = load()
    await expect(
      sendPasswordResetEmail({ email: "sam@example.com", url })
    ).resolves.toBeUndefined()
  })

  it("does not log anything when it sends", async () => {
    const { sendPasswordResetEmail } = load()
    await sendPasswordResetEmail({ email: "sam@example.com", url })
    expect(logSpy).not.toHaveBeenCalled()
    expect(warnSpy).not.toHaveBeenCalled()
  })

  it.each(disabledEnvs)(
    "does nothing but warn when %s",
    async (_label, env) => {
      const { sendPasswordResetEmail } = load(env)
      await expect(
        sendPasswordResetEmail({ email: "sam@example.com", url })
      ).resolves.toBeUndefined()
      expect(mockSend).not.toHaveBeenCalled()
      expect(mockPasswordResetEmail).not.toHaveBeenCalled()
      expect(warnSpy).toHaveBeenCalledWith(
        "Resend API key or email domain is missing. Skipping email send."
      )
    }
  )
})
