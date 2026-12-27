import type { GroupSignificanceSummary } from "@ggbi/clinical";
import type {
  GGDataRow,
  GGPanelRect,
  GGSpec,
  GGThemeTokens,
  GGViewport,
  HighContrastPalette
} from "@ggbi/core";

export interface GGColumnLabels {
  x?: string;
  y?: string;
  y2?: string;
  color?: string;
  size?: string;
  label?: string;
  facetRow?: string;
  facetCol?: string;
}

export interface GGColumnFormats {
  x?: string;
  y?: string;
  y2?: string;
  color?: string;
  size?: string;
  label?: string;
}

export interface TooltipItem {
  displayName: string;
  value: string;
}

export interface TooltipPayload<TSelectionId = unknown> {
  items: TooltipItem[];
  selectionId?: TSelectionId;
}

export interface RenderChartCallbacks<TSelectionId = unknown> {
  onSelect: (selectionId: TSelectionId, multiSelect: boolean) => void;
  onSelectMany?: (selectionIds: TSelectionId[], multiSelect: boolean) => void;
  onClearSelection: () => void;
  onContextMenu: (selectionId: TSelectionId | null, point: { x: number; y: number }) => void;
  onTooltipShow: (payload: TooltipPayload<TSelectionId>, point: { x: number; y: number }) => void;
  onTooltipMove: (payload: TooltipPayload<TSelectionId>, point: { x: number; y: number }) => void;
  onTooltipHide: () => void;
  isSelected?: (selectionId: TSelectionId) => boolean;
  hasActiveSelection?: () => boolean;
  allowInteractions?: boolean;
}

export interface RenderChartInput<TSelectionId = unknown> {
  container: HTMLElement;
  viewport: GGViewport;
  rows: GGDataRow<TSelectionId>[];
  spec: GGSpec;
  columnLabels: GGColumnLabels;
  columnFormats?: GGColumnFormats;
  highContrast?: HighContrastPalette;
  canvasThreshold?: number; // default 2500
  callbacks: RenderChartCallbacks<TSelectionId>;
}

export interface RenderChartResult {
  preset: GGSpec["preset"];
  renderMode: "svg" | "hybrid_canvas";
  panelCount: number;
  markCount: number;
  visibleLabelCount: number;
}

export interface PanelRenderResult {
  renderMode: "svg" | "hybrid_canvas";
  markCount: number;
  visibleLabelCount: number;
}

export interface PanelRenderContext<TSelectionId = unknown> {
  svg: SVGSVGElement;
  panelGroup: SVGGElement;
  defs: SVGDefsElement;
  container: HTMLElement;
  viewport: GGViewport;
  panelRect: GGPanelRect;
  panelId: string;
  panelIndex: number;
  panelCount: number;
  rows: GGDataRow<TSelectionId>[];
  spec: GGSpec;
  theme: GGThemeTokens;
  columnLabels: GGColumnLabels;
  columnFormats?: GGColumnFormats;
  highContrast?: HighContrastPalette;
  canvasThreshold: number;
  canvasCtx: CanvasRenderingContext2D | null;
  ensureCanvas: (markCount: number) => CanvasRenderingContext2D | null;
  xDomain: readonly [number, number] | readonly string[];
  yDomain: readonly [number, number];
  callbacks: RenderChartCallbacks<TSelectionId>;
  clipId: string;
  precomputedSignificance?: GroupSignificanceSummary;
}
