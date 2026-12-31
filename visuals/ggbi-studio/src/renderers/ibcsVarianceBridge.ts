import {
  DEFAULT_GG_FINANCE_V5_CONFIG,
  createBandScale,
  type GGDataRow
} from "@ggbi/core";
import { computeIbcsBridge, type IbcsBridgeItem, type IbcsItemKind } from "@ggbi/finance";
import {
  attachMarkInteractivity,
  buildNumericTicks,
  createStyledYScale,
  drawAxesAndGrid,
  drawCustomReferenceLines,
  drawValueDataLabels,
  elSvg,
  extentOf,
  formatNum,
  formatPbiValue,
  safeNum,
  truncateLabel
} from "./svgHelpers";
import type { PanelRenderContext, PanelRenderResult } from "./types";

function parseIbcsKind(raw: GGDataRow["color"]): IbcsItemKind | undefined {
  if (typeof raw !== "string") {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === "start" || normalized === "delta" || normalized === "end" || normalized === "subtotal") {
    return normalized;
  }
  return undefined;
}

function drawEmpty(
  ctx: PanelRenderContext<unknown>,
  message: string
): PanelRenderResult {
  const { panelGroup, panelRect, theme } = ctx;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTitle: "Step",
    yTitle: "Value"
  });
  panelGroup.appendChild(
    elSvg(
      "text",
      {
        class: "ggbi-empty-state",
        x: safeNum(panelRect.x + panelRect.width * 0.5),
        y: safeNum(panelRect.y + panelRect.height * 0.5),
        fill: theme.textMuted,
        "font-family": theme.fontFamily,
        "font-size": isCompact ? 9 : theme.fontSizeLabel,
        "text-anchor": "middle"
      },
      message
    )
  );
  return { renderMode: "svg", markCount: 0, visibleLabelCount: 0 };
}

