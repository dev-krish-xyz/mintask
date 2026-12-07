import { describe, expect, it } from "vitest"

import {
  legacyTicketsRedirect,
  normalizeProjectKey,
  projectPath,
  milestoneBoardPath,
} from "@/lib/tickets/project-routes"

describe("milestoneBoardPath", () => {
  it("opens the project's board on one milestone", () => {
    expect(milestoneBoardPath("agi", "M7")).toBe(
      "/projects/AGI?view=board&milestone=M7"
    )
  })

  it("encodes a milestone name with spaces or symbols", () => {
    expect(milestoneBoardPath("AGI", "v1 & beta")).toBe(
      "/projects/AGI?view=board&milestone=v1%20%26%20beta"
    )
  })
})

describe("legacyTicketsRedirect", () => {
  it("moves the project param into the path and keeps every other param", () => {
    expect(
      legacyTicketsRedirect("/tickets", "?project=AGI&view=list&status=todo")
    ).toBe("/projects/AGI?view=list&status=todo")
  })

  it("keeps the other params exactly as written", () => {
    expect(
      legacyTicketsRedirect(
        "/tickets",
        "?status=todo,in_progress&project=MT&q=fix%20login&ticket=MT-4"
      )
    ).toBe("/projects/MT?status=todo,in_progress&q=fix%20login&ticket=MT-4")
  })

  it("uppercases a lowercase key", () => {
    expect(legacyTicketsRedirect("/tickets", "?project=agi")).toBe(
      "/projects/AGI"
    )
  })

  it("sends /tickets without a project to the Projects page", () => {
    expect(legacyTicketsRedirect("/tickets", "")).toBe("/projects")
    expect(legacyTicketsRedirect("/tickets", "?view=list")).toBe("/projects")
    expect(legacyTicketsRedirect("/tickets/", "?project=%20")).toBe("/projects")
  })

  it("uses the first project when the param repeats", () => {
    expect(legacyTicketsRedirect("/tickets", "?project=CB&project=MT")).toBe(
      "/projects/CB"
    )
  })

  it("leaves every other path alone", () => {
    expect(legacyTicketsRedirect("/projects", "?project=AGI")).toBeNull()
    expect(legacyTicketsRedirect("/tickets/AGI-5", "")).toBeNull()
    expect(legacyTicketsRedirect("/", "?project=AGI")).toBeNull()
  })
})

describe("project keys", () => {
  it("match case-insensitively and show uppercase", () => {
    expect(normalizeProjectKey(" agi ")).toBe("AGI")
  })

  it("build the project page path", () => {
    expect(projectPath("cb")).toBe("/projects/CB")
  })
})
