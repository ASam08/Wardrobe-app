import { seasonEnum } from "@/db/schema"
import { COLOUR_NAMES, NEW_CATEGORY } from "@/lib/constants"
import {
  IMAGE_TYPE_LIST,
  MAX_FULL_BYTES,
  MAX_THUMB_BYTES,
} from "@/lib/image-config"
import {
  changePasswordSchema,
  editUserSchema,
  emailFormSchema,
  filterFormSchema,
  imageConfirmSchema,
  imageRequestSchema,
  itemFormSchema,
  passwordSchema,
  personalFormSchema,
  verifyPasswordSchema,
} from "@/lib/schema"

type Result = {
  success: boolean
  error?: { issues: { path: PropertyKey[]; message: string }[] }
}

const issues = (result: Result) =>
  (result.error?.issues ?? []).map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }))

const messages = (result: Result) => issues(result).map((i) => i.message)

const UUID = "3f2b8c1e-9d4a-4e6b-8a7c-1d2e3f4a5b6c"
const OTHER_UUID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d"

describe("passwordSchema", () => {
  const parse = (value: unknown) => passwordSchema.safeParse(value)

  it("accepts a password that meets every rule", () => {
    expect(parse("abcdef1!").success).toBe(true)
  })

  it("requires at least 8 characters", () => {
    expect(messages(parse("abcd1!x"))).toEqual([
      "Be at least 8 characters long.",
    ])
    expect(parse("abcd1!xy").success).toBe(true)
  })

  it("requires a letter", () => {
    expect(messages(parse("12345678!"))).toEqual([
      "Contain at least one letter.",
    ])
  })

  it("requires a number", () => {
    expect(messages(parse("abcdefgh!"))).toEqual([
      "Contain at least one number.",
    ])
  })

  it("requires a special character", () => {
    expect(messages(parse("abcdefg1"))).toEqual([
      "Contain at least one special character.",
    ])
  })

  it("reports every failed rule at once", () => {
    expect(messages(parse("abc")).sort()).toEqual(
      [
        "Be at least 8 characters long.",
        "Contain at least one number.",
        "Contain at least one special character.",
      ].sort()
    )
  })

  it("counts upper-case letters", () => {
    expect(parse("ABCDEFG1!").success).toBe(true)
  })

  it.each(["abcdefg 1", "abcdefg1_", "abcdefg1-", "abcdefg1é"])(
    "counts %j's non-alphanumeric character as special",
    (value) => {
      expect(parse(value).success).toBe(true)
    }
  )

  it("accepts a very long password", () => {
    expect(parse(`${"a1!".repeat(100)}`).success).toBe(true)
  })

  it.each([undefined, null, 12345678, ["abcdef1!"]])(
    "rejects the non-string %j",
    (value) => {
      expect(parse(value).success).toBe(false)
    }
  )

  it("rejects an empty string", () => {
    expect(parse("").success).toBe(false)
  })
})

