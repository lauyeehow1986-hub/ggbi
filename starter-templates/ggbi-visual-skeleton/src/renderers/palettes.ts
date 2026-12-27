import { interpolateCividis, interpolateViridis, interpolateRdBu } from "d3-scale-chromatic";
import { GGPaletteName } from "../core/grammarTypes";

const DISCRETE_TABLES: Record<string, string[]> = {
  okabe_ito: ["#0072B2", "#E69F00", "#009E73", "#D55E00", "#CC79A7", "#56B4E9", "#F0E442", "#000000"],
  npg: ["#E64B35", "#4DBBD5", "#00A087", "#3C5488", "#F39B7F", "#8491B4", "#91D1C2", "#DC0000", "#7E6148", "#B09C85"],
  lancet: ["#00468B", "#ED0000", "#42B540", "#0099B4", "#925E9F", "#FDAF91", "#AD002A", "#ADB6B6", "#1B1919"],
  nejm: ["#BC3C29", "#0072B5", "#E18727", "#20854E", "#7876B1", "#6F99AD", "#FFDC91", "#EE4C97"],
  jama: ["#374E55", "#DF8F44", "#00A1D5", "#B24745", "#79AF97", "#6A6599", "#80796B"],
  jco: ["#0073C2", "#EFC000", "#868686", "#CD534C", "#7AA6DC", "#003C67", "#8F7700", "#3B3B3B", "#A73030", "#4A6990"]
};

export function resolveColorScale(palette: GGPaletteName, groups: string[], isHighContrast: boolean, hcForeground: string): (key: string) => string {
  if (isHighContrast) {
    return () => hcForeground;
  }
  const table = DISCRETE_TABLES[palette];
  if (table) {
    const map = new Map<string, string>();
    groups.forEach((g, idx) => map.set(g, table[idx % table.length]));
    return (k: string) => map.get(k) ?? table[0];
  }
  const interp = palette === "viridis" ? interpolateViridis : palette === "rdbu" ? interpolateRdBu : interpolateCividis;
  const denom = Math.max(groups.length - 1, 1);
  const map = new Map<string, string>();
  groups.forEach((g, idx) => map.set(g, interp(0.15 + 0.7 * (idx / denom))));
  return (k: string) => map.get(k) ?? interp(0.5);
}
