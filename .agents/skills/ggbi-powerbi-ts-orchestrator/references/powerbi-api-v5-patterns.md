# Power BI Custom Visuals API v5.10+ Implementation Patterns

## 1. Mandatory `IVisual` Lifecycle + Rendering Events (Certification Required)
```ts
import powerbi from "powerbi-visuals-api";
import { FormattingSettingsService } from "powerbi-visuals-utils-formattingmodel";
import IVisual = powerbi.extensibility.visual.IVisual;
import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import IVisualEventService = powerbi.extensibility.IVisualEventService;
import ISelectionManager = powerbi.extensibility.ISelectionManager;

export class Visual implements IVisual {
  private readonly host: IVisualHost;
  private readonly events: IVisualEventService;
  private readonly selectionManager: ISelectionManager;
  private readonly formattingSettingsService: FormattingSettingsService;

  constructor(options: VisualConstructorOptions) {
    this.host = options.host;
    this.events = options.host.eventService;
    this.selectionManager = options.host.createSelectionManager();
    this.formattingSettingsService = new FormattingSettingsService();
  }

  public update(options: VisualUpdateOptions): void {
    this.events.renderingStarted(options);
    try {
      const dataView = options.dataViews?.[0];
      if (!dataView?.table?.rows?.length) {
        this.renderLandingPage(options.viewport);
        this.events.renderingFinished(options);
        return;
      }
      // 1. Populate FormattingSettingsModel
      // 2. Check fetchMoreData segmentation (respecting 100 MB host cap)
      // 3. Transform DataView -> GGDataRow[] with ISelectionId
      // 4. Execute Grammar + ggbi-stats + ggrepel-ts + Render
      this.events.renderingFinished(options);
    } catch (err) {
      this.events.renderingFailed(options, err instanceof Error ? err.message : String(err));
    }
  }
}
```

## 2. Segmented Large Data Fetching (`fetchMoreData` & `lastMergeIndex`)
- Configure `dataReductionAlgorithm: { window: { count: 10000 } }` in `capabilities.json` (plus optional `dataReductionCustomization` for API v5.2+).
- In `update()`, check `if (dataView.metadata.segment)` and call `this.host.fetchMoreData(true)` (aggregate segments) or handle incremental chunks using:
  `const startIdx = dataView.table?.["lastMergeIndex"] === undefined ? 0 : (dataView.table["lastMergeIndex"] as number) + 1;`
- Stop fetching if `fetchMoreData()` returns `false` (100 MB Power BI client cap reached) or row budget hit.
- Only call `renderingFinished(options)` once the current frame is drawn so exports don't hang.

## 3. Native Cross-Filtering & Context Menu
- Build `ISelectionId` per row using `this.host.createSelectionIdBuilder().withTable(dataView.table, rowIndex).createSelectionId()` (or `.withCategory(catCol, i)` for categorical mappings).
- Click handler on mark:
  ```ts
  const isMulti = (event.ctrlKey || event.metaKey);
  this.selectionManager.select(datum.selectionId, isMulti).then((ids) => {
    this.syncSelectionOpacity(ids);
  });
  event.stopPropagation();
  ```
- Background SVG click clears selection: `this.selectionManager.clear()`.
- Right-click context menu:
  ```ts
  element.addEventListener("contextmenu", (e: MouseEvent) => {
    this.selectionManager.showContextMenu(datum?.selectionId ?? {}, { x: e.clientX, y: e.clientY });
    e.preventDefault();
  });
  ```

## 4. Modern & Report-Page Tooltips
- Enable in `capabilities.json`:
  ```json
  "tooltips": {
    "supportedTypes": { "default": true, "canvas": true },
    "roles": ["tooltips"],
    "supportEnhancedTooltips": true
  }
  ```
- Invoke `host.tooltipService.show({ coordinates: [e.clientX, e.clientY], isTouchEvent: false, dataItems, identities: [datum.selectionId] })` on `pointerenter`, `.move(...)` on `pointermove`, and `.hide({ immediately: true, isTouchEvent: false })` on `pointerleave`.

## 5. High Contrast & Keyboard Focus
- Check `const hc = this.host.colorPalette.isHighContrast;`
- When `hc === true`, override fills/strokes/text with `colorPalette.background.value`, `colorPalette.foreground.value`, `colorPalette.foregroundSelected.value`, `colorPalette.hyperlink.value`.
- Set `"supportsKeyboardFocus": true` in `capabilities.json`; give focusable SVG marks `tabindex="0"`, `role="graphics-symbol"`, and `aria-label`, supporting `Enter`/`Space` selection.