describe("itemFormSchema", () => {
  const valid = {
    name: "Blue shirt",
    categoryId: "category-1",
    season: "summer",
    colours: ["Blue"],
  }
  const parse = (over: Record<string, unknown> = {}) =>
    itemFormSchema.safeParse({ ...valid, ...over })

  it("accepts a complete item", () => {
    const result = parse()
    expect(result.success).toBe(true)
    expect(result.data).toEqual(valid)
  })

  describe("name", () => {
    it("is required", () => {
      expect(issues(parse({ name: "" }))).toEqual([
        { path: "name", message: "Name is required" },
      ])
    })

    it("cannot be only whitespace", () => {
      expect(issues(parse({ name: "   " }))).toEqual([
        { path: "name", message: "Name is required" },
      ])
    })

    it("is trimmed", () => {
      expect(parse({ name: "  Blue shirt  " }).data?.name).toBe("Blue shirt")
    })

    it("must be a string", () => {
      expect(parse({ name: undefined }).success).toBe(false)
      expect(parse({ name: 5 }).success).toBe(false)
    })
  })

  describe("category", () => {
    it("is required", () => {
      expect(issues(parse({ categoryId: "" }))).toEqual([
        { path: "categoryId", message: "Category is required" },
      ])
    })

    it("accepts an existing category without a new name", () => {
      expect(parse({ newCategoryName: undefined }).success).toBe(true)
      expect(parse({ newCategoryName: "" }).success).toBe(true)
    })

    it("requires a name when creating a new category", () => {
      const result = parse({ categoryId: NEW_CATEGORY })
      expect(issues(result)).toEqual([
        { path: "categoryId", message: "Enter a name for the new category" },
      ])
    })

    it.each(["", "   ", "\t\n"])(
      "rejects the blank new category name %j",
      (newCategoryName) => {
        const result = parse({ categoryId: NEW_CATEGORY, newCategoryName })
        expect(issues(result)).toEqual([
          { path: "categoryId", message: "Enter a name for the new category" },
        ])
      }
    )

    it("accepts a new category with a name and trims it", () => {
      const result = parse({
        categoryId: NEW_CATEGORY,
        newCategoryName: "  Tops ",
      })
      expect(result.success).toBe(true)
      expect(result.data?.newCategoryName).toBe("Tops")
    })

    it("only demands a new name for the NEW_CATEGORY sentinel", () => {
      expect(parse({ categoryId: "new_category" }).success).toBe(true)
    })
  })

  describe("season", () => {
    it.each(seasonEnum.enumValues)("accepts %s", (season) => {
      expect(parse({ season }).success).toBe(true)
    })

    it.each(["monsoon", "Summer", "", null])("rejects %j", (season) => {
      expect(issues(parse({ season }))).toEqual([
        { path: "season", message: "Invalid season" },
      ])
    })

    it("is required", () => {
      expect(parse({ season: undefined }).success).toBe(false)
    })
  })

  describe("colours", () => {
    it("needs at least one", () => {
      expect(issues(parse({ colours: [] }))).toEqual([
        { path: "colours", message: "Pick at least one colour" },
      ])
    })

    it.each(COLOUR_NAMES)("accepts %s", (colour) => {
      expect(parse({ colours: [colour] }).success).toBe(true)
    })

    it("accepts every colour at once", () => {
      expect(parse({ colours: [...COLOUR_NAMES] }).data?.colours).toEqual([
        ...COLOUR_NAMES,
      ])
    })

    it.each(["Chartreuse", "red", "#FF0000", ""])("rejects %j", (colour) => {
      const result = parse({ colours: ["Red", colour] })
      expect(result.success).toBe(false)
      expect(issues(result)[0].path).toBe("colours.1")
    })

    it("removes duplicates, keeping the first occurrence's order", () => {
      expect(
        parse({ colours: ["Blue", "Red", "Blue", "Red", "Green"] }).data
          ?.colours
      ).toEqual(["Blue", "Red", "Green"])
    })

    it("must be an array", () => {
      expect(parse({ colours: "Blue" }).success).toBe(false)
      expect(parse({ colours: undefined }).success).toBe(false)
    })
  })

  it("reports problems in several fields together", () => {
    const result = parse({ name: "", categoryId: "", colours: [] })
    expect(
      issues(result)
        .map((i) => i.path)
        .sort()
    ).toEqual(["categoryId", "colours", "name"])
  })
})

describe("imageRequestSchema", () => {
  const valid = {
    itemId: UUID,
    contentType: "image/jpeg",
    fullSize: 2000,
    thumbSize: 500,
  }
  const parse = (over: Record<string, unknown> = {}) =>
    imageRequestSchema.safeParse({ ...valid, ...over })

  it("accepts a valid request", () => {
    expect(parse().data).toEqual(valid)
  })

  describe("itemId", () => {
    it.each([
      "",
      "nope",
      "123",
      `${UUID}x`,
      "3f2b8c1e9d4a4e6b8a7c1d2e3f4a5b6c",
    ])("rejects %j", (itemId) => {
      expect(parse({ itemId }).success).toBe(false)
    })

    it("is required", () => {
      expect(parse({ itemId: undefined }).success).toBe(false)
    })
  })

  describe("contentType", () => {
    it.each(IMAGE_TYPE_LIST)("accepts %s", (contentType) => {
      expect(parse({ contentType }).success).toBe(true)
    })

    it.each([
      "image/gif",
      "image/svg+xml",
      "image/heic",
      "application/pdf",
      "text/html",
      "IMAGE/JPEG",
      "",
    ])("rejects %j", (contentType) => {
      expect(parse({ contentType }).success).toBe(false)
    })
  })

  describe.each([
    ["fullSize", MAX_FULL_BYTES],
    ["thumbSize", MAX_THUMB_BYTES],
  ])("%s", (field, max) => {
    it("accepts one byte", () => {
      expect(parse({ [field]: 1 }).success).toBe(true)
    })

    it("accepts exactly the limit", () => {
      expect(parse({ [field]: max }).success).toBe(true)
    })

    it("rejects one byte over the limit", () => {
      expect(issues(parse({ [field]: max + 1 }))).toEqual([
        { path: field, message: expect.any(String) },
      ])
    })

    it.each([0, -1, 1.5, Number.NaN, Infinity])("rejects %p", (value) => {
      expect(parse({ [field]: value }).success).toBe(false)
    })

    it.each(["1000", null, undefined])("rejects the non-number %p", (value) => {
      expect(parse({ [field]: value }).success).toBe(false)
    })
  })

  it("has a smaller limit for thumbnails than for full images", () => {
    expect(parse({ thumbSize: MAX_THUMB_BYTES + 1 }).success).toBe(false)
    expect(parse({ fullSize: MAX_THUMB_BYTES + 1 }).success).toBe(true)
  })

  describe("replaceImageId", () => {
    it("is optional", () => {
      expect(parse().data).not.toHaveProperty("replaceImageId")
    })

    it("accepts a uuid", () => {
      expect(parse({ replaceImageId: OTHER_UUID }).data?.replaceImageId).toBe(
        OTHER_UUID
      )
    })

    it.each(["", "nope", 5])("rejects %j", (replaceImageId) => {
      expect(parse({ replaceImageId }).success).toBe(false)
    })
  })

  it("drops fields it does not know", () => {
    expect(parse({ userId: "someone-else", imageId: UUID }).data).toEqual(valid)
  })
})

