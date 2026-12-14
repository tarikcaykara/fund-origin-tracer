import { type ChainId, listingCalls } from "@fot/core/chains";
import type { Direction, TraceEdge } from "@fot/core/schema";
import { assetSymbol, shortAddress } from "./format.ts";
import type { RunExpansion, RunState } from "./run-state.ts";

/** Depth the detail panel's "Expand further" asks for: one hop per click (the API default is 3). */
export const PANEL_EXPAND_DEPTH = 1;

export interface ExpansionProgress {
  /** Edges this expansion has expanded so far. */
  edges: number;
  queued: number;
  apiCalls: number;
  cacheHits: number;
  elapsedMs: number;
  /** Share done for deeper expansions; null (indeterminate) for one hop, a single listing. */
  ratio: number | null;
}

/** The expansion's own counters: the run totals in `progress` minus the totals before it began. */
export function expansionProgress(
  expansion: RunExpansion,
  progress: RunState["progress"],
): ExpansionProgress {
  const { base } = expansion;
  const since = (total: number | undefined, before: number) =>
    Math.max(0, (total ?? before) - before);
  const edges = since(progress?.expandedEdges, base.expandedEdges);
  const queued = progress?.queued ?? 0;
  return {
    edges,
    queued,
    apiCalls: since(progress?.apiCalls, base.apiCalls),
    cacheHits: since(progress?.cacheHits, base.cacheHits),
    elapsedMs: progress?.elapsedMs ?? 0,
    ratio: expansion.maxDepth <= 1 ? null : edges + queued === 0 ? 0 : edges / (edges + queued),
  };
}

/**
 * The address the trace follows from an edge, as the engine's `expandEdge` lists it: the swapper
 * (`near`) for a swap-through edge, otherwise `far`.
 */
export function followedAddress(edge: TraceEdge): string {
  return edge.swap ? edge.near : edge.far;
}

/** The Stopped section's note: which address "Expand further" lists, in which asset, and what it adds. */
export function expandNote(edge: TraceEdge, direction: Direction, maxBranches: number): string {
  const continuation = direction === "backward" ? "earlier" : "later";
  const listed = edge.swap
    ? `${continuation} ${assetSymbol(edge.swap.asset)} transfers, the other side of its swap,`
    : `${continuation} transfers`;
  const note = `${shortAddress(edge.transfer.chain, followedAddress(edge))} was not expanded. Expanding lists its ${listed} and adds up to ${maxBranches} of them one hop further, with the run's selection rules; expand those to continue.`;
  if (edge.stopReason !== "entity") return note;
  // A swap edge's continuation lists the swapper whichever side carried the label, so it does not
  // pass through the labeled address.
  return edge.swap
    ? `${note} It ignores this edge's entity label; mixers still stop.`
    : `${note} It continues through this entity; mixers still stop.`;
}

/** `≈ 3–7 API calls`: one listing of the followed address plus at most one price lookup. */
export function expandCallHint(chain: ChainId, direction: Direction, maxPages: number): string {
  const { min, max } = listingCalls(chain, direction, maxPages);
  return `≈ ${min}–${max + 1} API calls`;
}
