import type { ComponentProps } from "react"
import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "@/components/ui/toast"
import { PersonalForm } from "@/components/account/personal-form"
import { authClientMock, router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/auth-client", () =>
  require("@/__tests__/helpers/mocks").authClientModule()
)

type User = ComponentProps<typeof PersonalForm>["user"]

const user: User = {
  id: "user-1",
  name: "Sam",
  email: "sam@example.com",
  emailVerified: true,
  image: null,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
}

let add: jest.SpyInstance

const nameInput = () => screen.getByLabelText("Name")
const save = () => screen.getByRole("button", { name: "Save Changes" })
const cancel = () => screen.getByRole("button", { name: "Cancel" })

async function rename(to: string) {
  const input = nameInput()
  await userEvent.clear(input)
  if (to) await userEvent.type(input, to)
}

beforeEach(() => {
  add = jest.spyOn(toast, "add").mockReturnValue("toast-id")
  authClientMock.updateUser.mockReset().mockResolvedValue({ error: null })
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("PersonalForm", () => {
  describe("initial state", () => {
    it("shows the user's name in a labelled text field", () => {
      render(<PersonalForm user={user} />)
      expect(nameInput()).toHaveValue("Sam")
      expect(nameInput()).toHaveAttribute("type", "text")
      expect(nameInput()).toHaveAttribute("autocomplete", "name")
    })

    it("disables Save Changes and Cancel until something changes", () => {
      render(<PersonalForm user={user} />)
      expect(save()).toBeDisabled()
      expect(cancel()).toBeDisabled()
    })

    it("does not flag the field as invalid", () => {
      render(<PersonalForm user={user} />)
      expect(nameInput()).toHaveAttribute("aria-invalid", "false")
    })
  })

  describe("editing", () => {
    it("enables Save Changes and Cancel once the name changes", async () => {
      render(<PersonalForm user={user} />)
      await userEvent.type(nameInput(), "uel")
      expect(nameInput()).toHaveValue("Samuel")
      expect(save()).toBeEnabled()
      expect(cancel()).toBeEnabled()
    })

    it("disables them again when the name is put back", async () => {
      render(<PersonalForm user={user} />)
      await userEvent.type(nameInput(), "x")
      await userEvent.type(nameInput(), "{Backspace}")
      expect(nameInput()).toHaveValue("Sam")
      expect(save()).toBeDisabled()
    })

    it("restores the original name when Cancel is clicked", async () => {
      render(<PersonalForm user={user} />)
      await rename("Someone else")
      await userEvent.click(cancel())
      expect(nameInput()).toHaveValue("Sam")
      expect(save()).toBeDisabled()
      expect(cancel()).toBeDisabled()
      expect(authClientMock.updateUser).not.toHaveBeenCalled()
    })

    it("takes the new name when the user prop changes", () => {
      const { rerender } = render(<PersonalForm user={user} />)
      rerender(<PersonalForm user={{ ...user, name: "Samantha" }} />)
      expect(nameInput()).toHaveValue("Samantha")
      expect(save()).toBeDisabled()
    })
  })

  describe("validation", () => {
    it("rejects an empty name", async () => {
      render(<PersonalForm user={user} />)
      await rename("")
      await userEvent.click(save())
      expect(await screen.findByText("Name cannot be empty")).toBeVisible()
      expect(nameInput()).toHaveAttribute("aria-invalid", "true")
      expect(authClientMock.updateUser).not.toHaveBeenCalled()
      expect(add).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("rejects a name that is only spaces", async () => {
      render(<PersonalForm user={user} />)
      await rename("   ")
      await userEvent.click(save())
      expect(await screen.findByText("Name cannot be empty")).toBeVisible()
      expect(authClientMock.updateUser).not.toHaveBeenCalled()
    })

    it("clears the error once the name is valid again", async () => {
      render(<PersonalForm user={user} />)
      await rename("")
      await userEvent.click(save())
      await screen.findByText("Name cannot be empty")
      await userEvent.type(nameInput(), "Sam")
      await waitFor(() =>
        expect(
          screen.queryByText("Name cannot be empty")
        ).not.toBeInTheDocument()
      )
      expect(nameInput()).toHaveAttribute("aria-invalid", "false")
    })
  })

  describe("saving", () => {
    it("sends the new name to the auth client", async () => {
      render(<PersonalForm user={user} />)
      await rename("Samuel")
      await userEvent.click(save())
      await waitFor(() =>
        expect(authClientMock.updateUser).toHaveBeenCalledWith({
          name: "Samuel",
        })
      )
      expect(authClientMock.updateUser).toHaveBeenCalledTimes(1)
    })

    it("sends the name without surrounding spaces", async () => {
      render(<PersonalForm user={user} />)
      await rename("  Samuel  ")
      await userEvent.click(save())
      await waitFor(() =>
        expect(authClientMock.updateUser).toHaveBeenCalledWith({
          name: "Samuel",
        })
      )
    })

    it("confirms with a toast and refreshes the page on success", async () => {
      render(<PersonalForm user={user} />)
      await rename("Samuel")
      await userEvent.click(save())
      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledWith({
        title: "Personal information updated.",
        type: "success",
      })
    })

    it("shows the auth error and does not refresh when the update fails", async () => {
      authClientMock.updateUser.mockResolvedValue({
        error: { message: "Name is taken" },
      })
      render(<PersonalForm user={user} />)
      await rename("Samuel")
      await userEvent.click(save())
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Name is taken",
          type: "error",
        })
      )
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("shows a fallback message and does not refresh when the request throws", async () => {
      authClientMock.updateUser.mockRejectedValue(new Error("offline"))
      render(<PersonalForm user={user} />)
      await rename("Samuel")
      await userEvent.click(save())
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Failed to update personal information.",
          type: "error",
        })
      )
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("keeps what the user typed when saving fails", async () => {
      authClientMock.updateUser.mockResolvedValue({ error: { message: "No" } })
      render(<PersonalForm user={user} />)
      await rename("Samuel")
      await userEvent.click(save())
      await waitFor(() => expect(add).toHaveBeenCalled())
      expect(nameInput()).toHaveValue("Samuel")
      expect(save()).toBeEnabled()
    })

    it("disables both buttons while the request is in flight", async () => {
      let finish: (value: { error: null }) => void = () => {}
      authClientMock.updateUser.mockReturnValue(
        new Promise((resolve) => (finish = resolve))
      )
      render(<PersonalForm user={user} />)
      await rename("Samuel")
      await userEvent.click(save())
      await waitFor(() => expect(save()).toBeDisabled())
      expect(cancel()).toBeDisabled()
      finish({ error: null })
      await waitFor(() => expect(router.refresh).toHaveBeenCalled())
      await waitFor(() => expect(save()).toBeEnabled())
    })
  })
})