describe("imageConfirmSchema", () => {
  const valid = {
    itemId: UUID,
    imageId: OTHER_UUID,
    contentType: "image/png",
    fullSize: 2000,
    thumbSize: 500,
  }
  const parse = (over: Record<string, unknown> = {}) =>
    imageConfirmSchema.safeParse({ ...valid, ...over })

  it("accepts a valid confirmation", () => {
    expect(parse().data).toEqual(valid)
  })

  it("requires the image id", () => {
    expect(parse({ imageId: undefined }).success).toBe(false)
  })

  it.each(["", "nope", 5])("rejects the image id %j", (imageId) => {
    expect(parse({ imageId }).success).toBe(false)
  })

  it("keeps every rule of the upload request", () => {
    expect(parse({ itemId: "nope" }).success).toBe(false)
    expect(parse({ contentType: "image/gif" }).success).toBe(false)
    expect(parse({ fullSize: MAX_FULL_BYTES + 1 }).success).toBe(false)
    expect(parse({ thumbSize: MAX_THUMB_BYTES + 1 }).success).toBe(false)
    expect(parse({ replaceImageId: "nope" }).success).toBe(false)
  })

  it("accepts the image being replaced", () => {
    expect(parse({ replaceImageId: UUID }).data?.replaceImageId).toBe(UUID)
  })
})

describe("filterFormSchema", () => {
  const parse = (value: unknown) => filterFormSchema.safeParse(value)

  it("accepts no filters at all", () => {
    expect(parse({}).data).toEqual({})
  })

  it("accepts every filter together", () => {
    const filters = {
      colours: ["Red", "Blue"],
      seasons: ["summer", "winter"],
      categoryIds: ["a", "b"],
    }
    expect(parse(filters).data).toEqual(filters)
  })

  it("accepts empty lists", () => {
    expect(parse({ colours: [], seasons: [], categoryIds: [] }).success).toBe(
      true
    )
  })

  it("rejects unknown colours", () => {
    expect(parse({ colours: ["Chartreuse"] }).success).toBe(false)
  })

  it("rejects unknown seasons", () => {
    expect(parse({ seasons: ["monsoon"] }).success).toBe(false)
  })

  it("rejects lists of the wrong type", () => {
    expect(parse({ colours: "Red" }).success).toBe(false)
    expect(parse({ categoryIds: [1, 2] }).success).toBe(false)
  })

  it("drops fields it does not know", () => {
    expect(parse({ colours: ["Red"], page: 2 }).data).toEqual({
      colours: ["Red"],
    })
  })
})

describe("personalFormSchema", () => {
  const parse = (name: unknown) => personalFormSchema.safeParse({ name })

  it("accepts a name", () => {
    expect(parse("User").data).toEqual({ name: "User" })
  })

  it("trims the name", () => {
    expect(parse("  User  ").data).toEqual({ name: "User" })
  })

  it.each(["", "   ", "\t"])("rejects the blank name %j", (name) => {
    expect(issues(parse(name))).toEqual([
      { path: "name", message: "Name cannot be empty" },
    ])
  })

  it("rejects a missing name", () => {
    expect(parse(undefined).success).toBe(false)
  })
})

