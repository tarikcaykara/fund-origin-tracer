import { describe, expect, test } from "bun:test";
import type { Asset, TraceEdge } from "@fot/core/schema";
import { expandNote, expansionProgress } from "../src/expansion.ts";
import { shortAddress } from "../src/format.ts";

const base = { expandedEdges: 4, apiCalls: 28, cacheHits: 4 };
const progress = (expandedEdges: number, queued: number, apiCalls: number, cacheHits: number) => ({
  expandedEdges,
  queued,
  apiCalls,
  cacheHits,
  elapsedMs: 2100,
});

describe("expansionProgress", () => {
  test("counts only this expansion: run totals minus the totals before it", () => {
    expect(expansionProgress({ edgeId: "e", maxDepth: 1, base }, progress(5, 0, 33, 6))).toEqual({
      edges: 1,
      queued: 0,
      apiCalls: 5,
      cacheHits: 2,
      elapsedMs: 2100,
      ratio: null,
    });
  });

  test("starts at zero before the first progress event and never goes negative", () => {
    expect(expansionProgress({ edgeId: "e", maxDepth: 1, base }, null)).toEqual({
      edges: 0,
      queued: 0,
      apiCalls: 0,
      cacheHits: 0,
      elapsedMs: 0,
      ratio: null,
    });
    // A stale progress from before the expansion (lower totals) must not show negative counts.
    expect(
      expansionProgress({ edgeId: "e", maxDepth: 1, base }, progress(2, 0, 10, 1)),
    ).toMatchObject({ edges: 0, apiCalls: 0, cacheHits: 0 });
  });

  test("one hop is indeterminate; deeper expansions report expanded / (expanded + queued)", () => {
    expect(expansionProgress({ edgeId: "e", maxDepth: 1, base }, progress(5, 3, 30, 4)).ratio).toBe(
      null,
    );
    expect(expansionProgress({ edgeId: "e", maxDepth: 3, base }, progress(7, 3, 40, 4)).ratio).toBe(
      0.5,
    );
    expect(expansionProgress({ edgeId: "e", maxDepth: 3, base }, progress(4, 0, 28, 4)).ratio).toBe(
      0,
    );
  });
});

describe("expandNote", () => {
  const SWAPPER = `0x${"a1".repeat(20)}`;
  const BRIDGE = `0x${"b2".repeat(20)}`;
  const token = (symbol: string, contract: string): Asset => ({
    chain: "ethereum",
    kind: "token",
    contract,
    symbol,
    name: symbol,
    decimals: 6,
    decimalsGuessed: false,
  });
  const USDC = token("USDC", `0x${"c3".repeat(20)}`);
  const WETH = token("WETH", `0x${"d4".repeat(20)}`);

  /** A forward edge SWAPPER → BRIDGE in USDC, stopped at the bridge's label. */
  function stoppedEdge(overrides: Partial<TraceEdge> = {}): TraceEdge {
    return {
      id: "e1",
      depth: 1,
      from: SWAPPER,
      to: BRIDGE,
      far: BRIDGE,
      near: SWAPPER,
      transfer: {
        chain: "ethereum",
        txHash: `0x${"0".repeat(64)}`,
        blockNumber: 1,
        timestamp: 1_700_000_000,
        from: SWAPPER,
        to: BRIDGE,
        asset: USDC,
        amountRaw: "600000000",
        amount: 600,
      },
      usd: 600,
      parents: [],
      children: [],
      status: "stopped",
      stopReason: "entity",
      stopDetail: "Acme Gateway",
      selection: null,
      swap: null,
      dropped: [],
      droppedTotal: 0,
      seedId: null,
      ...overrides,
    };
  }

  test("a stopped swap edge names the swapper and the swapped-for asset, not the far side", () => {
    const note = expandNote(stoppedEdge({ swap: { asset: WETH, amount: 0.0001 } }), "forward", 3);
    expect(note).toContain(`${shortAddress("ethereum", SWAPPER)} was not expanded`);
    expect(note).toContain("later WETH transfers");
    expect(note).not.toContain(shortAddress("ethereum", BRIDGE));
    // Expand further on a swap edge lists the swapper, so it does not continue through the label's address.
    expect(note).not.toContain("continues through this entity");
  });

  test("a stopped non-swap edge names the far side and continues through its entity", () => {
    const note = expandNote(stoppedEdge(), "backward", 3);
    expect(note).toContain(`${shortAddress("ethereum", BRIDGE)} was not expanded`);
    expect(note).toContain("earlier transfers");
    expect(note).toContain("continues through this entity");
  });
});
