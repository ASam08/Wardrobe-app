import type { ComponentProps } from "react"
import { render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { toast } from "@/components/ui/toast"
import AdminActions from "@/components/admin/admin-actions"
import { defaultBanReasons } from "@/lib/constants"
import { authClientMock, router } from "@/__tests__/helpers/mocks"

jest.mock("next/navigation", () =>
  require("@/__tests__/helpers/mocks").navigationMock()
)
jest.mock("@/lib/auth-client", () =>
  require("@/__tests__/helpers/mocks").authClientModule()
)

type Props = ComponentProps<typeof AdminActions>

const target: Props = {
  id: "user-2",
  name: "Alex Target",
  email: "alex@example.com",
  emailVerified: true,
  image: null,
  createdAt: new Date("2026-01-01"),
  updatedAt: new Date("2026-01-02"),
  role: "user",
  banned: false,
  banReason: null,
  banExpires: null,
  currentUserId: "user-1",
}

const { admin } = authClientMock

let add: jest.SpyInstance

const renderActions = (over: Partial<Props> = {}) =>
  render(<AdminActions {...target} {...over} />)

const menuItem = (name: string | RegExp) =>
  screen.getByRole("menuitem", { name })

async function openMenu() {
  await userEvent.click(screen.getByRole("button", { name: "Open menu" }))
  return screen.findByRole("menu")
}

async function choose(name: string | RegExp) {
  await openMenu()
  await userEvent.click(menuItem(name))
}

beforeEach(() => {
  add = jest.spyOn(toast, "add").mockReturnValue("toast-id")
  for (const fn of [
    admin.unbanUser,
    admin.banUser,
    admin.setRole,
    admin.removeUser,
  ]) {
    fn.mockReset().mockResolvedValue({ data: {}, error: null })
  }
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("AdminActions", () => {
  describe("trigger", () => {
    it("is an icon button called Open menu by default", () => {
      renderActions()
      expect(screen.getByRole("button", { name: "Open menu" })).toBeVisible()
    })

    it("can be replaced with a custom trigger", async () => {
      renderActions({ trigger: <button>Manage</button> })
      expect(
        screen.queryByRole("button", { name: "Open menu" })
      ).not.toBeInTheDocument()
      await userEvent.click(screen.getByRole("button", { name: "Manage" }))
      expect(await screen.findByRole("menu")).toBeVisible()
    })

    it("keeps the menu and dialogs closed until asked", () => {
      renderActions()
      expect(screen.queryByRole("menu")).not.toBeInTheDocument()
      expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    })
  })

  describe("menu for another user", () => {
    it("offers edit, status and danger zone actions", async () => {
      renderActions()
      const menu = await openMenu()
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent)
      ).toEqual(["Edit", "Ban", "Set as Admin", "Delete"])
      expect(within(menu).getByText("Account Status")).toBeVisible()
      expect(within(menu).getByText("Danger Zone")).toBeVisible()
      expect(within(menu).getAllByRole("separator")).toHaveLength(2)
    })

    it("offers Enable instead of Ban for a banned user", async () => {
      renderActions({ banned: true })
      const menu = await openMenu()
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent)
      ).toEqual(["Edit", "Enable", "Set as Admin", "Delete"])
    })

    it("offers Set as User for an admin", async () => {
      renderActions({ role: "admin" })
      await openMenu()
      expect(menuItem("Set as User")).toBeVisible()
      expect(
        screen.queryByRole("menuitem", { name: "Set as Admin" })
      ).not.toBeInTheDocument()
    })
  })

  describe("menu for yourself", () => {
    it("only offers Edit", async () => {
      renderActions({ currentUserId: target.id })
      const menu = await openMenu()
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent)
      ).toEqual(["Edit"])
      expect(within(menu).queryByText("Account Status")).toBeNull()
      expect(within(menu).queryByText("Danger Zone")).toBeNull()
      expect(within(menu).queryByRole("separator")).toBeNull()
    })
  })

  describe("edit", () => {
    it("opens the edit dialog for this user", async () => {
      renderActions()
      await choose("Edit")
      const dialog = await screen.findByRole("dialog")
      expect(within(dialog).getByText("Edit User")).toBeVisible()
      expect(within(dialog).getByLabelText("Name")).toHaveValue("Alex Target")
      expect(within(dialog).getByLabelText("Email")).toHaveValue(
        "alex@example.com"
      )
    })

    it("closes the edit dialog again with Cancel", async () => {
      renderActions()
      await choose("Edit")
      const dialog = await screen.findByRole("dialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Cancel" })
      )
      await waitFor(() =>
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
      )
    })

    it("lets users edit their own account", async () => {
      renderActions({ currentUserId: target.id })
      await choose("Edit")
      expect(await screen.findByRole("dialog")).toBeVisible()
    })
  })

  describe("enabling a banned user", () => {
    it("unbans the user, confirms and refreshes", async () => {
      renderActions({ banned: true })
      await choose("Enable")
      await waitFor(() =>
        expect(admin.unbanUser).toHaveBeenCalledWith({ userId: "user-2" })
      )
      expect(admin.unbanUser).toHaveBeenCalledTimes(1)
      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledWith({
        title: "User enabled",
        type: "success",
      })
    })

    it("shows the error and does not refresh when it fails", async () => {
      admin.unbanUser.mockResolvedValue({ error: { message: "Not allowed" } })
      renderActions({ banned: true })
      await choose("Enable")
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Not allowed",
          type: "error",
        })
      )
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("uses a fallback message when the request throws", async () => {
      admin.unbanUser.mockRejectedValue(new Error("offline"))
      renderActions({ banned: true })
      await choose("Enable")
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Couldn't enable user",
          type: "error",
        })
      )
      expect(router.refresh).not.toHaveBeenCalled()
    })
  })

  describe("banning a user", () => {
    async function openBanReasons() {
      await openMenu()
      await userEvent.click(menuItem("Ban"))
      return screen.findByText(defaultBanReasons[0])
    }

    it("lists every default ban reason", async () => {
      renderActions()
      await openBanReasons()
      for (const reason of defaultBanReasons) {
        expect(menuItem(reason)).toBeVisible()
      }
    })

    it.each(defaultBanReasons)("bans with the reason %s", async (reason) => {
      renderActions()
      await openBanReasons()
      await userEvent.click(menuItem(reason))
      await waitFor(() =>
        expect(admin.banUser).toHaveBeenCalledWith({
          userId: "user-2",
          banReason: reason,
        })
      )
      expect(admin.banUser).toHaveBeenCalledTimes(1)
    })

    it("confirms and refreshes on success", async () => {
      renderActions()
      await openBanReasons()
      await userEvent.click(menuItem("Spamming"))
      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledWith({
        title: "User banned",
        type: "success",
      })
    })

    it("shows the error and does not refresh when it fails", async () => {
      admin.banUser.mockResolvedValue({
        error: { message: "Cannot ban admin" },
      })
      renderActions()
      await openBanReasons()
      await userEvent.click(menuItem("Spamming"))
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Cannot ban admin",
          type: "error",
        })
      )
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("uses a fallback message when the request throws", async () => {
      admin.banUser.mockRejectedValue(new Error("offline"))
      renderActions()
      await openBanReasons()
      await userEvent.click(menuItem("Spamming"))
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Couldn't ban user",
          type: "error",
        })
      )
    })
  })

  describe("changing the role", () => {
    it("asks for confirmation before promoting a user", async () => {
      renderActions()
      await choose("Set as Admin")
      const dialog = await screen.findByRole("alertdialog")
      expect(within(dialog).getByText("Are You Sure?")).toBeVisible()
      expect(dialog).toHaveTextContent(
        "Are you sure you want to change this user's role to Admin?"
      )
      expect(admin.setRole).not.toHaveBeenCalled()
    })

    it("asks for confirmation before demoting an admin", async () => {
      renderActions({ role: "admin" })
      await choose("Set as User")
      const dialog = await screen.findByRole("alertdialog")
      expect(dialog).toHaveTextContent(
        "Are you sure you want to change this user's role to User?"
      )
    })

    it("promotes the user once confirmed", async () => {
      renderActions()
      await choose("Set as Admin")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Change Role" })
      )
      await waitFor(() =>
        expect(admin.setRole).toHaveBeenCalledWith({
          userId: "user-2",
          role: "admin",
        })
      )
      expect(admin.setRole).toHaveBeenCalledTimes(1)
    })

    it("demotes an admin once confirmed", async () => {
      renderActions({ role: "admin" })
      await choose("Set as User")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Change Role" })
      )
      await waitFor(() =>
        expect(admin.setRole).toHaveBeenCalledWith({
          userId: "user-2",
          role: "user",
        })
      )
    })

    it("closes the dialog, confirms and refreshes on success", async () => {
      renderActions()
      await choose("Set as Admin")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Change Role" })
      )
      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledWith({
        title: "Role updated",
        type: "success",
      })
      await waitFor(() =>
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      )
    })

    it("changes nothing when cancelled", async () => {
      renderActions()
      await choose("Set as Admin")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Cancel" })
      )
      await waitFor(() =>
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      )
      expect(admin.setRole).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("shows the error, closes and does not refresh when it fails", async () => {
      admin.setRole.mockResolvedValue({ error: { message: "Forbidden" } })
      renderActions()
      await choose("Set as Admin")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Change Role" })
      )
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({ title: "Forbidden", type: "error" })
      )
      await waitFor(() =>
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      )
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("uses a fallback message when the request throws", async () => {
      admin.setRole.mockRejectedValue(new Error("offline"))
      renderActions()
      await choose("Set as Admin")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Change Role" })
      )
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Couldn't change role",
          type: "error",
        })
      )
    })
  })

  describe("deleting a user", () => {
    it("asks for confirmation first", async () => {
      renderActions()
      await choose("Delete")
      const dialog = await screen.findByRole("alertdialog")
      expect(within(dialog).getByText("Are You Sure?")).toBeVisible()
      expect(dialog).toHaveTextContent(
        "Are you sure you want to delete this user? This action cannot be undone."
      )
      expect(admin.removeUser).not.toHaveBeenCalled()
    })

    it("removes the user once confirmed", async () => {
      renderActions()
      await choose("Delete")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Delete User" })
      )
      await waitFor(() =>
        expect(admin.removeUser).toHaveBeenCalledWith({ userId: "user-2" })
      )
      expect(admin.removeUser).toHaveBeenCalledTimes(1)
    })

    it("closes the dialog, confirms and refreshes on success", async () => {
      renderActions()
      await choose("Delete")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Delete User" })
      )
      await waitFor(() => expect(router.refresh).toHaveBeenCalledTimes(1))
      expect(add).toHaveBeenCalledWith({
        title: "User removed",
        type: "success",
      })
      await waitFor(() =>
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      )
    })

    it("removes nothing when cancelled", async () => {
      renderActions()
      await choose("Delete")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Cancel" })
      )
      await waitFor(() =>
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      )
      expect(admin.removeUser).not.toHaveBeenCalled()
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("shows the error, closes and does not refresh when it fails", async () => {
      admin.removeUser.mockResolvedValue({ error: { message: "Forbidden" } })
      renderActions()
      await choose("Delete")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Delete User" })
      )
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({ title: "Forbidden", type: "error" })
      )
      await waitFor(() =>
        expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument()
      )
      expect(router.refresh).not.toHaveBeenCalled()
    })

    it("uses a fallback message when the request throws", async () => {
      admin.removeUser.mockRejectedValue(new Error("offline"))
      renderActions()
      await choose("Delete")
      const dialog = await screen.findByRole("alertdialog")
      await userEvent.click(
        within(dialog).getByRole("button", { name: "Delete User" })
      )
      await waitFor(() =>
        expect(add).toHaveBeenCalledWith({
          title: "Couldn't remove user",
          type: "error",
        })
      )
    })
  })
})
