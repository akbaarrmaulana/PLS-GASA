import {
  computeBlockVIF,
  gramMatrix,
  matTVecMul,
  matVecMul,
  mean,
  olsSolve,
  pearsonCorr,
  sliceCols,
  solveLinear,
  standardizeColumns,
  standardizeVector,
  stdSample,
  studentTTwoTailedP,
} from './matrix';
import { SeededRandom } from './prng';
import type {
  BootstrapFullResult,
  BootstrapOuterRow,
  BootstrapPathRow,
  ObjectiveMode,
  PartitionEvalResult,
  PlsModelSpec,
  PlsOptions,
  PlsResult,
} from './types';

/**
 * Mengubah array baris objek menjadi matriks numerik (N x P) sesuai daftar kolom indikator.
 */
export function extractNumericMatrix(
  rows: Record<string, number | string>[],
  indicators: string[],
): number[][] {
  return rows.map((row) => indicators.map((ind) => Number(row[ind])));
}

/**
 * Mengestimasi model PLS-SEM menggunakan algoritma iteratif Wold (Path Weighting Scheme).
 * Mendukung konstruk Mode A (Reflektif), Mode B (Formatif), maupun Mixed Mode.
 */
export function estimatePls(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  options: PlsOptions = {},
): PlsResult {
  const maxIter = options.maxIter ?? 300;
  const tol = options.tol ?? 1e-6;

  const constructs = spec.constructs;
  const mC = constructs.length;
  const cNames = constructs.map((c) => c.name);
  const cIdx: Record<string, number> = {};
  constructs.forEach((c, i) => {
    cIdx[c.name] = i;
  });

  const allIndicators: string[] = [];
  const blockColIndices: Record<string, number[]> = {};
  for (const c of constructs) {
    const idxs: number[] = [];
    for (const ind of c.indicators) {
      idxs.push(allIndicators.length);
      allIndicators.push(ind);
    }
    blockColIndices[c.name] = idxs;
  }

  const raw = extractNumericMatrix(rows, allIndicators);
  const n = raw.length;
  const X = standardizeColumns(raw);

  // Matriks ketetanggaan jalur struktural: adj[sumber][tujuan] = 1
  const adj: number[][] = Array.from({ length: mC }, () => new Array(mC).fill(0));
  for (const p of spec.paths) {
    if (cIdx[p.from] !== undefined && cIdx[p.to] !== undefined) {
      adj[cIdx[p.from]][cIdx[p.to]] = 1;
    }
  }

  // Inisialisasi bobot outer awal (sama besar, normalisasi agar Var(Xb * w) = 1)
  const weights: Record<string, number[]> = {};
  const Xblocks: Record<string, number[][]> = {};
  for (const c of constructs) {
    const Xb = sliceCols(X, blockColIndices[c.name]);
    Xblocks[c.name] = Xb;
    const w = new Array<number>(Xb[0].length).fill(1.0);
    const lv = matVecMul(Xb, w);
    const sd = stdSample(lv);
    const denom = sd > 1e-12 ? sd : 1.0;
    weights[c.name] = w.map((val) => val / denom);
  }

  // Matriks skor konstruk laten (N x M)
  const Yscores: number[][] = Array.from({ length: n }, () => new Array(mC).fill(0));

  const updateYscores = () => {
    for (let j = 0; j < mC; j++) {
      const cname = cNames[j];
      const lv = standardizeVector(matVecMul(Xblocks[cname], weights[cname]));
      for (let i = 0; i < n; i++) Yscores[i][j] = lv[i];
    }
  };

  let converged = false;
  let iterations = 0;

  // Iterasi Algoritma Wold
  for (let iter = 1; iter <= maxIter; iter++) {
    iterations = iter;
    updateYscores();

    // Matriks korelasi antar konstruk: C = (Y^T Y) / (n - 1)
    const YtY = gramMatrix(Yscores);
    const C = YtY.map((row) => row.map((v) => v / Math.max(1, n - 1)));

    // 2. Inner approximation (Path Weighting Scheme)
    const Zscores: number[][] = Array.from({ length: n }, () => new Array(mC).fill(0));
    for (let j = 0; j < mC; j++) {
      const preds: number[] = [];
      const succs: number[] = [];
      for (let k = 0; k < mC; k++) {
        if (adj[k][j] === 1) preds.push(k);
        if (adj[j][k] === 1) succs.push(k);
      }

      const e = new Array<number>(mC).fill(0);
      if (preds.length > 0) {
        const Cpp = preds.map((r) => preds.map((c) => C[r][c]));
        const Cpj = preds.map((r) => C[r][j]);
        const betaInner = solveLinear(Cpp, Cpj, 1e-8);
        preds.forEach((pIdx, pos) => {
          e[pIdx] = betaInner[pos];
        });
      }
      for (const sIdx of succs) {
        e[sIdx] = C[j][sIdx];
      }

      const hasNeighbor = e.some((v) => Math.abs(v) > 1e-12);
      if (!hasNeighbor) {
        for (let i = 0; i < n; i++) Zscores[i][j] = Yscores[i][j];
      } else {
        const z = standardizeVector(matVecMul(Yscores, e));
        for (let i = 0; i < n; i++) Zscores[i][j] = z[i];
      }
    }

    // 3. Pembaruan Outer Weights (Mode A vs Mode B)
    let maxDiff = 0;
    for (let j = 0; j < mC; j++) {
      const c = constructs[j];
      const Xb = Xblocks[c.name];
      const zj = Zscores.map((row) => row[j]);

      let wNew: number[];
      if (c.mode === 'A') {
        // Mode A (Reflektif): korelasi antara indikator dan inner proxy z_j
        const xtz = matTVecMul(Xb, zj);
        wNew = xtz.map((v) => v / Math.max(1, n - 1));
      } else {
        // Mode B (Formatif): regresi OLS dari z_j terhadap indikator blok Xb
        wNew = olsSolve(Xb, zj, 1e-8);
      }

      const lvNew = matVecMul(Xb, wNew);
      const sdNew = stdSample(lvNew);
      const denom = sdNew > 1e-12 ? sdNew : 1.0;
      wNew = wNew.map((v) => v / denom);

      // Konvensi tanda loading positif (selaras dengan seminr)
      const lvNorm = matVecMul(Xb, wNew);
      const loadTmp = matTVecMul(Xb, lvNorm).map((v) => v / Math.max(1, n - 1));
      const sumLoad = loadTmp.reduce((acc, v) => acc + v, 0);
      if (sumLoad < 0) {
        wNew = wNew.map((v) => -v);
      }

      for (let k = 0; k < wNew.length; k++) {
        const diff = Math.abs(wNew[k] - weights[c.name][k]);
        if (diff > maxDiff) maxDiff = diff;
      }
      weights[c.name] = wNew;
    }

    if (maxDiff < tol) {
      converged = true;
      break;
    }
  }

  // Skor laten final
  updateYscores();

  // Evaluasi Outer Model & Outer RSS
  const loadings: Record<string, number[]> = {};
  const cronbachAlpha: Record<string, number> = {};
  const ave: Record<string, number> = {};
  const cr: Record<string, number> = {};
  const vif: Record<string, number[]> = {};
  const aveList: number[] = [];
  let outerRss = 0;

  for (let j = 0; j < mC; j++) {
    const c = constructs[j];
    const Xb = Xblocks[c.name];
    const yj = Yscores.map((row) => row[j]);
    const lam = matTVecMul(Xb, yj).map((v) => v / Math.max(1, n - 1));
    loadings[c.name] = lam;
    vif[c.name] = computeBlockVIF(Xb);

    if (c.mode === 'A') {
      // Prediksi indikator Xb_hat = yj * lam^T untuk menghitung Outer RSS
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < lam.length; k++) {
          const err = Xb[i][k] - yj[i] * lam[k];
          outerRss += err * err;
        }
      }

      const pCount = lam.length;
      const aveVal = lam.reduce((s, v) => s + v * v, 0) / pCount;
      const sumL = lam.reduce((s, v) => s + v, 0);
      const sumE = lam.reduce((s, v) => s + (1 - v * v), 0);
      const crVal = (sumL * sumL) / (sumL * sumL + sumE + 1e-12);

      // Cronbach's alpha pada indikator terstandardisasi
      let alphaVal = 1.0;
      if (pCount > 1) {
        const sumVec = new Array<number>(n).fill(0);
        for (let i = 0; i < n; i++) {
          let s = 0;
          for (let k = 0; k < pCount; k++) s += Xb[i][k];
          sumVec[i] = s;
        }
        const varTotal = stdSample(sumVec) ** 2;
        alphaVal = (pCount / (pCount - 1)) * (1 - pCount / Math.max(varTotal, 1e-12));
      }

      ave[c.name] = aveVal;
      cr[c.name] = crVal;
      cronbachAlpha[c.name] = alphaVal;
      aveList.push(aveVal);
    } else {
      ave[c.name] = Number.NaN;
      cr[c.name] = Number.NaN;
      cronbachAlpha[c.name] = Number.NaN;
    }
  }

  // Cross-loadings & Fornell-Larcker
  const crossLoadings: Record<string, Record<string, number>> = {};
  for (const c of constructs) {
    const Xb = Xblocks[c.name];
    c.indicators.forEach((indName, kLocal) => {
      const indVec = Xb.map((r) => r[kLocal]);
      const rowMap: Record<string, number> = {};
      cNames.forEach((targetC, j) => {
        const scoreVec = Yscores.map((r) => r[j]);
        rowMap[targetC] = pearsonCorr(indVec, scoreVec);
      });
      crossLoadings[indName] = rowMap;
    });
  }

  const Clat = gramMatrix(Yscores).map((row) => row.map((v) => v / Math.max(1, n - 1)));
  const fornellLarcker: number[][] = Array.from({ length: mC }, (_, r) =>
    Array.from({ length: mC }, (__, col) => {
      if (r === col) {
        const a = ave[cNames[r]];
        return Number.isNaN(a) ? Number.NaN : Math.sqrt(Math.max(0, a));
      }
      return Clat[r][col];
    }),
  );

  // Model Struktural (Inner Model): OLS untuk setiap konstruk endogen + f^2 + Inner RSS
  const paths: Record<string, number> = {};
  const f2: Record<string, number> = {};
  const r2: Record<string, number> = {};
  const r2Adj: Record<string, number> = {};
  const residuals: Record<string, number[]> = {};
  const yHatMap: Record<string, number[]> = {};
  let innerRss = 0;

  for (let j = 0; j < mC; j++) {
    const cname = cNames[j];
    const preds: number[] = [];
    for (let k = 0; k < mC; k++) {
      if (adj[k][j] === 1) preds.push(k);
    }
    if (preds.length === 0) continue;

    const Yp = sliceCols(Yscores, preds);
    const yt = Yscores.map((row) => row[j]);
    const beta = olsSolve(Yp, yt, 1e-8);
    const yHat = matVecMul(Yp, beta);

    let rssQ = 0;
    let tssQ = 0;
    const resid = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      const e = yt[i] - yHat[i];
      resid[i] = e;
      rssQ += e * e;
      tssQ += yt[i] * yt[i];
    }

    const r2Val = Math.max(0, 1 - rssQ / (tssQ + 1e-12));
    const r2AdjVal = 1 - (1 - r2Val) * ((n - 1) / Math.max(1, n - preds.length - 1));

    innerRss += rssQ;
    r2[cname] = r2Val;
    r2Adj[cname] = r2AdjVal;
    residuals[cname] = resid;
    yHatMap[cname] = yHat;

    preds.forEach((pIdx, kLocal) => {
      const key = `${cNames[pIdx]}->${cname}`;
      paths[key] = beta[kLocal];

      // Effect size f^2 = (R^2_included - R^2_excluded) / (1 - R^2_included)
      if (preds.length === 1) {
        f2[key] = r2Val / Math.max(1 - r2Val, 1e-12);
      } else {
        const reducedPreds = preds.filter((_, pos) => pos !== kLocal);
        const Yred = sliceCols(Yscores, reducedPreds);
        const betaRed = olsSolve(Yred, yt, 1e-8);
        const yHatRed = matVecMul(Yred, betaRed);
        let rssRed = 0;
        for (let i = 0; i < n; i++) {
          const er = yt[i] - yHatRed[i];
          rssRed += er * er;
        }
        const r2Excl = Math.max(0, 1 - rssRed / (tssQ + 1e-12));
        f2[key] = Math.max(0, (r2Val - r2Excl) / Math.max(1 - r2Val, 1e-12));
      }
    });
  }

  // SRMR berbasis selisih korelasi empiris vs korelasi model terimplikasi
  const S_emp = gramMatrix(X).map((row) => row.map((v) => v / Math.max(1, n - 1)));
  const pTotal = allIndicators.length;
  const Lfull: number[][] = Array.from({ length: pTotal }, () => new Array(mC).fill(0));
  for (let j = 0; j < mC; j++) {
    const cname = cNames[j];
    const lam = loadings[cname];
    blockColIndices[cname].forEach((globalIdx, localIdx) => {
      Lfull[globalIdx][j] = lam[localIdx];
    });
  }
  let sqDiffSum = 0;
  let pairCount = 0;
  for (let a = 1; a < pTotal; a++) {
    for (let b = 0; b < a; b++) {
      let imp = 0;
      for (let j = 0; j < mC; j++) {
        for (let k = 0; k < mC; k++) {
          imp += Lfull[a][j] * Clat[j][k] * Lfull[b][k];
        }
      }
      const d = S_emp[a][b] - imp;
      sqDiffSum += d * d;
      pairCount++;
    }
  }
  const srmr = pairCount > 0 ? Math.sqrt(sqDiffSum / pairCount) : 0;

  const r2Vals = Object.values(r2);
  const meanR2 = r2Vals.length > 0 ? mean(r2Vals) : 0;
  const meanAve = aveList.length > 0 ? mean(aveList) : 0;
  const gof = Math.sqrt(Math.max(0, meanAve * meanR2));

  const hasA = constructs.some((c) => c.mode === 'A');
  const hasB = constructs.some((c) => c.mode === 'B');
  const modelType = hasA && hasB ? 'Mixed' : hasB ? 'Mode B' : 'Mode A';

  return {
    n,
    constructNames: cNames,
    modelType,
    weights,
    loadings,
    scores: Yscores,
    paths,
    f2,
    r2,
    r2Adj,
    meanR2,
    cronbachAlpha,
    ave,
    cr,
    vif,
    fornellLarcker,
    crossLoadings,
    residuals,
    yHat: yHatMap,
    outerRss,
    innerRss,
    totalRss: outerRss + innerRss,
    gof,
    srmr,
    converged,
    iterations,
  };
}

