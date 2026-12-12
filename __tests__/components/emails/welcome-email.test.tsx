/**
 * @jest-environment node
 */
import { render } from "react-email"
import WelcomeEmail from "@/components/emails/welcome-email"

const login = "https://wardrobe.example.com/login"

describe("WelcomeEmail", () => {
  it("greets the user by name", async () => {
    const html = await render(<WelcomeEmail name="Sam" loginLink={login} />)
    expect(html).toMatch(/Welcome to Wardrobe, (<!-- -->)?Sam(<!-- -->)?!/)
  })

  it("links the button to the login page", async () => {
    const html = await render(<WelcomeEmail name="Sam" loginLink={login} />)
    expect(html).toContain(`href="${login}"`)
    expect(html).toContain("Go to Wardrobe")
  })

  it("tells the user what to do next", async () => {
    const html = await render(<WelcomeEmail name="Sam" loginLink={login} />)
    expect(html).toContain("log in to your account")
    expect(html).toContain("recently created a Wardrobe")
  })

  it("escapes a name containing markup", async () => {
    const html = await render(
      <WelcomeEmail name="<script>alert(1)</script>" loginLink={login} />
    )
    expect(html).not.toContain("<script>")
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;")
  })

  it("renders a plain-text version with the login link", async () => {
    const text = await render(<WelcomeEmail name="Sam" loginLink={login} />, {
      plainText: true,
    })
    expect(text).toContain(login)
    expect(text).toContain("Sam")
  })
})
