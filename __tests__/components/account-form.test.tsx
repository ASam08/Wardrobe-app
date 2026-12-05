import type { ComponentProps } from "react"
import { render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import AccountForm from "@/components/account-form"
import { EmailForm } from "@/components/account/email-form"
import { PasswordForm } from "@/components/account/password-form"
import { PersonalForm } from "@/components/account/personal-form"

jest.mock("@/components/account/personal-form", () => ({
  PersonalForm: jest.fn(({ user }: { user: { name: string } }) => (
    <div data-testid="personal-form">{user.name}</div>
  )),
}))
jest.mock("@/components/account/email-form", () => ({
  EmailForm: jest.fn(({ user }: { user: { email: string } }) => (
    <div data-testid="email-form">{user.email}</div>
  )),
}))
jest.mock("@/components/account/password-form", () => ({
  PasswordForm: jest.fn(() => <div data-testid="password-form" />),
}))

type User = ComponentProps<typeof AccountForm>["user"]

const user: User = {
  id: "user-1",
  name: "Sam",
  email: "sam@example.com",
  emailVerified: true,
  image: null,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
}

const tab = (name: string) => screen.getByRole("tab", { name })

describe("AccountForm", () => {
  it("shows a tab for each section", () => {
    render(<AccountForm user={user} />)
    const tabs = within(screen.getByRole("tablist")).getAllByRole("tab")
    expect(tabs.map((t) => t.textContent)).toEqual([
      "Personal",
      "Email",
      "Password",
    ])
  })

  it("selects the Personal tab by default", () => {
    render(<AccountForm user={user} />)
    expect(tab("Personal")).toHaveAttribute("aria-selected", "true")
    expect(tab("Email")).toHaveAttribute("aria-selected", "false")
    expect(tab("Password")).toHaveAttribute("aria-selected", "false")
  })

  it("shows only the personal section at first", () => {
    render(<AccountForm user={user} />)
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1)
    expect(screen.getByTestId("personal-form")).toBeInTheDocument()
    expect(screen.queryByTestId("email-form")).not.toBeInTheDocument()
    expect(screen.queryByTestId("password-form")).not.toBeInTheDocument()
  })

  it("titles the section and separates the title from the form", () => {
    render(<AccountForm user={user} />)
    const panel = screen.getByRole("tabpanel")
    expect(within(panel).getByText("Personal")).toBeInTheDocument()
    expect(within(panel).getByRole("separator")).toBeInTheDocument()
    expect(within(panel).getByTestId("personal-form")).toBeInTheDocument()
  })

  it("gives the personal form the user", () => {
    render(<AccountForm user={user} />)
    expect(PersonalForm).toHaveBeenCalledWith({ user }, undefined)
    expect(screen.getByTestId("personal-form")).toHaveTextContent("Sam")
  })

  it("switches to the email section", async () => {
    render(<AccountForm user={user} />)
    await userEvent.click(tab("Email"))
    expect(tab("Email")).toHaveAttribute("aria-selected", "true")
    expect(tab("Personal")).toHaveAttribute("aria-selected", "false")
    const panel = screen.getByRole("tabpanel")
    expect(within(panel).getByText("Email")).toBeInTheDocument()
    expect(within(panel).getByTestId("email-form")).toHaveTextContent(
      "sam@example.com"
    )
    expect(screen.queryByTestId("personal-form")).not.toBeInTheDocument()
  })

  it("gives the email form the user", async () => {
    render(<AccountForm user={user} />)
    await userEvent.click(tab("Email"))
    expect(EmailForm).toHaveBeenCalledWith({ user }, undefined)
  })

  it("switches to the password section", async () => {
    render(<AccountForm user={user} />)
    await userEvent.click(tab("Password"))
    expect(tab("Password")).toHaveAttribute("aria-selected", "true")
    const panel = screen.getByRole("tabpanel")
    expect(within(panel).getByText("Password")).toBeInTheDocument()
    expect(within(panel).getByTestId("password-form")).toBeInTheDocument()
    expect(screen.queryByTestId("personal-form")).not.toBeInTheDocument()
    expect(screen.queryByTestId("email-form")).not.toBeInTheDocument()
  })

  it("does not give the password form a user", async () => {
    render(<AccountForm user={user} />)
    await userEvent.click(tab("Password"))
    expect(PasswordForm).toHaveBeenCalledWith({}, undefined)
  })

  it("can move between sections and back again", async () => {
    render(<AccountForm user={user} />)
    await userEvent.click(tab("Email"))
    await userEvent.click(tab("Password"))
    await userEvent.click(tab("Personal"))
    expect(tab("Personal")).toHaveAttribute("aria-selected", "true")
    expect(screen.getByTestId("personal-form")).toBeInTheDocument()
    expect(screen.queryByTestId("email-form")).not.toBeInTheDocument()
    expect(screen.queryByTestId("password-form")).not.toBeInTheDocument()
  })

  it("can be driven from the keyboard", async () => {
    render(<AccountForm user={user} />)
    await userEvent.tab()
    expect(tab("Personal")).toHaveFocus()
    await userEvent.keyboard("{ArrowRight}{Enter}")
    expect(tab("Email")).toHaveAttribute("aria-selected", "true")
    expect(screen.getByTestId("email-form")).toBeInTheDocument()
  })
})
