// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect, vi } from "vitest";
import type powerbi from "powerbi-visuals-api";
import {
  DEFAULT_HIDE_TABLE_LABEL,
  DEFAULT_SHOW_TABLE_LABEL,
  mountAccessibleTableToggle,
  resolveLocalizedLabel,
  type AccessibleRowLike
} from "../src/accessibility";
import { InteractivityController } from "../src/interactivity";
import { Visual } from "../src/visual";

const VISUAL_DIR = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(VISUAL_DIR, "..", "..");

const REQUIRED_RESJSON_KEYS = [
  "Visual_Grammar_Theme",
  "Visual_Preset_Label",
  "Visual_Repel_Engine",
  "Visual_Clinical_Brackets",
  "Visual_SPC_Suite",
  "Visual_Capability_Suite",
  "Visual_Accessible_Table_Toggle",
  "Visual_Hide_Accessible_Table"
] as const;

const LOCALES = ["en-US", "de-DE", "fr-FR", "ja-JP", "zh-CN", "es-ES"] as const;

function parseRgbOrHex(color: string): [number, number, number] | null {
  const trimmed = color.trim();
  const hex = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.exec(trimmed);
  if (hex) {
    const raw = hex[1];
    const full = raw.length === 3 ? raw[0] + raw[0] + raw[1] + raw[1] + raw[2] + raw[2] : raw;
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16)
    ];
  }
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(trimmed);
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  return null;
}

