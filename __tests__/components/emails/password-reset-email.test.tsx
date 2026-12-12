/**
 * @jest-environment node
 */
import { render } from "react-email"
import PasswordResetEmail from "@/components/emails/password-reset-email"

const link =
  "https://wardrobe.example.com/api/auth/reset-password/tok?cb=%2Fx&a=1"

describe("PasswordResetEmail", () => {
  it("links the button to the reset URL", async () => {
    const html = await render(<PasswordResetEmail resetLink={link} />)
    expect(html).toContain(`href="${link.replace("&", "&amp;")}"`)
    expect(html).toContain("Reset Password")
  })

  it("puts the reset URL in the plain-text version too", async () => {
    const text = await render(<PasswordResetEmail resetLink={link} />, {
      plainText: true,
    })
    expect(text).toContain(
      "https://wardrobe.example.com/api/auth/reset-password/tok"
    )
  })

  it("explains what the email is for", async () => {
    const html = await render(<PasswordResetEmail resetLink={link} />)
    expect(html).toContain("Password Reset Request")
    expect(html).toContain("choose a new password")
  })

  it("says the link expires in 1 hour by default", async () => {
    const html = await render(<PasswordResetEmail resetLink={link} />)
    expect(html).toContain("link expires in 1 hour<")
    expect(html).toContain("This link expires in 1 hour.")
    expect(html).not.toContain("1 hours")
  })

  it("pluralises the expiry for other lifetimes", async () => {
    const html = await render(
      <PasswordResetEmail resetLink={link} expiresInHours={2} />
    )
    expect(html).toContain("link expires in 2 hours<")
    expect(html).toContain("This link expires in 2 hours.")
  })

  it("tells people who didn't ask for a reset to ignore it", async () => {
    const html = await render(<PasswordResetEmail resetLink={link} />)
    expect(html).toContain("you can safely ignore this email")
  })
})
