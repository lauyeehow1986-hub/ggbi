import { describe, it, expect } from "vitest";
import { DEFAULT_GG_SPEC, type GGDataRow } from "@ggbi/core";

describe("@ggbi/core smoke", () => {
  it("exports valid default GGSpec", () => {
    expect(DEFAULT_GG_SPEC.preset).toBe("scatter_repel");
    expect(DEFAULT_GG_SPEC.palette).toBe("viridis");
    expect(DEFAULT_GG_SPEC.repel.seed).toBe(42);
  });

  it("supports decoupled selectionId generic on GGDataRow", () => {
    const row: GGDataRow<string> = {
      rowIndex: 0,
      x: 1,
      y: 2,
      tooltipExtras: [],
      selectionId: "sel-0"
    };
    expect(row.selectionId).toBe("sel-0");
  });
});