describe("emailFormSchema", () => {
  const parse = (email: unknown) => emailFormSchema.safeParse({ email })

  it.each(["user@example.com", "user+tag@mail.example.co.nz", "a@b.co"])(
    "accepts %j",
    (email) => {
      expect(parse(email).data).toEqual({ email })
    }
  )

  it.each([
    "",
    "nope",
    "user@",
    "@example.com",
    "user example@x.com",
    "user@@x.com",
  ])("rejects %j", (email) => {
    expect(issues(parse(email))).toEqual([
      { path: "email", message: "Invalid email address" },
    ])
  })

  it("rejects a missing email", () => {
    expect(parse(undefined).success).toBe(false)
  })
})

describe("verifyPasswordSchema", () => {
  const parse = (password: unknown) =>
    verifyPasswordSchema.safeParse({ password })

  it("accepts any non-empty password", () => {
    expect(parse("x").data).toEqual({ password: "x" })
  })

  it("does not apply the new-password strength rules", () => {
    expect(parse("weak").success).toBe(true)
  })

  it("keeps whitespace as typed", () => {
    expect(parse("  pass  ").data).toEqual({ password: "  pass  " })
  })

  it("rejects an empty password", () => {
    expect(issues(parse(""))).toEqual([
      { path: "password", message: "Enter your password" },
    ])
  })

  it("rejects a missing password", () => {
    expect(parse(undefined).success).toBe(false)
  })
})

describe("changePasswordSchema", () => {
  const valid = {
    currentPassword: "old-password",
    newPassword: "abcdef1!",
    confirmPassword: "abcdef1!",
    revokeSessions: false,
  }
  const parse = (over: Record<string, unknown> = {}) =>
    changePasswordSchema.safeParse({ ...valid, ...over })

  it("accepts a valid change", () => {
    expect(parse().data).toEqual(valid)
  })

  it("requires the current password", () => {
    expect(issues(parse({ currentPassword: "" }))).toEqual([
      { path: "currentPassword", message: "Enter your current password" },
    ])
  })

  it("does not apply strength rules to the current password", () => {
    expect(parse({ currentPassword: "x" }).success).toBe(true)
  })

  it("applies the password rules to the new password", () => {
    const result = parse({ newPassword: "abc", confirmPassword: "abc" })
    expect(issues(result).every((i) => i.path === "newPassword")).toBe(true)
    expect(messages(result).sort()).toEqual(
      [
        "Be at least 8 characters long.",
        "Contain at least one number.",
        "Contain at least one special character.",
      ].sort()
    )
  })

  it("requires the confirmation to match", () => {
    expect(issues(parse({ confirmPassword: "abcdef1?" }))).toEqual([
      { path: "confirmPassword", message: "Passwords do not match" },
    ])
  })

  it.each(["ABCDEF1!", "abcdef1! ", ""])(
    "compares the confirmation exactly (%j)",
    (confirmPassword) => {
      expect(parse({ confirmPassword }).success).toBe(false)
    }
  )

  it("reports a weak new password and a mismatch together", () => {
    const result = parse({ newPassword: "abc", confirmPassword: "xyz" })
    expect(issues(result).map((i) => i.path)).toContain("newPassword")
    expect(issues(result)).toContainEqual({
      path: "confirmPassword",
      message: "Passwords do not match",
    })
  })

  it.each([true, false])("accepts revokeSessions = %p", (revokeSessions) => {
    expect(parse({ revokeSessions }).data?.revokeSessions).toBe(revokeSessions)
  })

  it.each([undefined, "true", 1, null])(
    "rejects revokeSessions = %p",
    (revokeSessions) => {
      expect(parse({ revokeSessions }).success).toBe(false)
    }
  )
})

describe("editUserSchema", () => {
  const valid = { name: "User", email: "user@example.com" }
  const parse = (over: Record<string, unknown> = {}) =>
    editUserSchema.safeParse({ ...valid, ...over })

  it("accepts a name and email", () => {
    expect(parse().data).toEqual(valid)
  })

  it("trims the name", () => {
    expect(parse({ name: "  User  " }).data?.name).toBe("User")
  })

  it.each(["", "   ", "\t\n"])("rejects the blank name %j", (name) => {
    expect(issues(parse({ name }))).toEqual([
      { path: "name", message: "Name is required" },
    ])
  })

  it("trims the email before checking it", () => {
    expect(parse({ email: "  user@example.com  " }).data?.email).toBe(
      "user@example.com"
    )
  })

  it.each(["", "   ", "nope", "user@", "@example.com"])(
    "rejects the email %j",
    (email) => {
      expect(issues(parse({ email }))).toEqual([
        { path: "email", message: "Invalid email address" },
      ])
    }
  )

  it("requires both fields", () => {
    expect(parse({ name: undefined }).success).toBe(false)
    expect(parse({ email: undefined }).success).toBe(false)
  })
})