/**
 * Pengujian hipotesis koefisien jalur (Inner) dan indikator (Outer) menggunakan Nonparametric Bootstrapping.
 * Untuk konstruk berindikator tunggal, nilai-p outer ditandai '—' agar terhindar dari pembagian nol.
 */
export function bootstrapPlsFull(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  origRes?: PlsResult,
  nBoot = 150,
  alpha = 0.05,
  seed = 42,
): BootstrapFullResult {
  const base = origRes ?? estimatePls(rows, spec);
  const n = rows.length;
  const rng = new SeededRandom(seed);

  const bootPathSamples: Record<string, number[]> = {};
  for (const p of spec.paths) {
    bootPathSamples[`${p.from}->${p.to}`] = [];
  }

  const bootOuterSamples: Record<string, number[][]> = {};
  for (const c of spec.constructs) {
    bootOuterSamples[c.name] = c.indicators.map(() => []);
  }

  for (let b = 0; b < nBoot; b++) {
    const subRows: Record<string, number | string>[] = new Array(n);
    for (let i = 0; i < n; i++) {
      subRows[i] = rows[rng.int(0, n)];
    }
    const resB = estimatePls(subRows, spec);
    for (const p of spec.paths) {
      const key = `${p.from}->${p.to}`;
      bootPathSamples[key].push(resB.paths[key]);
    }
    for (const c of spec.constructs) {
      const vals = c.mode === 'A' ? resB.loadings[c.name] : resB.weights[c.name];
      c.indicators.forEach((_, idx) => {
        bootOuterSamples[c.name][idx].push(vals[idx]);
      });
    }
  }

  const paths: BootstrapPathRow[] = spec.paths.map((p) => {
    const key = `${p.from}->${p.to}`;
    const betaOriginal = base.paths[key];
    const arr = bootPathSamples[key].slice().sort((a, b) => a - b);
    const bootMean = mean(arr);
    const bootSe = Math.max(stdSample(arr), 1e-8);
    const tStat = betaOriginal / bootSe;
    const pValue = studentTTwoTailedP(Math.abs(tStat), Math.max(1, n - 1));
    const lowIdx = Math.max(0, Math.floor((alpha / 2) * (arr.length - 1)));
    const highIdx = Math.min(arr.length - 1, Math.ceil((1 - alpha / 2) * (arr.length - 1)));
    const sig: BootstrapPathRow['sig'] =
      pValue < 0.001 ? '***' : pValue < 0.01 ? '**' : pValue < 0.05 ? '*' : 'ns';

    return {
      path: key,
      from: p.from,
      to: p.to,
      betaOriginal,
      bootMean,
      bootSe,
      tStat,
      pValue,
      ciLow: arr[lowIdx],
      ciHigh: arr[highIdx],
      sig,
      significant: pValue < alpha,
    };
  });

  const outer: Record<string, BootstrapOuterRow[]> = {};
  for (const c of spec.constructs) {
    const isSingle = c.indicators.length === 1;
    outer[c.name] = c.indicators.map((indName, idx) => {
      const loading = base.loadings[c.name][idx];
      const weight = base.weights[c.name][idx];
      const statVal = c.mode === 'A' ? loading : weight;
      const samples = bootOuterSamples[c.name][idx];
      const rawSe = stdSample(samples);

      if (isSingle || rawSe < 1e-7) {
        return {
          construct: c.name,
          indicator: indName,
          mode: c.mode,
          loading,
          weight,
          bootSe: 0,
          tStat: Number.NaN,
          pValue: Number.NaN,
          sig: '—',
          isSingleIndicator: true,
        };
      }

      const tStat = statVal / rawSe;
      const pValue = studentTTwoTailedP(Math.abs(tStat), Math.max(1, n - 1));
      const sig: BootstrapOuterRow['sig'] =
        pValue < 0.001 ? '***' : pValue < 0.01 ? '**' : pValue < 0.05 ? '*' : 'ns';

      return {
        construct: c.name,
        indicator: indName,
        mode: c.mode,
        loading,
        weight,
        bootSe: rawSe,
        tStat,
        pValue,
        sig,
        isSingleIndicator: false,
      };
    });
  }

  return { paths, outer };
}

