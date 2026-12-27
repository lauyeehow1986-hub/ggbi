// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { Visual } from "../src/visual";

function createMockHost() {
  const renderingStarted = vi.fn();
  const renderingFinished = vi.fn();
  const renderingFailed = vi.fn();
  const clear = vi.fn().mockResolvedValue(undefined);
  const select = vi.fn().mockResolvedValue([]);
  const showContextMenu = vi.fn().mockResolvedValue({});
  const tooltipService = {
    enabled: vi.fn().mockReturnValue(true),
    show: vi.fn(),
    move: vi.fn(),
    hide: vi.fn()
  };
  const host = {
    eventService: { renderingStarted, renderingFinished, renderingFailed },
    createSelectionManager: () => ({
      clear,
      select,
      showContextMenu,
      hasSelection: () => false,
      getSelectionIds: () => []
    }),
    createSelectionIdBuilder: () => ({
      withTable: () => ({
        createSelectionId: () => ({
          equals: () => false,
          includes: () => false,
          getKey: () => "mock",
          getSelector: () => ({}),
          getSelectorsByColumn: () => ({}),
          hasIdentity: () => true
        })
      })
    }),
    tooltipService,
    fetchMoreData: vi.fn().mockReturnValue(false),
    colorPalette: {
      isHighContrast: false,
      background: { value: "#000000" },
      foreground: { value: "#ffffff" },
      foregroundSelected: { value: "#ffff00" },
      hyperlink: { value: "#00ffff" }
    }
  };
  return { host, renderingStarted, renderingFinished, renderingFailed, tooltipService };
}

describe("ggBI Studio visual bootstrap", () => {
  it("calls renderingStarted and renderingFinished and renders landing page on empty dataViews", () => {
    const el = document.createElement("div");
    const { host, renderingStarted, renderingFinished, renderingFailed, tooltipService } =
      createMockHost();
    const visual = new Visual({ element: el, host: host as never });

    const options = {
      viewport: { width: 800, height: 500 },
      dataViews: []
    };
    visual.update(options as never);

    expect(renderingStarted).toHaveBeenCalledTimes(1);
    expect(renderingFinished).toHaveBeenCalledTimes(1);
    expect(renderingFailed).not.toHaveBeenCalled();
    expect(el.querySelector(".ggbi-landing-title")?.textContent).toBe("ggBI Studio");

    const model = visual.getFormattingModel();
    expect(model.cards).toHaveLength(11);

    visual.destroy();
    expect(tooltipService.hide).toHaveBeenCalledTimes(1);
    expect(el.querySelector(".ggbi-root")).toBeNull();
  });
});
