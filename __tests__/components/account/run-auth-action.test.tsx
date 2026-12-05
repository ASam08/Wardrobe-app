import { toast } from "@/components/ui/toast"
import { runAuthAction } from "@/components/account/run-auth-action"

let add: jest.SpyInstance

beforeEach(() => {
  add = jest.spyOn(toast, "add").mockReturnValue("toast-id")
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe("runAuthAction", () => {
  describe("when the action succeeds", () => {
    it("returns true", async () => {
      await expect(runAuthAction(async () => ({}), "Saved.")).resolves.toBe(
        true
      )
    })

    it("shows the success message once", async () => {
      await runAuthAction(async () => ({}), "Saved.")
      expect(add).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledWith({ title: "Saved.", type: "success" })
    })

    it("treats a null error as success", async () => {
      await expect(
        runAuthAction(async () => ({ error: null }), "Saved.")
      ).resolves.toBe(true)
      expect(add).toHaveBeenCalledWith({ title: "Saved.", type: "success" })
    })

    it("treats an undefined error as success", async () => {
      await expect(
        runAuthAction(async () => ({ error: undefined }), "Saved.")
      ).resolves.toBe(true)
    })

    it("runs the action exactly once", async () => {
      const action = jest.fn(async () => ({}))
      await runAuthAction(action, "Saved.")
      expect(action).toHaveBeenCalledTimes(1)
    })

    it("waits for the action before showing anything", async () => {
      let finish: (value: object) => void = () => {}
      const pending = new Promise<object>((resolve) => (finish = resolve))
      const result = runAuthAction(() => pending, "Saved.")
      await Promise.resolve()
      expect(add).not.toHaveBeenCalled()
      finish({})
      await expect(result).resolves.toBe(true)
      expect(add).toHaveBeenCalledTimes(1)
    })
  })

  describe("when the action returns an error", () => {
    it("returns false", async () => {
      await expect(
        runAuthAction(async () => ({ error: { message: "Nope" } }), "Saved.")
      ).resolves.toBe(false)
    })

    it("shows the error's own message", async () => {
      await runAuthAction(
        async () => ({ error: { message: "Invalid password" } }),
        "Saved.",
        "Failed."
      )
      expect(add).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledWith({
        title: "Invalid password",
        type: "error",
      })
    })

    it("does not show the success message", async () => {
      await runAuthAction(
        async () => ({ error: { message: "Nope" } }),
        "Saved."
      )
      expect(add).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: "success" })
      )
    })

    it("falls back when the message is empty", async () => {
      await runAuthAction(
        async () => ({ error: { message: "" } }),
        "Saved.",
        "Failed to save."
      )
      expect(add).toHaveBeenCalledWith({
        title: "Failed to save.",
        type: "error",
      })
    })

    it("falls back when there is no message", async () => {
      await runAuthAction(
        async () => ({ error: {} }),
        "Saved.",
        "Failed to save."
      )
      expect(add).toHaveBeenCalledWith({
        title: "Failed to save.",
        type: "error",
      })
    })

    it("uses a default message when no fallback is given", async () => {
      await runAuthAction(async () => ({ error: {} }), "Saved.")
      expect(add).toHaveBeenCalledWith({
        title: "Something went wrong.",
        type: "error",
      })
    })
  })

  describe("when the action throws", () => {
    it("returns false instead of throwing", async () => {
      await expect(
        runAuthAction(async () => {
          throw new Error("network down")
        }, "Saved.")
      ).resolves.toBe(false)
    })

    it("shows the fallback message, not the thrown error's text", async () => {
      await runAuthAction(
        async () => {
          throw new Error("network down")
        },
        "Saved.",
        "Failed to save."
      )
      expect(add).toHaveBeenCalledTimes(1)
      expect(add).toHaveBeenCalledWith({
        title: "Failed to save.",
        type: "error",
      })
    })

    it("uses a default message when no fallback is given", async () => {
      await runAuthAction(async () => {
        throw new Error("network down")
      }, "Saved.")
      expect(add).toHaveBeenCalledWith({
        title: "Something went wrong.",
        type: "error",
      })
    })

    it("handles a thrown value that is not an Error", async () => {
      await expect(
        runAuthAction(() => Promise.reject("boom"), "Saved.", "Failed.")
      ).resolves.toBe(false)
      expect(add).toHaveBeenCalledWith({ title: "Failed.", type: "error" })
    })

    it("handles an action that throws before returning a promise", async () => {
      await expect(
        runAuthAction(() => {
          throw new Error("sync failure")
        }, "Saved.")
      ).resolves.toBe(false)
      expect(add).toHaveBeenCalledTimes(1)
    })

    it("does not show the success message", async () => {
      await runAuthAction(async () => {
        throw new Error("network down")
      }, "Saved.")
      expect(add).not.toHaveBeenCalledWith(
        expect.objectContaining({ type: "success" })
      )
    })
  })
})
