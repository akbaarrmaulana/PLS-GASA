import { SeededRandom } from './prng';

function sqEuclidean(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return s;
}

/**
 * Algoritma K-Means++ deterministik untuk pre-screening dan pembanding partisi.
 * Melakukan `nInit` kali inisialisasi dan memilih hasil dengan WCSS terkecil.
 */
export function kMeansClustering(
  features: number[][],
  k: number,
  seed = 42,
  maxIter = 50,
  nInit = 5,
): number[] {
  const n = features.length;
  if (n === 0) return [];
  if (k <= 1 || n <= k) {
    return Array.from({ length: n }, (_, i) => i % Math.max(1, k));
  }

  const dim = features[0].length;
  const rng = new SeededRandom(seed);
  let bestLabels = new Array<number>(n).fill(0);
  let bestInertia = Number.POSITIVE_INFINITY;

  for (let init = 0; init < nInit; init++) {
    // K-Means++ seeding
    const centroids: number[][] = [features[rng.int(0, n)].slice()];
    while (centroids.length < k) {
      const dists = features.map((pt) => {
        let minD = Number.POSITIVE_INFINITY;
        for (const c of centroids) {
          const d = sqEuclidean(pt, c);
          if (d < minD) minD = d;
        }
        return minD;
      });
      const totalD = dists.reduce((s, d) => s + d, 0);
      if (totalD <= 1e-12) {
        centroids.push(features[rng.int(0, n)].slice());
        continue;
      }
      let target = rng.next() * totalD;
      let chosen = 0;
      for (let i = 0; i < n; i++) {
        target -= dists[i];
        if (target <= 0) {
          chosen = i;
          break;
        }
      }
      centroids.push(features[chosen].slice());
    }

    const labels = new Array<number>(n).fill(0);
    for (let iter = 0; iter < maxIter; iter++) {
      let changed = false;
      for (let i = 0; i < n; i++) {
        let bestC = 0;
        let minD = Number.POSITIVE_INFINITY;
        for (let c = 0; c < k; c++) {
          const d = sqEuclidean(features[i], centroids[c]);
          if (d < minD) {
            minD = d;
            bestC = c;
          }
        }
        if (labels[i] !== bestC) {
          labels[i] = bestC;
          changed = true;
        }
      }

      const sums = Array.from({ length: k }, () => new Array<number>(dim).fill(0));
      const counts = new Array<number>(k).fill(0);
      for (let i = 0; i < n; i++) {
        const g = labels[i];
        counts[g]++;
        for (let d = 0; d < dim; d++) sums[g][d] += features[i][d];
      }

      // Guard bila ada klaster kosong: ambil titik terjauh dari centroidnya
      for (let c = 0; c < k; c++) {
        if (counts[c] === 0) {
          let farIdx = 0;
          let farDist = -1;
          for (let i = 0; i < n; i++) {
            const g = labels[i];
            if (counts[g] <= 1) continue;
            const d = sqEuclidean(features[i], centroids[g]);
            if (d > farDist) {
              farDist = d;
              farIdx = i;
            }
          }
          const oldG = labels[farIdx];
          counts[oldG]--;
          for (let d = 0; d < dim; d++) sums[oldG][d] -= features[farIdx][d];
          labels[farIdx] = c;
          counts[c] = 1;
          for (let d = 0; d < dim; d++) sums[c][d] = features[farIdx][d];
          changed = true;
        }
      }

      for (let c = 0; c < k; c++) {
        const cnt = Math.max(1, counts[c]);
        for (let d = 0; d < dim; d++) centroids[c][d] = sums[c][d] / cnt;
      }

      if (!changed) break;
    }

    let inertia = 0;
    for (let i = 0; i < n; i++) {
      inertia += sqEuclidean(features[i], centroids[labels[i]]);
    }
    if (inertia < bestInertia) {
      bestInertia = inertia;
      bestLabels = labels;
    }
  }

  return bestLabels;
}

/**
 * Hierarchical Agglomerative Clustering dengan metode linkage Ward (Lance-Williams).
 */
