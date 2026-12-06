import {
  closestCorners,
  pointerWithin,
  type CollisionDetection,
  type UniqueIdentifier,
} from "@dnd-kit/core"

/**
 * Board drop targeting: the lane under the pointer wins. In that lane the
 * nearest card is the target (for its position), or the lane itself when it
 * has no cards. Plain closestCorners alone lets a neighbour's card beat an
 * empty lane, because a lane stretches to the board's height and its far
 * corners lose to any card level with the dragged one. Without a pointer
 * (keyboard drags) it falls back to closestCorners.
 *
 * `laneItems` returns a lane's current card ids, or null for ids that are not
 * lanes.
 */
export function laneFirstCollision(
  args: Parameters<CollisionDetection>[0],
  laneItems: (id: UniqueIdentifier) => readonly UniqueIdentifier[] | null
): ReturnType<CollisionDetection> {
  const lane = pointerWithin(args).find((hit) => laneItems(hit.id) !== null)
  if (!lane) return closestCorners(args)
  const items = new Set(laneItems(lane.id))
  if (items.size === 0) return [lane]
  const cards = closestCorners({
    ...args,
    droppableContainers: args.droppableContainers.filter((container) =>
      items.has(container.id)
    ),
  })
  return cards.length > 0 ? cards : [lane]
}
