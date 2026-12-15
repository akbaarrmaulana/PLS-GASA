/**
 * Utilitas aljabar matriks murni dan uji statistika dasar (tanpa dependensi eksternal).
 * Menggunakan pembagi (n - 1) [ddof = 1] agar selaras dengan R (scale/sd/cov) dan seminr.
 */

export function mean(vec: number[]): number {
  if (vec.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < vec.length; i++) s += vec[i];
  return s / vec.length;
}

export function stdSample(vec: number[]): number {
  const n = vec.length;
  if (n <= 1) return 0;
  const m = mean(vec);
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const d = vec[i] - m;
    ss += d * d;
  }
  return Math.sqrt(ss / (n - 1));
}

/** Standardisasi satu vektor dengan ddof = 1. */
export function standardizeVector(vec: number[]): number[] {
  const m = mean(vec);
  const sd = stdSample(vec);
  const denom = sd > 1e-12 ? sd : 1.0;
  return vec.map((v) => (v - m) / denom);
}

/** Standardisasi setiap kolom matriks (N x P) dengan ddof = 1. */
export function standardizeColumns(mat: number[][]): number[][] {
  const n = mat.length;
  if (n === 0) return [];
  const p = mat[0].length;
  const out: number[][] = Array.from({ length: n }, () => new Array(p).fill(0));

  for (let j = 0; j < p; j++) {
    let sum = 0;
    for (let i = 0; i < n; i++) sum += mat[i][j];
    const m = sum / n;

    let ss = 0;
    for (let i = 0; i < n; i++) {
      const d = mat[i][j] - m;
      ss += d * d;
    }
    const sd = n > 1 ? Math.sqrt(ss / (n - 1)) : 0;
    const denom = sd > 1e-12 ? sd : 1.0;

    for (let i = 0; i < n; i++) {
      out[i][j] = (mat[i][j] - m) / denom;
    }
  }
  return out;
}

/** Mengambil sub-matriks kolom sesuai daftar indeks. */
export function sliceCols(mat: number[][], colIndices: number[]): number[][] {
  return mat.map((row) => colIndices.map((j) => row[j]));
}

/** Perkalian matriks X * w (N x K dikali vektor K -> vektor N). */
export function matVecMul(X: number[][], w: number[]): number[] {
  const n = X.length;
  const k = w.length;
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    const row = X[i];
    for (let j = 0; j < k; j++) s += row[j] * w[j];
    out[i] = s;
  }
  return out;
}

/** Perkalian X^T * v (matriks N x K ditranspose dikali vektor N -> vektor K). */
export function matTVecMul(X: number[][], v: number[]): number[] {
  const n = X.length;
  const k = n > 0 ? X[0].length : 0;
  const out = new Array<number>(k).fill(0);
  for (let i = 0; i < n; i++) {
    const vi = v[i];
    const row = X[i];
    for (let j = 0; j < k; j++) {
      out[j] += row[j] * vi;
    }
  }
  return out;
}

/** Menghitung X^T * X (ukuran K x K). */
export function gramMatrix(X: number[][]): number[][] {
  const n = X.length;
  const k = n > 0 ? X[0].length : 0;
  const G: number[][] = Array.from({ length: k }, () => new Array(k).fill(0));
  for (let i = 0; i < n; i++) {
    const row = X[i];
    for (let a = 0; a < k; a++) {
      const ra = row[a];
      for (let b = a; b < k; b++) {
        G[a][b] += ra * row[b];
      }
    }
  }
  for (let a = 0; a < k; a++) {
    for (let b = 0; b < a; b++) {
      G[a][b] = G[b][a];
    }
  }
  return G;
}

/**
 * Menyelesaikan sistem linear A * x = b menggunakan eliminasi Gauss
 * dengan partial pivoting serta ridge guard kecil bila matriks hampir singular.
 */