export function wardClustering(features: number[][], k: number): number[] {
  const n = features.length;
  if (n === 0) return [];
  if (k <= 1) return new Array<number>(n).fill(0);
  if (k >= n) return Array.from({ length: n }, (_, i) => i);

  // Jarak Ward kuadrat awal antar singleton: (1*1)/(1+1) * ||xi - xj||^2 = 0.5 * sqDist
  const dist: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const d = 0.5 * sqEuclidean(features[i], features[j]);
      dist[i][j] = d;
      dist[j][i] = d;
    }
  }

  const active = new Array<boolean>(n).fill(true);
  const sizes = new Array<number>(n).fill(1);
  const members: number[][] = Array.from({ length: n }, (_, i) => [i]);
  let activeCount = n;

  while (activeCount > k) {
    let bestA = -1;
    let bestB = -1;
    let minD = Number.POSITIVE_INFINITY;

    for (let i = 0; i < n; i++) {
      if (!active[i]) continue;
      for (let j = i + 1; j < n; j++) {
        if (!active[j]) continue;
        if (dist[i][j] < minD) {
          minD = dist[i][j];
          bestA = i;
          bestB = j;
        }
      }
    }

    if (bestA === -1 || bestB === -1) break;

    const nA = sizes[bestA];
    const nB = sizes[bestB];
    const dAB = dist[bestA][bestB];

    // Update jarak menggunakan rekurensi Lance-Williams untuk Ward linkage
    for (let c = 0; c < n; c++) {
      if (!active[c] || c === bestA || c === bestB) continue;
      const nC = sizes[c];
      const newD =
        ((nA + nC) * dist[bestA][c] + (nB + nC) * dist[bestB][c] - nC * dAB) /
        (nA + nB + nC);
      dist[bestA][c] = newD;
      dist[c][bestA] = newD;
    }

    sizes[bestA] = nA + nB;
    members[bestA].push(...members[bestB]);
    active[bestB] = false;
    activeCount--;
  }

  const labels = new Array<number>(n).fill(0);
  let clusterId = 0;
  for (let i = 0; i < n; i++) {
    if (!active[i]) continue;
    for (const idx of members[i]) {
      labels[idx] = clusterId;
    }
    clusterId++;
  }
  return labels;
}

/**
 * Menghitung rata-rata Silhouette Score pada rentang [-1, 1].
 */
export function computeSilhouette(features: number[][], labels: number[], k: number): number {
  const n = features.length;
  if (k <= 1 || n <= k) return 0;

  const groups: number[][] = Array.from({ length: k }, () => []);
  for (let i = 0; i < n; i++) {
    if (labels[i] >= 0 && labels[i] < k) groups[labels[i]].push(i);
  }
  if (groups.some((g) => g.length === 0)) return 0;

  let silSum = 0;
  for (let i = 0; i < n; i++) {
    const gOwn = labels[i];
    const ownMembers = groups[gOwn];
    if (ownMembers.length <= 1) continue;

    let sumA = 0;
    for (const j of ownMembers) {
      if (j === i) continue;
      sumA += Math.sqrt(sqEuclidean(features[i], features[j]));
    }
    const a = sumA / (ownMembers.length - 1);

    let b = Number.POSITIVE_INFINITY;
    for (let g = 0; g < k; g++) {
      if (g === gOwn) continue;
      let sumD = 0;
      for (const j of groups[g]) {
        sumD += Math.sqrt(sqEuclidean(features[i], features[j]));
      }
      const avgD = sumD / groups[g].length;
      if (avgD < b) b = avgD;
    }

    const denom = Math.max(a, b);
    silSum += denom > 1e-12 ? (b - a) / denom : 0;
  }

  return silSum / n;
}

/**
 * Menghitung Variance Ratio Criterion (Caliński–Harabasz Index / VRC).
 */
export function computeCalinskiHarabasz(
  features: number[][],
  labels: number[],
  k: number,
): number {
  const n = features.length;
  if (k <= 1 || n <= k) return 0;
  const dim = features[0].length;

  const globalMean = new Array<number>(dim).fill(0);
  for (let i = 0; i < n; i++) {
    for (let d = 0; d < dim; d++) globalMean[d] += features[i][d];
  }
  for (let d = 0; d < dim; d++) globalMean[d] /= n;

  const clusterMeans = Array.from({ length: k }, () => new Array<number>(dim).fill(0));
  const counts = new Array<number>(k).fill(0);
  for (let i = 0; i < n; i++) {
    const g = labels[i];
    counts[g]++;
    for (let d = 0; d < dim; d++) clusterMeans[g][d] += features[i][d];
  }
  for (let g = 0; g < k; g++) {
    const cnt = Math.max(1, counts[g]);
    for (let d = 0; d < dim; d++) clusterMeans[g][d] /= cnt;
  }

  let bgss = 0;
  for (let g = 0; g < k; g++) {
    bgss += counts[g] * sqEuclidean(clusterMeans[g], globalMean);
  }

  let wgss = 0;
  for (let i = 0; i < n; i++) {
    wgss += sqEuclidean(features[i], clusterMeans[labels[i]]);
  }

  if (wgss <= 1e-12) return 0;
  return (bgss / (k - 1)) / (wgss / (n - k));
}
