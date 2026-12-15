/**
 * Generator bilangan acak deterministik (Mulberry32) agar seluruh simulasi,
 * inisialisasi, GA, dan SA bersifat reproducible sesuai random seed.
 */
export class SeededRandom {
  private state: number;

  constructor(seed = 42) {
    this.state = seed >>> 0;
  }

  /** Menghasilkan bilangan acak seragam pada [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Integer acak pada [min, maxExclusive). */
  int(min: number, maxExclusive: number): number {
    return min + Math.floor(this.next() * (maxExclusive - min));
  }

  /** Sampel Normal Baku N(0, 1) melalui transformasi Box-Muller. */
  randn(): number {
    let u1 = 0;
    while (u1 <= 1e-12) {
      u1 = this.next();
    }
    const u2 = this.next();
    return Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
  }

  /** Mengacak urutan array secara in-place (Fisher-Yates). */
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = this.int(0, i + 1);
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /** Mengambil k elemen acak tanpa pengembalian. */
  sampleWithoutReplacement(n: number, k: number): number[] {
    const indices = Array.from({ length: n }, (_, i) => i);
    const count = Math.min(n, k);
    for (let i = 0; i < count; i++) {
      const j = this.int(i, n);
      const tmp = indices[i];
      indices[i] = indices[j];
      indices[j] = tmp;
    }
    return indices.slice(0, count);
  }
}