export function renderIbcsVarianceBridge<TSelectionId>(
  ctx: PanelRenderContext<TSelectionId>
): PanelRenderResult {
  const {
    panelGroup,
    panelRect,
    rows,
    spec,
    theme,
    columnLabels,
    columnFormats,
    highContrast,
    callbacks,
    clipId
  } = ctx;

  const financeCfg = spec.financeV5 ?? DEFAULT_GG_FINANCE_V5_CONFIG;
  const showPct = financeCfg.bridgeShowPct !== false;
  const isCompact = panelRect.width < 320 || panelRect.height < 160;
  const hc = Boolean(highContrast?.isHighContrast);

  const items: IbcsBridgeItem[] = [];
  const stepRows: GGDataRow<TSelectionId>[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const hasVal = typeof row.y === "number" && Number.isFinite(row.y);
    const kind = parseIbcsKind(row.color);
    if (!hasVal && kind !== "subtotal" && kind !== "end") {
      continue;
    }
    const label =
      row.x !== null && row.x !== undefined && String(row.x).trim() !== ""
        ? String(row.x).trim()
        : row.label !== null && row.label !== undefined && String(row.label).trim() !== ""
          ? String(row.label).trim()
          : `Step ${i + 1}`;
    items.push({ label, value: hasVal ? row.y : null, kind });
    stepRows.push(row);
  }

  if (items.length === 0) {
    return drawEmpty(
      ctx as PanelRenderContext<unknown>,
      "Bind Step (X/Label), Value (Y), and optional Kind (Color)"
    );
  }

  const startIdx = items.findIndex((it) => it.kind === "start");
  const endIdx = items.findIndex((it) => it.kind === "end");
  const needsCanonicalReorder =
    (startIdx > 0) || (endIdx >= 0 && endIdx < items.length - 1);

  if (needsCanonicalReorder) {
    const paired = items.map((item, idx) => ({ item, row: stepRows[idx] }));
    const starts = paired.filter((p) => p.item.kind === "start");
    const subtotals = paired
      .filter((p) => p.item.kind === "subtotal")
      .sort((a, b) => (a.item.value ?? 0) - (b.item.value ?? 0));
    const ends = paired.filter((p) => p.item.kind === "end");
    let remainingDeltas = paired.filter(
      (p) => p.item.kind !== "start" && p.item.kind !== "subtotal" && p.item.kind !== "end"
    );

    const ordered: typeof paired = [...starts];
    let running = starts.reduce((acc, s) => acc + (s.item.value ?? 0), 0);

    const findDeltaSubset = (
      pool: typeof paired,
      target: number
    ): number[] | null => {
      if (pool.length === 0 || pool.length > 14) {
        return null;
      }
      const n = pool.length;
      const vals = pool.map((p) => p.item.value ?? 0);
      const chosen: number[] = [];
      const dfs = (idx: number, sum: number): boolean => {
        if (Math.abs(sum - target) < 1e-6 && chosen.length > 0) {
          return true;
        }
        if (idx >= n) {
          return false;
        }
        chosen.push(idx);
        if (dfs(idx + 1, sum + vals[idx])) {
          return true;
        }
        chosen.pop();
        return dfs(idx + 1, sum);
      };
      return dfs(0, 0) ? chosen : null;
    };

    for (const sub of subtotals) {
      if (sub.item.value !== null && sub.item.value !== undefined) {
        const subsetIdx = findDeltaSubset(remainingDeltas, sub.item.value - running);
        if (subsetIdx) {
          const picked = new Set(subsetIdx);
          for (const i of subsetIdx) {
            ordered.push(remainingDeltas[i]);
            running += remainingDeltas[i].item.value ?? 0;
          }
          remainingDeltas = remainingDeltas.filter((_, i) => !picked.has(i));
          ordered.push(sub);
          running = sub.item.value;
          continue;
        }
      }
      // Fallback: flush remaining deltas before subtotal if exact match not found
      ordered.push(...remainingDeltas);
      remainingDeltas = [];
      ordered.push(sub);
      if (sub.item.value !== null && sub.item.value !== undefined) {
        running = sub.item.value;
      }
    }

    ordered.push(...remainingDeltas, ...ends);
    items.length = 0;
    stepRows.length = 0;
    for (const entry of ordered) {
      items.push(entry.item);
      stepRows.push(entry.row);
    }
  }

  const result = computeIbcsBridge(items);
  if (result.steps.length === 0) {
    return drawEmpty(ctx as PanelRenderContext<unknown>, "No valid bridge steps to display");
  }

  const formatVal = (v: number): string =>
    columnFormats?.y ? formatPbiValue(v, columnFormats.y) : formatNum(v, 1);

  const keys = result.steps.map((s) => `${s.index}:${s.label}`);
  const xBand = createBandScale(keys, [panelRect.x + 6, panelRect.x + panelRect.width - 6], 0.28, 0.14);

  const rawMin = Math.min(0, result.yMin);
  const rawMax = Math.max(0, result.yMax);
  const [yMin, yMax] = extentOf([rawMin, rawMax], 0.18);
  const yScale = createStyledYScale([yMin, yMax], panelRect.y + panelRect.height, panelRect.y, spec.styling);

  const xTicks = result.steps.map((s, idx) => ({
    pos: xBand.center(keys[idx]),
    label: s.label
  }));
  const yTicks = buildNumericTicks(yScale, panelRect.height).map((t) => ({
    pos: t.pos,
    label: formatVal(yScale.invert(t.pos))
  }));

  drawAxesAndGrid(panelGroup, panelRect, theme, {
    xTicks,
    yTicks,
    yTitle: ctx.panelCount === 1 ? (columnLabels.y ?? "Value") : undefined,
    showXGrid: false,
    rotateXLabels: true
  });

  const clipped = elSvg("g", { class: "ggbi-marks", "clip-path": `url(#${clipId})` });

  // Zero baseline
  const zeroY = yScale.scale(0);
  clipped.appendChild(
    elSvg("line", {
      class: "ggbi-ibcs-zero",
      x1: safeNum(panelRect.x),
      y1: safeNum(zeroY),
      x2: safeNum(panelRect.x + panelRect.width),
      y2: safeNum(zeroY),
      stroke: theme.textPrimary,
      "stroke-width": 1.4
    })
  );

  // Palette for IBCS polarities (colorblind-safe + high-contrast friendly)
  const colors = {
    base: hc ? (highContrast?.foreground ?? "#334155") : (theme.isDark ? "#CBD5E1" : "#334155"),
    end: hc ? (highContrast?.foreground ?? "#1E293B") : (theme.isDark ? "#E2E8F0" : "#1E293B"),
    subtotal: hc ? (highContrast?.foregroundNeutralSecondary ?? highContrast?.foreground ?? "#64748B") : "#64748B",
    positive: hc ? (highContrast?.good ?? highContrast?.foreground ?? "#009E73") : "#009E73",
    negative: hc ? (highContrast?.bad ?? highContrast?.foreground ?? "#D55E00") : "#D55E00"
  };

  const bw = Math.max(4, xBand.bandwidth());
  let markCount = 0;
  let visibleLabelCount = 0;
  const labelFontSize = isCompact ? 7.5 : 9;
  const fallbackLabelItems: Array<{ x: number; y: number; value: string; offsetY?: number }> = [];

  for (let i = 0; i < result.steps.length; i++) {
    const step = result.steps[i];
    const row = stepRows[i] ?? stepRows[0];
    const bx = xBand.scale(keys[i]);
    const py0 = yScale.scale(step.y0);
    const py1 = yScale.scale(step.y1);
    const topY = Math.min(py0, py1);
    const barH = Math.max(1.5, Math.abs(py1 - py0));

    // Connector dashed line to next bar
    if (i < result.steps.length - 1) {
      const nextX = xBand.scale(keys[i + 1]);
      const connY = yScale.scale(step.runningTotal);
      clipped.appendChild(
        elSvg("line", {
          class: "ggbi-ibcs-connector",
          x1: safeNum(bx + bw),
          y1: safeNum(connY),
          x2: safeNum(nextX),
          y2: safeNum(connY),
          stroke: theme.textMuted,
          "stroke-width": 1,
          "stroke-dasharray": "3,2"
        })
      );
    }

    const fill = colors[step.polarity];
    const isNeg = step.polarity === "negative";
    const isSubtotal = step.polarity === "subtotal";
    const rect = elSvg("rect", {
      class: `ggbi-ibcs-bar ggbi-ibcs-${step.polarity}`,
      x: safeNum(bx),
      y: safeNum(topY),
      width: safeNum(bw),
      height: safeNum(barH),
      fill,
      stroke: isNeg
        ? (hc ? (highContrast?.foreground ?? theme.textPrimary) : "#9A3412")
        : isSubtotal
          ? theme.textPrimary
          : theme.panelBackground,
      "stroke-width": isNeg || isSubtotal ? 1.2 : 0.8,
      "stroke-dasharray": isNeg ? "3,1.5" : undefined
    });

    const isDelta = step.kind === "delta";
    const mainVal = isDelta ? step.delta : step.value;
    const pctRef = step.kind === "delta" ? step.pctVsPrior : step.pctVsBaseline;

    attachMarkInteractivity(rect, {
      rowIndex: row.rowIndex,
      ariaLabel: `${step.label} (${step.kind}): ${isDelta && mainVal > 0 ? "+" : ""}${formatVal(mainVal)}`,
      selectionId: row.selectionId,
      tooltip: {
        items: [
          { displayName: "Step", value: step.label },
          { displayName: "Type", value: step.kind },
          { displayName: isDelta ? "Delta" : "Value", value: `${isDelta && mainVal > 0 ? "+" : ""}${formatVal(mainVal)}` },
          { displayName: "Running Total", value: formatVal(step.runningTotal) },
          ...(pctRef !== null
            ? [{ displayName: isDelta ? "% vs Prior" : "% vs Baseline", value: `${pctRef > 0 ? "+" : ""}${formatNum(pctRef * 100, 1)}%` }]
            : [])
        ],
        selectionId: row.selectionId
      },
      callbacks,
      theme,
      highContrast,
      baseOpacity: 0.92
    });

    clipped.appendChild(rect);
    markCount++;

    // Value + optional % variance labels
    if (bw >= 14) {
      const valStr = `${isDelta && mainVal > 0 ? "+" : ""}${formatVal(mainVal)}`;
      const placeBelow = isNeg || (!isDelta && mainVal < 0);
      const valY = placeBelow
        ? Math.min(panelRect.y + panelRect.height - 4, topY + barH + labelFontSize + 2)
        : Math.max(panelRect.y + labelFontSize + 2, topY - 4);
      const cx = bx + bw * 0.5;

      panelGroup.appendChild(
        elSvg(
          "text",
          {
            class: "ggbi-ibcs-value-label",
            x: safeNum(cx),
            y: safeNum(valY),
            fill: isNeg ? colors.negative : step.polarity === "positive" ? colors.positive : theme.textPrimary,
            "font-family": theme.fontFamily,
            "font-size": labelFontSize,
            "font-weight": isDelta ? "600" : "700",
            "text-anchor": "middle"
          },
          truncateLabel(valStr, Math.max(4, Math.floor((bw + 10) / (labelFontSize * 0.56))))
        )
      );
      visibleLabelCount++;

      if (showPct && pctRef !== null && bw >= 24 && step.kind !== "start") {
        const pctStr = `${pctRef > 0 ? "+" : ""}${formatNum(pctRef * 100, 1)}%`;
        const pctY = placeBelow
          ? Math.min(panelRect.y + panelRect.height - 1, valY + labelFontSize + 1)
          : Math.max(panelRect.y + labelFontSize * 2 + 1, valY - labelFontSize - 1);
        panelGroup.appendChild(
          elSvg(
            "text",
            {
              class: "ggbi-ibcs-pct-label",
              x: safeNum(cx),
              y: safeNum(pctY),
              fill: theme.textSecondary,
              "font-family": theme.fontFamily,
              "font-size": Math.max(7, labelFontSize - 1),
              "text-anchor": "middle"
            },
            pctStr
          )
        );
      }
    } else if (spec.styling?.showDataLabels) {
      const valStr = `${isDelta && mainVal > 0 ? "+" : ""}${formatVal(mainVal)}`;
      const placeBelow = isNeg || (!isDelta && mainVal < 0);
      fallbackLabelItems.push({
        x: bx + bw * 0.5,
        y: placeBelow ? topY + barH : topY,
        value: valStr,
        offsetY: placeBelow ? 10 : -6
      });
    }
  }

  panelGroup.appendChild(clipped);

  if (fallbackLabelItems.length > 0) {
    visibleLabelCount += drawValueDataLabels(
      panelGroup,
      fallbackLabelItems,
      panelRect,
      theme,
      spec.styling,
      highContrast
    );
  }

  drawCustomReferenceLines(
    panelGroup,
    panelRect,
    theme,
    spec.styling,
    { yScale: (v) => yScale.scale(v) },
    highContrast
  );

  // Reconciliation & Net Delta summary badge
  const netStr = `${result.totalDelta >= 0 ? "+" : ""}${formatVal(result.totalDelta)}`;
  const badgeText = isCompact
    ? `Δ ${netStr}`
    : `Net Δ: ${netStr}  •  ${result.reconciled ? "✓ Reconciled" : `⚠ Diff ${formatVal(result.reconciliationDiff)}`}`;
  const badgeFont = isCompact ? 8 : 9;
  const badgeW = Math.min(panelRect.width - 8, badgeText.length * badgeFont * 0.56 + 12);
  const badgeX = panelRect.x + panelRect.width - badgeW - 4;
  const badgeY = panelRect.y + 4;

  const badge = elSvg("g", { class: "ggbi-ibcs-badge" });
  badge.appendChild(
    elSvg("rect", {
      x: safeNum(badgeX),
      y: safeNum(badgeY),
      width: Math.max(0, safeNum(badgeW)),
      height: isCompact ? 15 : 18,
      rx: 3,
      fill: theme.panelBackground,
      stroke: result.reconciled ? theme.axisLine : colors.negative,
      "stroke-width": 0.9,
      opacity: 0.92
    })
  );
  badge.appendChild(
    elSvg(
      "text",
      {
        x: safeNum(badgeX + badgeW - 6),
        y: safeNum(badgeY + (isCompact ? 10.5 : 12.5)),
        fill: theme.textPrimary,
        "font-family": theme.fontFamily,
        "font-size": badgeFont,
        "font-weight": "600",
        "text-anchor": "end"
      },
      badgeText
    )
  );
  panelGroup.appendChild(badge);

  return { renderMode: "svg", markCount, visibleLabelCount };
}
