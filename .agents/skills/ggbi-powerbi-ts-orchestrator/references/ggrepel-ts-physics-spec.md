# `ggrepel-ts` Physics & Collision Resolution Specification

Faithful pure-TypeScript engineering port of Kamil Slowikowski's `ggrepel` (`src/repel_boxes.cpp`) adapted for Power BI's strict CSP iframe sandbox.

## 1. Coordinate Space & Inputs
All physics execute in **panel pixel coordinates** normalized by `scale = Math.max(panelWidth, panelHeight)` so tuning constants (`force`, `forcePull`) behave identically at `300×200` and `1920×1080`:
- Anchor point: $(x_i^0, y_i^0)$ with `pointRadius` $r_i$ and `pointPadding` $p_p$.
- Label bounding box: width $w_i$, height $h_i$ (measured via offscreen Canvas2D `measureText` or SVG `getBBox` cache), expanded by `boxPadding` $p_b$:
  $$B_i = [c_{x,i} - \tfrac{w_i}{2} - p_b,\; c_{x,i} + \tfrac{w_i}{2} + p_b] \times [c_{y,i} - \tfrac{h_i}{2} - p_b,\; c_{y,i} + \tfrac{h_i}{2} + p_b]$$
- Initial center: $(c_{x,i}, c_{y,i}) = (x_i^0 + \text{nudge}_x, y_i^0 + \text{nudge}_y)$ plus tiny deterministic Mulberry32 jitter ($\pm 0.5\text{ px}$) when two anchors coincide.

## 2. Deterministic PRNG (Mulberry32)
```ts
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
```

## 3. CSP-Safe 2D Spatial Hash Grid
To avoid $O(N^2)$ overlap checks AND avoid any `eval`/`new Function` CSP violations:
- Choose cell size $s = \max(32,\; \text{median}(\max(w_i, h_i)) + 2 p_b)$.
- Each iteration, clear integer cell buckets and insert each box $B_i$ into cells $[\lfloor x_{1,i}/s \rfloor \dots \lfloor x_{2,i}/s \rfloor] \times [\lfloor y_{1,i}/s \rfloor \dots \lfloor y_{2,i}/s \rfloor]$.
- Query candidate colliding neighbors in $O(1)$ amortized time per box.

## 4. Force Equations per Iteration $t$
1. **Box–Box Repulsion** (whenever AABB $B_i \cap B_j \neq \emptyset$):
   - Displacement $\mathbf{d} = \mathbf{c}_i - \mathbf{c}_j$. If $\|\mathbf{d}\| < 10^{-3}$, inject deterministic unit direction from Mulberry32.
   - Overlap extents: $o_x = \min(x_{2,i}, x_{2,j}) - \max(x_{1,i}, x_{1,j})$, $o_y = \min(y_{2,i}, y_{2,j}) - \max(y_{1,i}, y_{1,j})$.
   - Push proportional to overlap along minimum-penetration / center axis:
     $$\mathbf{f}_{ij} = \text{force} \cdot \frac{\mathbf{d}}{\|\mathbf{d}\| + \varepsilon} \cdot (1 + \sqrt{o_x o_y} / \text{scale})$$
   - Apply $+\mathbf{f}_{ij}$ to $i$ and $-\mathbf{f}_{ij}$ to $j$ (respecting `direction`: zero out $f_x$ if `direction === "y"`, or $f_y$ if `direction === "x"`).
2. **Box–Point Repulsion** (for every plotted point $k$ whose padded circle/box $[x_k^0 - R_k, x_k^0 + R_k] \times [y_k^0 - R_k, y_k^0 + R_k]$ intersects $B_i$, where $R_k = r_k + p_p$):
   - Apply one-sided repulsion pushing box $i$ away from fixed point $k$ at $1.5 \times \text{force}$.
3. **Hookean Spring Attraction (`forcePull`)**:
   - When box $i$ has **zero current overlaps** (or gently scaled by `0.15` when overlapping so labels don't fly off-screen):
     $$\mathbf{f}_{\text{pull}, i} = -\text{forcePull} \cdot k_{\text{spring}} \cdot (\mathbf{c}_i - \mathbf{a}_i)$$
4. **Damped Integration & Wall-Clock Guard**:
   - $\mathbf{v}_i \leftarrow \gamma \mathbf{v}_i + \alpha_t \mathbf{f}_i$ ($\gamma = 0.7$, cooling schedule $\alpha_t$ tapering over `maxIter`).
   - Clamp $\mathbf{c}_i$ strictly inside `[panel.left + w_i/2, panel.right - w_i/2] × [panel.top + h_i/2, panel.bottom - h_i/2]`.
   - Terminate immediately when `overlaps === 0 && maxSpeed < 0.05`, OR `iter >= maxIter`, OR `elapsedMs >= maxTimeMs`.

## 5. `maxOverlaps` Pruning & Exact Ray–AABB Segment Clipping
- Count final overlapping boxes + points per label.
- If `overlapCount > maxOverlaps`, iteratively hide the lowest-priority (`labelPriority` ascending) offending label and re-count until all visible labels satisfy `overlapCount <= maxOverlaps`.
- **Segment Clipping**:
  - Cast ray from box center $\mathbf{c}_i$ toward anchor $\mathbf{a}_i$: intersect with padded box $B_i$ to get exact start point $\mathbf{s}_1$.
  - Move from $\mathbf{a}_i$ toward $\mathbf{s}_1$ by `pointRadius + pointPadding` to get exact end point $\mathbf{s}_2$.
  - Draw segment only if $\|\mathbf{s}_2 - \mathbf{s}_1\| \ge \text{minSegmentLength}$.