export function solveLinear(A: number[][], b: number[], ridge = 1e-8): number[] {
  const k = b.length;
  if (k === 0) return [];
  const M: number[][] = A.map((row, i) => {
    const r = row.slice();
    r[i] += ridge;
    r.push(b[i]);
    return r;
  });

  for (let col = 0; col < k; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let row = col + 1; row < k; row++) {
      const val = Math.abs(M[row][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = row;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const diag = Math.abs(M[col][col]) < 1e-12 ? (M[col][col] >= 0 ? 1e-12 : -1e-12) : M[col][col];
    for (let j = col; j <= k; j++) M[col][j] /= diag;

    for (let row = 0; row < k; row++) {
      if (row === col) continue;
      const factor = M[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= k; j++) {
        M[row][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[k]);
}

/** Regresi OLS untuk y terhadap X (dengan opsi ridge kecil). */
export function olsSolve(X: number[][], y: number[], ridge = 1e-8): number[] {
  const XtX = gramMatrix(X);
  const Xty = matTVecMul(X, y);
  return solveLinear(XtX, Xty, ridge);
}

/**
 * Menghitung Variance Inflation Factor (VIF) untuk setiap indikator dalam satu blok
 * (standar evaluasi kolinearitas konstruk formatif / Mode B).
 */
export function computeBlockVIF(Xb: number[][]): number[] {
  const n = Xb.length;
  const k = n > 0 ? Xb[0].length : 0;
  if (k <= 1) return new Array(k).fill(1.0);

  const vifs: number[] = [];
  for (let j = 0; j < k; j++) {
    const otherCols: number[] = [];
    for (let c = 0; c < k; c++) if (c !== j) otherCols.push(c);
    const X_other = sliceCols(Xb, otherCols);
    const y_j = Xb.map((r) => r[j]);
    const beta = olsSolve(X_other, y_j, 1e-8);
    const yHat = matVecMul(X_other, beta);
    let rss = 0;
    let tss = 0;
    const my = mean(y_j);
    for (let i = 0; i < n; i++) {
      const e = y_j[i] - yHat[i];
      const d = y_j[i] - my;
      rss += e * e;
      tss += d * d;
    }
    const r2 = tss > 1e-12 ? Math.max(0, 1 - rss / tss) : 0;
    vifs.push(r2 < 0.999999 ? 1 / (1 - r2) : 1e6);
  }
  return vifs;
}

/** Korelasi Pearson sampel (ddof = 1) antara dua vektor. */
export function pearsonCorr(a: number[], b: number[]): number {
  const n = a.length;
  if (n <= 1) return 0;
  const ma = mean(a);
  const mb = mean(b);
  let num = 0;
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i] - ma;
    const db = b[i] - mb;
    num += da * db;
    sa += da * da;
    sb += db * db;
  }
  const denom = Math.sqrt(sa * sb);
  return denom > 1e-12 ? num / denom : 0;
}

/** Skewness sampel tak bias (Fisher-Pearson). */
export function skewness(x: number[]): number {
  const n = x.length;
  if (n < 3) return 0;
  const m = mean(x);
  const sd = stdSample(x);
  if (sd < 1e-12) return 0;
  let m3 = 0;
  for (let i = 0; i < n; i++) {
    m3 += Math.pow((x[i] - m) / sd, 3);
  }
  return (n / ((n - 1) * (n - 2))) * m3;
}

/** Excess kurtosis sampel tak bias (normal = 0). */
export function excessKurtosis(x: number[]): number {
  const n = x.length;
  if (n < 4) return 0;
  const m = mean(x);
  const sd = stdSample(x);
  if (sd < 1e-12) return 0;
  let m4 = 0;
  for (let i = 0; i < n; i++) {
    m4 += Math.pow((x[i] - m) / sd, 4);
  }
  const term1 = (n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3));
  const term2 = (3 * (n - 1) * (n - 1)) / ((n - 2) * (n - 3));
  return term1 * m4 - term2;
}

/** Bimodality Coefficient: BC > 0.555 mengindikasikan distribusi bimodal/multimodal. */
export function bimodalityCoefficient(x: number[]): number {
  const n = x.length;
  if (n < 4) return 0;
  const g1 = skewness(x);
  const g2 = excessKurtosis(x);
  const denom = g2 + (3 * (n - 1) * (n - 1)) / ((n - 2) * (n - 3));
  return (g1 * g1 + 1) / Math.max(denom, 1e-12);
}

/** Uji normalitas Jarque-Bera (aproksimasi chi-square df = 2). */
export function jarqueBeraTest(x: number[]): { stat: number; pValue: number } {
  const n = x.length;
  if (n < 4) return { stat: 0, pValue: 1 };
  const m = mean(x);
  let m2 = 0;
  let m3 = 0;
  let m4 = 0;
  for (let i = 0; i < n; i++) {
    const d = x[i] - m;
    m2 += d * d;
    m3 += d * d * d;
    m4 += d * d * d * d;
  }
  m2 /= n;
  m3 /= n;
  m4 /= n;
  if (m2 < 1e-12) return { stat: 0, pValue: 1 };
  const s = m3 / Math.pow(m2, 1.5);
  const k = m4 / (m2 * m2) - 3;
  const jb = (n / 6) * (s * s + (k * k) / 4);
  return { stat: jb, pValue: Math.exp(-jb / 2) };
}

/** Uji heteroskedastisitas Breusch-Pagan (resid^2 terhadap [1, yHat, yHat^2], df=2). */
export function breuschPaganTest(resid: number[], yHat: number[]): { stat: number; pValue: number } {
  const n = resid.length;
  if (n < 5) return { stat: 0, pValue: 1 };
  const r2Sq = resid.map((r) => r * r);
  const Z = yHat.map((yh) => [1, yh, yh * yh]);
  const beta = olsSolve(Z, r2Sq, 1e-8);
  const pred = matVecMul(Z, beta);
  const mr = mean(r2Sq);
  let rss = 0;
  let tss = 0;
  for (let i = 0; i < n; i++) {
    rss += (r2Sq[i] - pred[i]) ** 2;
    tss += (r2Sq[i] - mr) ** 2;
  }
  const r2 = tss > 1e-12 ? Math.max(0, 1 - rss / tss) : 0;
  const stat = n * r2;
  return { stat, pValue: Math.exp(-stat / 2) };
}

/**
 * Uji heteroskedastisitas bergaya White pada prediktor struktural:
 * r_i^2 ~ [1, X_{i1..p}, X_{i1..p}^2] (df = 2p).
 * Peka terhadap heterogenitas slope antar segmen yang berpotongan di sekitar titik asal.
 */
export function whitePredictorTest(
  resid: number[],
  predictorRows: number[][],
): { stat: number; pValue: number } {
  const n = resid.length;
  const p = predictorRows[0]?.length ?? 0;
  const df = 2 * p;
  if (p === 0 || n <= df + 4) return { stat: 0, pValue: 1 };

  const r2Sq = resid.map((r) => r * r);
  const Z = predictorRows.map((row) => [1, ...row, ...row.map((v) => v * v)]);
  const beta = olsSolve(Z, r2Sq, 1e-8);
  const pred = matVecMul(Z, beta);
  const mr = mean(r2Sq);

  let rss = 0;
  let tss = 0;
  for (let i = 0; i < n; i++) {
    rss += (r2Sq[i] - pred[i]) ** 2;
    tss += (r2Sq[i] - mr) ** 2;
  }
  const r2 = tss > 1e-12 ? Math.max(0, 1 - rss / tss) : 0;
  const stat = n * r2;
  if (stat <= 0) return { stat: 0, pValue: 1 };

  if (df === 2) {
    return { stat, pValue: Math.max(0, Math.min(1, Math.exp(-stat / 2))) };
  }

  // Aproksimasi Wilson–Hilferty untuk ekor atas distribusi chi-square dengan derajat bebas df
  const factor = 2 / (9 * df);
  const z = (Math.pow(stat / df, 1 / 3) - (1 - factor)) / Math.sqrt(factor);
  const pValue = Math.max(0, Math.min(1, 1 - normalCdf(z)));
  return { stat, pValue };
}

/** Aproksimasi fungsi distribusi kumulatif Normal Baku Phi(z). */
export function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t) *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

/** Nilai-p dua sisi untuk t-statistik (menggunakan koreksi Wallace ke distribusi Normal bila df < 100). */
export function studentTTwoTailedP(tAbs: number, df: number): number {
  if (df <= 0) return 1;
  if (df > 120) return 2 * (1 - normalCdf(tAbs));
  // Aproksimasi Wallace untuk mengubah statistik-t menjadi z
  const z =
    Math.sqrt(df * Math.log(1 + (tAbs * tAbs) / df)) *
    (1 - 1 / (4 * df) + 1 / (32 * df * df));
  return Math.max(0, Math.min(1, 2 * (1 - normalCdf(z))));
}
