import { describe, expect, it } from "vitest"

import { menuFilterState } from "@/components/tickets/tickets-view"

const none = {
  statuses: [],
  priorities: [],
  kinds: [],
  models: [],
  blockers: null,
  milestone: null,
  query: "",
}

describe("menuFilterState", () => {
  it("counts each set menu facet once and search only towards active", () => {
    expect(menuFilterState(none, "list")).toEqual({ menuFilterCount: 0, filtersActive: false })
    expect(
      menuFilterState(
        { ...none, statuses: ["todo", "done"], kinds: ["bug"], blockers: "ready" },
        "list"
      )
    ).toEqual({ menuFilterCount: 3, filtersActive: true })
    expect(menuFilterState({ ...none, query: "login" }, "table")).toEqual({
      menuFilterCount: 0,
      filtersActive: true,
    })
  })

  it("counts the milestone as a filter on Milestones, List and Table", () => {
    for (const view of ["milestones", "list", "table"] as const) {
      expect(menuFilterState({ ...none, milestone: "M1" }, view)).toEqual({
        menuFilterCount: 1,
        filtersActive: true,
      })
    }
  })

  it("leaves the milestone out on the Board, where the switcher holds it", () => {
    expect(menuFilterState({ ...none, milestone: "M1" }, "board")).toEqual({
      menuFilterCount: 0,
      filtersActive: false,
    })
    expect(
      menuFilterState({ ...none, milestone: "none", priorities: ["high"] }, "board")
    ).toEqual({ menuFilterCount: 1, filtersActive: true })
  })
})
