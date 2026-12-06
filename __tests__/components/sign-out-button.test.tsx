import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { SignOutButton } from "@/components/sign-out-button"
import { authClientMock, router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/auth-client", () =>
  require("@/__tests__/helpers/mocks").authClientModule()
)

const signOut = authClientMock.signOut

const button = () => screen.getByRole("button", { name: "Sign Out" })

beforeEach(() => {
  signOut.mockReset().mockResolvedValue({ data: { success: true } })
})

describe("SignOutButton", () => {
  it("is a button labelled Sign Out", () => {
    render(<SignOutButton />)
    expect(button()).toBeVisible()
    expect(button()).toBeEnabled()
  })

  it("does nothing until it is clicked", () => {
    render(<SignOutButton />)
    expect(signOut).not.toHaveBeenCalled()
    expect(router.push).not.toHaveBeenCalled()
    expect(router.refresh).not.toHaveBeenCalled()
  })

  it("signs out once", async () => {
    render(<SignOutButton />)
    await userEvent.click(button())
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
  })

  it("goes to the login page and refreshes", async () => {
    render(<SignOutButton />)
    await userEvent.click(button())
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/login"))
    expect(router.push).toHaveBeenCalledTimes(1)
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })

  it("goes to the login page before refreshing", async () => {
    render(<SignOutButton />)
    await userEvent.click(button())
    await waitFor(() => expect(router.refresh).toHaveBeenCalled())
    expect(router.push.mock.invocationCallOrder[0]).toBeLessThan(
      router.refresh.mock.invocationCallOrder[0]
    )
  })

  it("waits for the sign-out to finish before leaving the page", async () => {
    let finish: (value: unknown) => void = () => {}
    signOut.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    render(<SignOutButton />)
    await userEvent.click(button())
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1))
    expect(router.push).not.toHaveBeenCalled()
    expect(router.refresh).not.toHaveBeenCalled()
    finish({ data: { success: true } })
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/login"))
    expect(router.refresh).toHaveBeenCalledTimes(1)
  })
})
