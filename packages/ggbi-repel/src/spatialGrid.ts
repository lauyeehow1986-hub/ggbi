/**
 * CSP-safe, zero-allocation 2D Spatial Hash Grid backed by flat Int32Arrays
 * and a reusable stamp array for deterministic deduplicated broad-phase queries.
 */
export class SpatialHashGrid {
  private readonly invCellSize: number;
  private readonly tableMask: number;
  private readonly head: Int32Array;
  private readonly usedHeads: number[] = [];
  private next: Int32Array;
  private items: Int32Array;
  private count = 0;

  constructor(cellSize: number, tableSize = 4096, initialCapacity = 1024) {
    const safeCell = Math.max(16, cellSize);
    this.invCellSize = 1 / safeCell;
    // Ensure power-of-two table size for bitmask hashing
    let size = 64;
    while (size < tableSize) size <<= 1;
    this.tableMask = size - 1;
    this.head = new Int32Array(size);
    this.head.fill(-1);
    const cap = Math.max(64, initialCapacity);
    this.next = new Int32Array(cap);
    this.items = new Int32Array(cap);
  }

  public clear(): void {
    const head = this.head;
    const used = this.usedHeads;
    for (let i = 0; i < used.length; i++) {
      head[used[i]] = -1;
    }
    used.length = 0;
    this.count = 0;
  }

  private grow(): void {
    const newCap = this.items.length * 2;
    const nextBuf = new Int32Array(newCap);
    nextBuf.set(this.next);
    this.next = nextBuf;

    const itemBuf = new Int32Array(newCap);
    itemBuf.set(this.items);
    this.items = itemBuf;
  }

  private bucket(gx: number, gy: number): number {
    return ((Math.imul(gx, 73856093) ^ Math.imul(gy, 19349663)) >>> 0) & this.tableMask;
  }

  public insert(
    idx: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ): void {
    const inv = this.invCellSize;
    const x0 = Math.floor(minX * inv);
    const x1 = Math.floor(maxX * inv);
    const y0 = Math.floor(minY * inv);
    const y1 = Math.floor(maxY * inv);
    const head = this.head;
    const used = this.usedHeads;

    for (let gx = x0; gx <= x1; gx++) {
      for (let gy = y0; gy <= y1; gy++) {
        if (this.count >= this.items.length) this.grow();
        const b = this.bucket(gx, gy);
        const prev = head[b];
        if (prev === -1) used.push(b);
        const node = this.count++;
        this.items[node] = idx;
        this.next[node] = prev;
        head[b] = node;
      }
    }
  }

  public query(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    stamp: Int32Array,
    stampId: number,
    out: number[]
  ): void {
    out.length = 0;
    const inv = this.invCellSize;
    const x0 = Math.floor(minX * inv);
    const x1 = Math.floor(maxX * inv);
    const y0 = Math.floor(minY * inv);
    const y1 = Math.floor(maxY * inv);
    const head = this.head;
    const next = this.next;
    const items = this.items;

    for (let gx = x0; gx <= x1; gx++) {
      for (let gy = y0; gy <= y1; gy++) {
        let node = head[this.bucket(gx, gy)];
        while (node !== -1) {
          const id = items[node];
          if (stamp[id] !== stampId) {
            stamp[id] = stampId;
            out.push(id);
          }
          node = next[node];
        }
      }
    }
  }
}