function contrastRatio(fgColor: string, bgColor: string): number {
  const fg = parseRgbOrHex(fgColor);
  const bg = parseRgbOrHex(bgColor);
  if (!fg || !bg) {
    throw new Error(`Unable to parse colors: ${fgColor}, ${bgColor}`);
  }
  const lum = (rgb: [number, number, number]): number => {
    const c = rgb.map((v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const l1 = lum(fg);
  const l2 = lum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function makeSelectionId(key: string): powerbi.extensibility.ISelectionId {
  return {
    getKey: () => key,
    equals: (other: powerbi.extensibility.ISelectionId) =>
      (other as { getKey?: () => string })?.getKey?.() === key,
    includes: () => false,
    getSelector: () => ({}),
    getSelectorsByColumn: () => ({}),
    hasIdentity: () => true
  } as unknown as powerbi.extensibility.ISelectionId;
}

function createMockHost(options?: {
  localizedStrings?: Record<string, string>;
  omitLocalizationManager?: boolean;
  isHighContrast?: boolean;
}) {
  const renderingStarted = vi.fn();
  const renderingFinished = vi.fn();
  const renderingFailed = vi.fn();
  const tooltipService = {
    enabled: vi.fn().mockReturnValue(true),
    show: vi.fn(),
    move: vi.fn(),
    hide: vi.fn()
  };
  const selectionManager = {
    select: vi.fn().mockResolvedValue([]),
    clear: vi.fn().mockResolvedValue({}),
    showContextMenu: vi.fn().mockResolvedValue({}),
    hasSelection: vi.fn().mockReturnValue(false),
    getSelectionIds: vi.fn().mockReturnValue([]),
    registerOnSelectCallback: vi.fn()
  };
  const localizationManager = {
    getDisplayName: vi.fn((key: string) => options?.localizedStrings?.[key] ?? "")
  };

  const host = {
    eventService: {
      renderingStarted,
      renderingFinished,
      renderingFailed
    },
    tooltipService,
    createSelectionManager: () => selectionManager,
    createSelectionIdBuilder: () => ({
      withTable: function () {
        return this;
      },
      withMeasure: function () {
        return this;
      },
      withCategory: function () {
        return this;
      },
      createSelectionId: () => makeSelectionId("row-0")
    }),
    colorPalette: {
      isHighContrast: Boolean(options?.isHighContrast),
      background: { value: "#000000" },
      foreground: { value: "#ffffff" },
      hyperlink: { value: "#ffff00" }
    },
    ...(options?.omitLocalizationManager
      ? {}
      : { createLocalizationManager: () => localizationManager })
  } as unknown as powerbi.extensibility.visual.IVisualHost;

  return {
    host,
    renderingStarted,
    renderingFinished,
    renderingFailed,
    tooltipService,
    localizationManager
  };
}

function makeSampleRows(count: number): AccessibleRowLike[] {
  const rows: AccessibleRowLike[] = [];
  for (let i = 0; i < count; i++) {
    rows.push({
      rowIndex: i,
      label: `Point ${i + 1}`,
      x: i,
      y: i * 1.5,
      color: i % 2 === 0 ? "A" : "B"
    });
  }
  return rows;
}

describe("resolveLocalizedLabel", () => {
  it("returns fallback when localizationManager is undefined", () => {
    expect(resolveLocalizedLabel(undefined, "Visual_Accessible_Table_Toggle", "Fallback")).toBe(
      "Fallback"
    );
  });

  it("returns localized string when getDisplayName returns non-empty text", () => {
    const lm = {
      getDisplayName: (key: string) =>
        key === "Visual_Accessible_Table_Toggle" ? "Tabelle anzeigen" : ""
    } as unknown as powerbi.extensibility.ILocalizationManager;
    expect(
      resolveLocalizedLabel(lm, "Visual_Accessible_Table_Toggle", DEFAULT_SHOW_TABLE_LABEL)
    ).toBe("Tabelle anzeigen");
  });

  it("returns fallback on empty string or thrown error", () => {
    const emptyLm = {
      getDisplayName: () => "   "
    } as unknown as powerbi.extensibility.ILocalizationManager;
    expect(resolveLocalizedLabel(emptyLm, "k", "Fallback")).toBe("Fallback");

    const throwingLm = {
      getDisplayName: () => {
        throw new Error("boom");
      }
    } as unknown as powerbi.extensibility.ILocalizationManager;
    expect(resolveLocalizedLabel(throwingLm, "k", "Fallback")).toBe("Fallback");
  });
});

describe("mountAccessibleTableToggle", () => {
  it("renders collapsed toggle button and real semantic table, toggles via click and keyboard", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const rows = makeSampleRows(3);
    rows[0].label = "<img src=x onerror=alert(1)>";

    const { button, tableWrap, table } = mountAccessibleTableToggle(
      container,
      rows,
      { label: "Item", x: "Time", y: "Score", color: "Group" },
      "minimal"
    );

    expect(button.type).toBe("button");
    expect(button.className).toBe("ggbi-a11y-toggle");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toBe(DEFAULT_SHOW_TABLE_LABEL);
    expect(tableWrap.getAttribute("role")).toBe("region");
    expect(tableWrap.hidden).toBe(true);
    expect(table.getAttribute("role")).toBe("table");
    expect(table.querySelectorAll("thead th").length).toBe(4);
    expect(table.querySelectorAll("tbody tr").length).toBe(3);

    // Safe textContent rendering (no HTML injection)
    expect(table.querySelector("img")).toBeNull();
    expect(table.querySelector("tbody td")?.textContent).toBe("<img src=x onerror=alert(1)>");

    // Click expands
    button.click();
    expect(button.getAttribute("aria-expanded")).toBe("true");
    expect(button.textContent).toBe(DEFAULT_HIDE_TABLE_LABEL);
    expect(tableWrap.hidden).toBe(false);
    expect(tableWrap.style.display).toBe("block");

    // Click collapses
    button.click();
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.textContent).toBe(DEFAULT_SHOW_TABLE_LABEL);
    expect(tableWrap.hidden).toBe(true);

    // Enter expands
    button.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(button.getAttribute("aria-expanded")).toBe("true");

    // Space collapses
    button.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true }));
    expect(button.getAttribute("aria-expanded")).toBe("false");

    document.body.removeChild(container);
  });

  it("caps tbody at 200 rows and displays a concise truncation note", () => {
    const container = document.createElement("div");
    const rows = makeSampleRows(250);
    const { tableWrap, table } = mountAccessibleTableToggle(
      container,
      rows,
      { label: "Item", x: "X", y: "Y" },
      "minimal"
    );

    expect(table.querySelectorAll("tbody tr").length).toBe(200);
    const note = tableWrap.querySelector(".ggbi-a11y-table-note");
    expect(note).not.toBeNull();
    expect(note?.textContent).toContain("200");
    expect(note?.textContent).toContain("250");
  });

  it("applies high-contrast colors and maintains >= 4.5:1 contrast on light and dark themes", () => {
    const hcContainer = document.createElement("div");
    const hc = mountAccessibleTableToggle(
      hcContainer,
      makeSampleRows(2),
      { x: "X", y: "Y" },
      "minimal",
      {
        isHighContrast: true,
        background: "#000000",
        foreground: "#ffffff",
        hyperlink: "#ffff00"
      }
    );
    expect(hc.button.style.backgroundColor).toBe("rgb(0, 0, 0)");
    expect(hc.button.style.color).toBe("rgb(255, 255, 255)");
    expect(contrastRatio(hc.button.style.color, hc.button.style.backgroundColor)).toBeGreaterThanOrEqual(4.5);

    const lightContainer = document.createElement("div");
    const light = mountAccessibleTableToggle(lightContainer, makeSampleRows(2), { x: "X", y: "Y" }, "minimal");
    expect(contrastRatio(light.button.style.color, light.button.style.backgroundColor)).toBeGreaterThanOrEqual(4.5);

    const darkContainer = document.createElement("div");
    const dark = mountAccessibleTableToggle(darkContainer, makeSampleRows(2), { x: "X", y: "Y" }, "dark");
    expect(contrastRatio(dark.button.style.color, dark.button.style.backgroundColor)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("InteractivityController.attachKeyboardNavigation", () => {
  it("dismisses tooltip on Escape and cycles focus across .ggbi-mark elements with Arrow keys", () => {
    const { tooltipService } = createMockHost();
    const controller = new InteractivityController(
      {
        select: vi.fn(),
        clear: vi.fn()
      } as unknown as powerbi.extensibility.ISelectionManager,
      tooltipService as unknown as powerbi.extensibility.ITooltipService
    );

    const root = document.createElement("div");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const marks = [0, 1, 2].map((idx) => {
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("class", "ggbi-mark");
      circle.setAttribute("tabindex", "0");
      circle.setAttribute("data-idx", String(idx));
      svg.appendChild(circle);
      return circle;
    });
    const disabledMark = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    disabledMark.setAttribute("class", "ggbi-mark");
    disabledMark.setAttribute("tabindex", "-1");
    svg.appendChild(disabledMark);

    root.appendChild(svg);
    document.body.appendChild(root);

    const cleanup = controller.attachKeyboardNavigation(root);

    // Escape calls tooltipService.hide (WCAG SC 1.4.13)
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(tooltipService.hide).toHaveBeenCalledTimes(1);

    // ArrowRight moves focus onto mark 0, then 1, 2, wrapping to 0
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(document.activeElement).toBe(marks[0]);

    marks[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement).toBe(marks[1]);

    marks[1].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(document.activeElement).toBe(marks[2]);

    marks[2].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    expect(document.activeElement).toBe(marks[0]);

    // ArrowLeft wraps back to mark 2
    marks[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    expect(document.activeElement).toBe(marks[2]);

    marks[2].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    expect(document.activeElement).toBe(marks[1]);

    // Cleanup detaches listener
    cleanup();
    tooltipService.hide.mockClear();
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(tooltipService.hide).not.toHaveBeenCalled();

    document.body.removeChild(root);
  });
});

describe("Visual v4 enterprise wiring", () => {
  it("sets data-ggbi-rendered appropriately, localizes toggle label, and cleans up on destroy", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const mock = createMockHost({
      localizedStrings: {
        Visual_Accessible_Table_Toggle: "Afficher le tableau",
        Visual_Hide_Accessible_Table: "Masquer le tableau"
      }
    });

    const visual = new Visual({ element: container, host: mock.host });
    const root = container.querySelector(".ggbi-root") as HTMLDivElement;
    expect(root).not.toBeNull();
    expect(root.getAttribute("data-ggbi-rendered")).toBe("false");

    // Empty dataView keeps data-ggbi-rendered="false"
    visual.update({
      viewport: { width: 640, height: 400 },
      type: 2,
      dataViews: []
    } as unknown as powerbi.extensibility.visual.VisualUpdateOptions);
    expect(root.getAttribute("data-ggbi-rendered")).toBe("false");
    expect(mock.renderingFinished).toHaveBeenCalledTimes(1);

    // Valid table dataView renders chart + localized accessible table toggle + data-ggbi-rendered="true"
    visual.update({
      viewport: { width: 640, height: 400 },
      type: 2,
      dataViews: [
        {
          metadata: { columns: [] },
          table: {
            columns: [
              { displayName: "X", roles: { x: true }, index: 0 },
              { displayName: "Y", roles: { y: true }, index: 1 },
              { displayName: "Label", roles: { label: true }, index: 2 }
            ],
            rows: [
              [1, 10, "Alpha"],
              [2, 20, "Beta"],
              [3, 15, "Gamma"]
            ]
          }
        }
      ]
    } as unknown as powerbi.extensibility.visual.VisualUpdateOptions);

    expect(root.getAttribute("data-ggbi-rendered")).toBe("true");
    expect(mock.renderingFailed).not.toHaveBeenCalled();

    const toggle = root.querySelector(".ggbi-a11y-toggle") as HTMLButtonElement;
    expect(toggle).not.toBeNull();
    expect(toggle.textContent).toBe("Afficher le tableau");
    toggle.click();
    expect(toggle.textContent).toBe("Masquer le tableau");

    // Keyboard Escape triggers tooltip hide while mounted
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(mock.tooltipService.hide).toHaveBeenCalledTimes(1);

    visual.destroy();
    mock.tooltipService.hide.mockClear();
    root.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(mock.tooltipService.hide).not.toHaveBeenCalled();

    document.body.removeChild(container);
  });
});

describe("stringResources localization packs (6 locales)", () => {
  for (const locale of LOCALES) {
    it(`contains valid JSON and all required keys for ${locale}`, () => {
      const filePath = path.join(VISUAL_DIR, "stringResources", locale, "resources.resjson");
      expect(fs.existsSync(filePath)).toBe(true);
      const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<string, unknown>;
      for (const key of REQUIRED_RESJSON_KEYS) {
        expect(typeof parsed[key]).toBe("string");
        expect((parsed[key] as string).trim().length).toBeGreaterThan(0);
      }
    });
  }

  it("includes stringResources in standalone certification export script", () => {
    const scriptContent = fs.readFileSync(
      path.join(REPO_ROOT, "scripts", "export-certification-branch.mjs"),
      "utf8"
    );
    expect(scriptContent).toContain('"stringResources"');
  });
});
