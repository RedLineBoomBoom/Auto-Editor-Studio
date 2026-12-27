export interface LanePackInput<T> {
  item: T;
  id: string;
  left: number;
  width: number;
  preferredLane?: number;
}

export interface PackedLaneItem<T> {
  item: T;
  id: string;
  left: number;
  width: number;
  lane: number;
}

export interface PackedTrackResult<T> {
  items: Array<PackedLaneItem<T>>;
  /** Minimum number of lanes required so zero items overlap visually (always >= 1). */
  usedLanes: number;
  /** Visible lanes = max(usedLanes, manualLanes). */
  totalLanes: number;
}

/**
 * Greedy visual interval packer for NLE timelines.
 * - Guarantees ZERO visual overlap (accounts for both time overlap AND min-width box bleed).
 * - Stays compact at 1 lane whenever items do not overlap.
 * - Automatically expands downward to 2, 3, 4... lanes only when items collide.
 * - Respects user-pinned `preferredLane` (e.g., from vertical drag) when free, and expands
 *   to `manualLanes` when the user manually adds extra track rows.
 */
export function packTimelineLanes<T>(
  entries: Array<LanePackInput<T>>,
  opts?: {
    gap?: number;
    manualLanes?: number;
  }
): PackedTrackResult<T> {
  const gap = opts?.gap ?? 4;
  const manualLanes = Math.max(1, Math.floor(opts?.manualLanes ?? 1));

  // Sort deterministically by left position, then wider clips first
  const sorted = entries
    .slice()
    .sort((a, b) => (a.left !== b.left ? a.left - b.left : b.width - a.width));

  const laneIntervals: Array<Array<{ start: number; end: number }>> = [];
  const items: Array<PackedLaneItem<T>> = [];

  const fitsInLane = (laneIdx: number, start: number, end: number): boolean => {
    const intervals = laneIntervals[laneIdx];
    if (!intervals) return true;
    for (const iv of intervals) {
      if (start < iv.end + gap && end + gap > iv.start) {
        return false;
      }
    }
    return true;
  };

  const placeInLane = (laneIdx: number, start: number, end: number) => {
    while (laneIntervals.length <= laneIdx) {
      laneIntervals.push([]);
    }
    laneIntervals[laneIdx].push({ start, end });
  };

  for (const entry of sorted) {
    const start = entry.left;
    const end = entry.left + entry.width;
    let chosenLane = -1;

    if (
      typeof entry.preferredLane === "number" &&
      entry.preferredLane >= 0 &&
      entry.preferredLane < 24 &&
      fitsInLane(entry.preferredLane, start, end)
    ) {
      chosenLane = entry.preferredLane;
    } else {
      for (let i = 0; i < laneIntervals.length; i++) {
        if (fitsInLane(i, start, end)) {
          chosenLane = i;
          break;
        }
      }
      if (chosenLane === -1) {
        chosenLane = laneIntervals.length;
      }
    }

    placeInLane(chosenLane, start, end);
    items.push({
      item: entry.item,
      id: entry.id,
      left: entry.left,
      width: entry.width,
      lane: chosenLane,
    });
  }

  const usedLanes = Math.max(1, laneIntervals.length);
  const totalLanes = Math.max(usedLanes, manualLanes);

  return { items, usedLanes, totalLanes };
}