/**
 * Pengujian hipotesis koefisien jalur menggunakan Nonparametric Bootstrapping.
 */
export function bootstrapPls(
  rows: Record<string, number | string>[],
  spec: PlsModelSpec,
  origRes?: PlsResult,
  nBoot = 200,
  alpha = 0.05,
  seed = 42,
): BootstrapPathRow[] {
  return bootstrapPlsFull(rows, spec, origRes, nBoot, alpha, seed).paths;
}

/**
 * Mengevaluasi satu vektor partisi (panjang N, nilai 0..K-1) dengan menghitung
 * Total RSS (Pengukuran + Struktural), R2_weighted, dan GoF_weighted.
 */
export function evaluatePartition(
  rows: Record<string, number | string>[],
  partition: number[],
  kSegments: number,
  nMin: number,
  spec: PlsModelSpec,
  objMode: ObjectiveMode = 'total_rss',
): PartitionEvalResult {
  const n = partition.length;
  const counts = new Array<number>(kSegments).fill(0);
  const segIndices: number[][] = Array.from({ length: kSegments }, () => []);

  for (let i = 0; i < n; i++) {
    const g = partition[i];
    counts[g]++;
    segIndices[g].push(i);
  }

  let penalty = 0;
  for (let g = 0; g < kSegments; g++) {
    if (counts[g] < nMin) {
      penalty += (nMin - counts[g]) * 1e4;
    }
  }
  if (penalty > 0) {
    const penVal = 1e6 + penalty;
    return {
      obj: penVal,
      totalRss: penVal,
      outerRss: penVal,
      innerRss: penVal,
      r2Weighted: 0,
      gofWeighted: 0,
      srmrWeighted: 1,
      counts,
      segments: {},
      valid: false,
    };
  }

  let totOut = 0;
  let totIn = 0;
  let r2W = 0;
  let gofW = 0;
  let srmrW = 0;
  const segments: Record<number, PlsResult> = {};

  for (let g = 0; g < kSegments; g++) {
    const subRows = segIndices[g].map((idx) => rows[idx]);
    const resG = estimatePls(subRows, spec);
    totOut += resG.outerRss;
    totIn += resG.innerRss;
    const prop = subRows.length / n;
    r2W += prop * resG.meanR2;
    gofW += prop * resG.gof;
    srmrW += prop * resG.srmr;
    segments[g] = resG;
  }

  const totalRss = totOut + totIn;
  return {
    obj: objMode === 'total_rss' ? totalRss : totIn,
    totalRss,
    outerRss: totOut,
    innerRss: totIn,
    r2Weighted: r2W,
    gofWeighted: gofW,
    srmrWeighted: srmrW,
    counts,
    segments,
    valid: true,
  };
}
