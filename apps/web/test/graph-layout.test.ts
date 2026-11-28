import { describe, expect, test } from "bun:test";
import type { Direction } from "@fot/core/schema";
import { type GraphLayout, layoutGraph, seedViewport } from "../src/graph-layout.ts";
import type { AddressNodeData, GraphModel } from "../src/graph-model.ts";

function node(address: string, hop: number): AddressNodeData {
  return {
    address,
    label: null,
    sanctioned: false,
    commonSource: false,
    seed: hop === 0,
    hop,
    stopReason: null,
    queued: false,
    failed: false,
  };
}

/** A model with `counts[hop]` addresses in each hop column; hop 0 holds the seeds. */
function model(counts: number[], direction: Direction = "backward"): GraphModel {
  return {
    nodes: counts.flatMap((count, hop) =>
      Array.from({ length: count }, (_, row) => node(`hop${hop}-${row}`, hop)),
    ),
    groups: [],
    maxHop: counts.length - 1,
    direction,
  };
}

/** Pairs of node boxes that intersect. */
function overlaps(layout: GraphLayout): string[] {
  const boxes = [...layout.positions];
  return boxes.flatMap(([a, pa], i) =>
    boxes
      .slice(i + 1)
      .filter(
        ([, pb]) =>
          Math.abs(pa.x - pb.x) < layout.nodeWidth && Math.abs(pa.y - pb.y) < layout.nodeHeight,
      )
      .map(([b]) => `${a} × ${b}`),
  );
}

// The column sizes of the d1 demo: seed, then hops 1 to 7.
const D1_COLUMNS = [1, 1, 3, 6, 5, 11, 13, 24];

describe("layoutGraph", () => {
  test("chips in eight hop columns on a 390 px canvas do not overlap, nor do their hop headers", () => {
    const layout = layoutGraph(model(D1_COLUMNS), {
      width: 390,
      height: 600,
      direction: "backward",
      density: "chips",
    });
    expect(overlaps(layout)).toEqual([]);
    const xs = layout.columns.map((column) => column.x).sort((a, b) => a - b);
    const tooClose = xs.slice(1).filter((x, i) => x - (xs[i] ?? 0) < layout.nodeWidth);
    expect(tooClose).toEqual([]);
  });

  for (const density of ["chips", "dots"] as const) {
    test(`a column with more addresses than the canvas height holds keeps its ${density} apart`, () => {
      const layout = layoutGraph(model([1, 60]), {
        width: 1440,
        height: 420,
        direction: "backward",
        density,
      });
      expect(overlaps(layout)).toEqual([]);
    });
  }
});

describe("seedViewport", () => {
  const canvas = { width: 390, height: 600 };

  for (const direction of ["backward", "forward"] as const) {
    test(`shows the ${direction} seed column whole at 100 %, centred on its addresses`, () => {
      const layout = layoutGraph(model(D1_COLUMNS, direction), {
        ...canvas,
        direction,
        density: "chips",
      });
      const view = seedViewport(layout, canvas);
      const seed = layout.positions.get("hop0-0");
      if (!view || !seed) throw new Error("no seed view");
      expect(view.zoom).toBe(1);
      const left = seed.x + view.x;
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + layout.nodeWidth).toBeLessThanOrEqual(canvas.width);
      expect(Math.abs(seed.y + layout.nodeHeight / 2 + view.y - canvas.height / 2)).toBeLessThan(
        layout.nodeHeight,
      );
    });
  }
});
