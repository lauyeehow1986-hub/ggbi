/**
 * Deterministic Largest-Triangle-Three-Buckets (LTTB) downsampling (Steinarsson 2013).
 * Pure TypeScript, zero allocations beyond output & index tracking, zero network, zero Math.random().
 */

export function lttbDownsample<T>(
  points: readonly T[],
  getX: (p: T) => number,
  getY: (p: T) => number,
  threshold: number
): T[] {
  const maxPoints = Math.floor(threshold);
  if (points.length === 0) {
    return [];
  }
  const finite: Array<{ item: T; x: number; y: number }> = [];
  for (let i = 0; i < points.length; i++) {
    const item = points[i];
    const x = getX(item);
    const y = getY(item);
    if (Number.isFinite(x) && Number.isFinite(y)) {
      finite.push({ item, x, y });
    }
  }
  const n = finite.length;
  if (n === 0) {
    return [];
  }
  if (!Number.isFinite(maxPoints) || maxPoints <= 0 || n <= maxPoints) {
    return finite.map((p) => p.item);
  }
  if (maxPoints === 1) {
    return [finite[0].item];
  }
  if (maxPoints === 2) {
    return [finite[0].item, finite[n - 1].item];
  }

  const sampled: T[] = [];
  sampled.push(finite[0].item);

  const bucketSize = (n - 2) / (maxPoints - 2);
  let prevIndex = 0;

  for (let i = 0; i < maxPoints - 2; i++) {
    const avgRangeStart = Math.floor((i + 1) * bucketSize) + 1;
    const avgRangeEnd = Math.min(n, Math.floor((i + 2) * bucketSize) + 1);
    const avgRangeLength = Math.max(1, avgRangeEnd - avgRangeStart);

    let avgX = 0;
    let avgY = 0;
    for (let j = avgRangeStart; j < avgRangeEnd; j++) {
      avgX += finite[j].x;
      avgY += finite[j].y;
    }
    avgX /= avgRangeLength;
    avgY /= avgRangeLength;

    const rangeOffs = Math.floor(i * bucketSize) + 1;
    const rangeTo = Math.min(n - 1, Math.floor((i + 1) * bucketSize) + 1);

    const pointAX = finite[prevIndex].x;
    const pointAY = finite[prevIndex].y;

    let maxArea = -1;
    let nextIndex = rangeOffs;
    for (let j = rangeOffs; j < rangeTo; j++) {
      const area =
        Math.abs((pointAX - avgX) * (finite[j].y - pointAY) - (pointAX - finite[j].x) * (avgY - pointAY)) * 0.5;
      if (area > maxArea) {
        maxArea = area;
        nextIndex = j;
      }
    }

    sampled.push(finite[nextIndex].item);
    prevIndex = nextIndex;
  }

  sampled.push(finite[n - 1].item);
  return sampled;
}
