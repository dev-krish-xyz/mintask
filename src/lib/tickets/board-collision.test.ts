import type {
  ClientRect,
  CollisionDetection,
  DroppableContainer,
  UniqueIdentifier,
} from "@dnd-kit/core"
import { describe, expect, it } from "vitest"

import { laneFirstCollision } from "./board-collision"

type Args = Parameters<CollisionDetection>[0]

function rect(left: number, top: number, width: number, height: number): ClientRect {
  return { left, top, width, height, right: left + width, bottom: top + height }
}

// Two board lanes side by side, each stretched to the board's full height:
// "todo" holds two cards near its top, "review" is empty.
const rects = new Map<UniqueIdentifier, ClientRect>([
  ["lane:todo", rect(0, 0, 250, 800)],
  ["t1", rect(8, 48, 234, 80)],
  ["t2", rect(8, 138, 234, 80)],
  ["lane:review", rect(266, 0, 250, 800)],
])
const lanes: Record<string, string[]> = { "lane:todo": ["t1", "t2"], "lane:review": [] }

const detect = (input: Args) =>
  laneFirstCollision(input, (id) => lanes[String(id)] ?? null)

function args(
  pointer: { x: number; y: number } | null,
  collisionRect: ClientRect
): Args {
  return {
    active: { id: "t2" } as Args["active"],
    collisionRect,
    droppableRects: rects,
    droppableContainers: [...rects.keys()].map(
      (id) => ({ id }) as DroppableContainer
    ),
    pointerCoordinates: pointer,
  }
}

const ids = (hits: ReturnType<CollisionDetection>) => hits.map((hit) => hit.id)

describe("laneFirstCollision", () => {
  it("targets an empty lane whenever the pointer is over it", () => {
    // The dragged card sits near the top of the empty lane, level with the
    // neighbour's cards, whose corners are closer than the tall lane's.
    const hits = detect(args({ x: 390, y: 100 }, rect(273, 60, 234, 80)))
    expect(ids(hits)[0]).toBe("lane:review")
  })

  it("targets the nearest card when the pointer is over a lane with cards", () => {
    // Pointer in the gap between the two cards, nearer the second.
    const hits = detect(args({ x: 120, y: 134 }, rect(8, 120, 234, 80)))
    expect(ids(hits)[0]).toBe("t2")
  })

  it("ignores cards in other lanes when the pointer is over a lane with cards", () => {
    // Pointer low in the todo lane; only todo's cards may be chosen.
    const hits = detect(args({ x: 120, y: 700 }, rect(8, 660, 234, 80)))
    expect(ids(hits).every((id) => id === "t1" || id === "t2")).toBe(true)
    expect(ids(hits)[0]).toBe("t2")
  })

  it("falls back to the closest corners without a pointer (keyboard drags)", () => {
    // The keyboard moves the card rect itself: dropped right onto t1.
    const hits = detect(args(null, rect(8, 48, 234, 80)))
    expect(ids(hits)[0]).toBe("t1")
  })
})
