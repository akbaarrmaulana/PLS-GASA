/**
 * Menyelesaikan Linear Sum Assignment Problem (algoritma Hungarian / Kuhn-Munkres O(K^3)).
 * Mengembalikan array assignment[row] = col yang meminimalkan total biaya.
 */
export function solveLinearSumAssignment(costMatrix: number[][]): number[] {
  const n = costMatrix.length;
  if (n === 0) return [];
  const m = costMatrix[0].length;
  const dim = Math.max(n, m);

  // Pad matriks menjadi persegi dim x dim dengan 1-based indexing
  const u = new Array<number>(dim + 1).fill(0);
  const v = new Array<number>(dim + 1).fill(0);
  const p = new Array<number>(dim + 1).fill(0);
  const way = new Array<number>(dim + 1).fill(0);

  for (let i = 1; i <= dim; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(dim + 1).fill(Number.POSITIVE_INFINITY);
    const used = new Array<boolean>(dim + 1).fill(false);

    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Number.POSITIVE_INFINITY;
      let j1 = 0;

      for (let j = 1; j <= dim; j++) {
        if (used[j]) continue;
        const costVal = i0 <= n && j <= m ? costMatrix[i0 - 1][j - 1] : 0;
        const cur = costVal - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }

      for (let j = 0; j <= dim; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);

    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0 !== 0);
  }

  const assignment = new Array<number>(n).fill(0);
  for (let j = 1; j <= dim; j++) {
    if (p[j] >= 1 && p[j] <= n) {
      assignment[p[j] - 1] = j - 1;
    }
  }
  return assignment;
}

/**
 * Menyelaraskan label segmen `targetLabels` terhadap `refLabels` menggunakan
 * Hungarian Algorithm agar meminimalkan label switching antar segmen.
 * Mengembalikan partisi yang sudah disejajarkan serta peta mapping[oldLabel] = refLabel.
 */
export function alignPartitionLabels(
  refLabels: number[],
  targetLabels: number[],
  k: number,
): { aligned: number[]; mapping: number[] } {
  const n = Math.min(refLabels.length, targetLabels.length);
  const contingency: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));

  for (let i = 0; i < n; i++) {
    const oldL = targetLabels[i];
    const refL = refLabels[i];
    if (oldL >= 0 && oldL < k && refL >= 0 && refL < k) {
      contingency[oldL][refL]++;
    }
  }

  // Konversi menjadi minimasi biaya: cost = -overlap
  const cost = contingency.map((row) => row.map((cnt) => -cnt));
  const mapping = solveLinearSumAssignment(cost);
  const aligned = targetLabels.map((lbl) => (lbl >= 0 && lbl < k ? mapping[lbl] : lbl));

  return { aligned, mapping };
}
