import { describe, it, expect } from "vitest";
import { STATS_MODULE_VERSION } from "@ggbi/stats";

describe("@ggbi/stats smoke", () => {
  it("exports module version", () => {
    expect(STATS_MODULE_VERSION).toBe("0.1.0");
  });
});
