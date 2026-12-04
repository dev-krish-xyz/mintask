import { describe, expect, it } from "vitest"

import {
  applyPromptKeys,
  defaultName,
  initialPromptState,
  parseArgs,
  passwordProblem,
  planSetPassword,
} from "../../scripts/lib/set-password.mjs"

describe("parseArgs", () => {
  it("reads every flag, in both spellings, and lowercases the email", () => {
    expect(
      parseArgs([
        "--email",
        "  Ada@Example.COM ",
        "--name=Ada Lovelace",
        "--user-id",
        "user_123",
        "--confirm-host=db.example.invalid",
      ])
    ).toEqual({
      email: "ada@example.com",
      name: "Ada Lovelace",
      userId: "user_123",
      confirmHost: "db.example.invalid",
    })
  })

  it("leaves optional flags null", () => {
    expect(parseArgs(["--email=ada@example.com"])).toEqual({
      email: "ada@example.com",
      name: null,
      userId: null,
      confirmHost: null,
    })
  })

  it("refuses missing, invalid, repeated and unknown arguments", () => {
    expect(() => parseArgs([])).toThrow("--email is required")
    expect(() => parseArgs(["--email", "not-an-email"])).toThrow("not a valid email")
    expect(() => parseArgs(["--email"])).toThrow("--email needs a value")
    expect(() => parseArgs(["--email", "--name", "Ada"])).toThrow("--email needs a value")
    expect(() => parseArgs(["--email=a@example.com", "--email=b@example.com"])).toThrow("twice")
    expect(() => parseArgs(["--email=a@example.com", "--password=secret"])).toThrow(
      "unknown argument --password"
    )
    expect(() => parseArgs(["--email=a@example.com", "extra"])).toThrow("unknown argument extra")
    expect(() => parseArgs(["--email=a@example.com", "--name="])).toThrow("--name cannot be empty")
    expect(() => parseArgs(["--email=a@example.com", "--user-id=has space"])).toThrow("--user-id")
  })
})

describe("passwordProblem", () => {
  it("accepts a matching password of 8 to 128 characters, spaces included", () => {
    expect(passwordProblem("12345678", "12345678")).toBeNull()
    expect(passwordProblem(" spaced pass ", " spaced pass ")).toBeNull()
    expect(passwordProblem("x".repeat(128), "x".repeat(128))).toBeNull()
  })

  it("rejects short, long and mismatched passwords", () => {
    expect(passwordProblem("1234567", "1234567")).toBe("Use at least 8 characters.")
    expect(passwordProblem("x".repeat(129), "x".repeat(129))).toBe("Use 128 characters or fewer.")
    expect(passwordProblem("12345678", "12345679")).toBe("The two passwords don't match.")
  })
})

describe("defaultName", () => {
  it("uses the part before @", () => {
    expect(defaultName("ada.lovelace@example.com")).toBe("ada.lovelace")
  })
})

describe("planSetPassword", () => {
  const ada = { id: "user_ada", email: "ada@example.com" }
  const none = { byEmail: null, byId: null }

  it("updates the user that has the email", () => {
    const args = { email: "ada@example.com", name: null, userId: null }
    expect(planSetPassword(args, { byEmail: ada, byId: null }, "new")).toEqual({
      action: "update",
      userId: "user_ada",
    })
  })

  it("creates a verified user with a random id and the email's local part as name", () => {
    const args = { email: "ada@example.com", name: null, userId: null }
    expect(planSetPassword(args, none, "random_id")).toEqual({
      action: "create",
      user: { id: "random_id", email: "ada@example.com", name: "ada", emailVerified: true },
    })
  })

  it("creates the user with --user-id and --name when neither is taken", () => {
    const args = { email: "ada@example.com", name: "Ada", userId: "user_ada" }
    expect(planSetPassword(args, none, "random_id")).toEqual({
      action: "create",
      user: { id: "user_ada", email: "ada@example.com", name: "Ada", emailVerified: true },
    })
  })

  it("updates when --user-id and email point at the same user", () => {
    const args = { email: "ada@example.com", name: null, userId: "user_ada" }
    const upperCase = { id: "user_ada", email: "Ada@Example.com" }
    expect(planSetPassword(args, { byEmail: upperCase, byId: upperCase }, "new")).toEqual({
      action: "update",
      userId: "user_ada",
    })
  })

  it("refuses when --user-id belongs to a user with another email", () => {
    const args = { email: "grace@example.com", name: null, userId: "user_ada" }
    expect(planSetPassword(args, { byEmail: null, byId: ada }, "new").action).toBe("refuse")
  })

  it("refuses when the email belongs to a user with another id", () => {
    const args = { email: "ada@example.com", name: null, userId: "user_other" }
    expect(planSetPassword(args, { byEmail: ada, byId: null }, "new").action).toBe("refuse")
  })
})

describe("applyPromptKeys", () => {
  function type(...chunks: string[]) {
    let state = initialPromptState()
    let result: null | "enter" | "cancel" = null
    for (const chunk of chunks) {
      const next = applyPromptKeys(state, chunk)
      state = { value: next.value, escape: next.escape }
      result = next.result
      if (result) break
    }
    return { value: state.value, escape: state.escape, result }
  }

  it("collects characters, keeps spaces and finishes on Enter", () => {
    expect(type("pa ss", "wörd\r")).toEqual({ value: "pa sswörd", escape: null, result: "enter" })
    expect(type("abc\n").result).toBe("enter")
    expect(type("abc").result).toBeNull()
  })

  it("deletes with Backspace and ignores other control characters", () => {
    expect(type("abcd\u007f\bx\u0001\t\r").value).toBe("abx")
  })

  it("cancels on Ctrl-C, and on Ctrl-D only when empty", () => {
    expect(type("abc\u0003").result).toBe("cancel")
    expect(type("\u0004").result).toBe("cancel")
    expect(type("abc\u0004\r")).toEqual({ value: "abc", escape: null, result: "enter" })
  })

  it("drops arrow keys, delete and other escape sequences whole", () => {
    expect(type("a\u001b[Ab\u001b[3~c\u001bOPd\u001b[1;5De\r").value).toBe("abcde")
  })

  it("drops a sequence split across chunks", () => {
    expect(type("a\u001b", "[", "3", "~b\r").value).toBe("ab")
  })

  it("drops Alt+key, and a lone Escape still lets Enter and Backspace work", () => {
    expect(type("a\u001bxb\r").value).toBe("ab")
    expect(type("ab\u001b\u007f\r").value).toBe("a")
    expect(type("ab\u001b\r")).toEqual({ value: "ab", escape: null, result: "enter" })
  })

  it("keeps pasted text inside bracketed paste markers", () => {
    expect(type("\u001b[200~secret pw\u001b[201~\r").value).toBe("secret pw")
  })
})
