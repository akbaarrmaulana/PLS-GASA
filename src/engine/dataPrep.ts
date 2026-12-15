import { mean, skewness, stdSample } from './matrix';
import type {
  ColumnStats,
  ModelValidationResult,
  PlsModelSpec,
  PreprocessOptions,
  PreprocessResult,
} from './types';

function toFiniteNumber(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : Number.NaN;
  if (typeof val === 'string') {
    const trimmed = val.trim();
    const lower = trimmed.toLowerCase();
    if (trimmed === '' || lower === 'na' || lower === 'null' || lower === 'nan' || trimmed === '-') {
      return Number.NaN;
    }

    let normalized = trimmed;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(normalized)) {
      // Format ribuan titik + koma desimal (contoh: "1.234,56" atau "12.500")
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else if (/^-?\d+,\d+$/.test(normalized)) {
      // Format koma desimal Indonesia/Eropa (contoh: "5,97", "86,35", "26,1")
      normalized = normalized.replace(',', '.');
    } else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(normalized)) {
      // Format ribuan koma + titik desimal (contoh: "1,234.56")
      normalized = normalized.replace(/,/g, '');
    }

    const parsed = Number(normalized);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  return Number.NaN;
}

/**
 * Memisahkan kolom numerik (indikator kandidat) dan kolom non-numerik (ID/label wilayah).
 */
export function detectColumnTypes(
  columns: string[],
  rows: Record<string, number | string>[],
): { numericColumns: string[]; categoricalColumns: string[] } {
  const numericColumns: string[] = [];
  const categoricalColumns: string[] = [];

  for (const col of columns) {
    let nonEmpty = 0;
    let numericValid = 0;
    for (const row of rows) {
      const v = row[col];
      if (v === undefined || v === null || String(v).trim() === '') continue;
      nonEmpty++;
      if (!Number.isNaN(toFiniteNumber(v))) {
        numericValid++;
      }
    }
    if (nonEmpty > 0 && numericValid / nonEmpty >= 0.8) {
      numericColumns.push(col);
    } else {
      categoricalColumns.push(col);
    }
  }

  return { numericColumns, categoricalColumns };
}

/**
 * Menghitung statistik deskriptif per kolom (Mean, SD, Min, Max, Missing, Skewness, Zero Variance).
 */
export function computeDescriptiveStats(
  columns: string[],
  rows: Record<string, number | string>[],
): ColumnStats[] {
  const { numericColumns } = detectColumnTypes(columns, rows);
  const numericSet = new Set(numericColumns);

  return columns.map((col) => {
    const isNumeric = numericSet.has(col);
    const vals: number[] = [];
    let missing = 0;

    for (const row of rows) {
      const raw = row[col];
      if (raw === undefined || raw === null || String(raw).trim() === '') {
        missing++;
        continue;
      }
      if (isNumeric) {
        const num = toFiniteNumber(raw);
        if (Number.isNaN(num)) {
          missing++;
        } else {
          vals.push(num);
        }
      }
    }

    if (!isNumeric || vals.length === 0) {
      return {
        column: col,
        count: rows.length - missing,
        missing,
        mean: Number.NaN,
        sd: Number.NaN,
        min: Number.NaN,
        max: Number.NaN,
        skewness: Number.NaN,
        isNumeric,
        zeroVariance: false,
      };
    }

    let minVal = vals[0];
    let maxVal = vals[0];
    for (let i = 1; i < vals.length; i++) {
      if (vals[i] < minVal) minVal = vals[i];
      if (vals[i] > maxVal) maxVal = vals[i];
    }

    const sdVal = stdSample(vals);
    return {
      column: col,
      count: vals.length,
      missing,
      mean: mean(vals),
      sd: sdVal,
      min: minVal,
      max: maxVal,
      skewness: skewness(vals),
      isNumeric: true,
      zeroVariance: sdVal <= 1e-12,
    };
  });
}

/**
 * Membersihkan nilai hilang (drop baris atau imputasi mean) dan memeriksa kolom bervariansi nol.
 */
export function preprocessDataset(
  rawRows: Record<string, number | string>[],
  numericColumns: string[],
  options: PreprocessOptions,
): PreprocessResult {
  const colMeans: Record<string, number> = {};
  for (const col of numericColumns) {
    const validVals: number[] = [];
    for (const row of rawRows) {
      const num = toFiniteNumber(row[col]);
      if (!Number.isNaN(num)) validVals.push(num);
    }
    colMeans[col] = validVals.length > 0 ? mean(validVals) : 0;
  }

  let droppedCount = 0;
  let imputedCount = 0;
  const cleanedRows: Record<string, number | string>[] = [];

  for (const row of rawRows) {
    const newRow: Record<string, number | string> = {};
    if (options.idColumn && row[options.idColumn] !== undefined) {
      newRow[options.idColumn] = row[options.idColumn];
    }
    for (const [k, v] of Object.entries(row)) {
      if (!numericColumns.includes(k)) {
        newRow[k] = v;
      }
    }

    let hasMissing = false;
    for (const col of numericColumns) {
      const num = toFiniteNumber(row[col]);
      if (Number.isNaN(num)) {
        hasMissing = true;
        if (options.missingStrategy === 'mean') {
          newRow[col] = Number(colMeans[col].toFixed(6));
          imputedCount++;
        }
      } else {
        newRow[col] = num;
      }
    }

    if (hasMissing && options.missingStrategy === 'drop') {
      droppedCount++;
    } else {
      cleanedRows.push(newRow);
    }
  }

  const zeroVarianceCols: string[] = [];
  for (const col of numericColumns) {
    const vec = cleanedRows.map((r) => Number(r[col]));
    if (vec.length > 1 && stdSample(vec) <= 1e-12) {
      zeroVarianceCols.push(col);
    }
  }

  return {
    rows: cleanedRows,
    droppedCount,
    imputedCount,
    zeroVarianceCols,
  };
}

/**
 * Membangun skema model PLS-SEM awal otomatis saat user mengunggah CSV kustom.
 */
export function buildDefaultCustomSpec(numericColumns: string[]): PlsModelSpec {
  const usable = numericColumns.slice();
  if (usable.length < 2) {
    return {
      constructs: [
        { id: 'X1', name: 'X1', mode: 'A', indicators: usable.slice(0, 1) },
        { id: 'Y1', name: 'Y1', mode: 'A', indicators: usable.slice(1, 2) },
      ],
      paths: [{ from: 'X1', to: 'Y1' }],
    };
  }

  if (usable.length >= 6) {
    const s1 = Math.floor(usable.length / 3);
    const s2 = Math.floor((2 * usable.length) / 3);
    return {
      constructs: [
        { id: 'F1', name: 'Faktor 1', mode: 'A', indicators: usable.slice(0, s1) },
        { id: 'F2', name: 'Faktor 2', mode: 'A', indicators: usable.slice(s1, s2) },
        { id: 'Y', name: 'Output', mode: 'A', indicators: usable.slice(s2) },
      ],
      paths: [
        { from: 'Faktor 1', to: 'Faktor 2' },
        { from: 'Faktor 1', to: 'Output' },
        { from: 'Faktor 2', to: 'Output' },
      ],
    };
  }

  const mid = Math.ceil(usable.length / 2);
  return {
    constructs: [
      { id: 'F1', name: 'Faktor 1', mode: 'A', indicators: usable.slice(0, mid) },
      { id: 'Y', name: 'Output', mode: 'A', indicators: usable.slice(mid) },
    ],
    paths: [{ from: 'Faktor 1', to: 'Output' }],
  };
}

/**
 * Memvalidasi skema model PLS-SEM: kelengkapan indikator, tidak adanya duplikat lintas konstruk,
 * sifat Directed Acyclic Graph (DAG) via algoritma Kahn, serta estimasi batas n_min.
 */
export function validateModelSpec(
  spec: PlsModelSpec,
  availableNumericCols: string[],
  nRows: number,
): ModelValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const colSet = new Set(availableNumericCols);

  if (spec.constructs.length < 2) {
    errors.push('Model membutuhkan minimal 2 konstruk (1 eksogen dan 1 endogen).');
  }
  if (spec.paths.length < 1) {
    errors.push('Model membutuhkan minimal 1 jalur struktural antar konstruk.');
  }

  const nameSet = new Set<string>();
  const indicatorOwner = new Map<string, string>();
  let maxModeBIndicators = 0;

  for (const c of spec.constructs) {
    if (!c.name.trim()) {
      errors.push('Nama konstruk tidak boleh kosong.');
    }
    if (nameSet.has(c.name)) {
      errors.push(`Nama konstruk "${c.name}" terduplikasi.`);
    }
    nameSet.add(c.name);

    if (c.indicators.length === 0) {
      errors.push(`Konstruk "${c.name}" belum memiliki indikator.`);
    }
    if (c.mode === 'B' && c.indicators.length > maxModeBIndicators) {
      maxModeBIndicators = c.indicators.length;
    }

    for (const ind of c.indicators) {
      if (!colSet.has(ind)) {
        errors.push(`Indikator "${ind}" pada konstruk "${c.name}" tidak ditemukan di kolom numerik data.`);
      }
      const prevOwner = indicatorOwner.get(ind);
      if (prevOwner && prevOwner !== c.name) {
        errors.push(`Indikator "${ind}" terpasang ganda di "${prevOwner}" dan "${c.name}".`);
      } else {
        indicatorOwner.set(ind, c.name);
      }
    }
  }

  // Validasi jalur struktural & pemeriksaan siklus DAG (Algoritma Kahn)
  const inDegree: Record<string, number> = {};
  const outDegree: Record<string, number> = {};
  const adj: Record<string, string[]> = {};
  for (const c of spec.constructs) {
    inDegree[c.name] = 0;
    outDegree[c.name] = 0;
    adj[c.name] = [];
  }

  const edgeKeys = new Set<string>();
  for (const p of spec.paths) {
    if (!nameSet.has(p.from) || !nameSet.has(p.to)) {
      errors.push(`Jalur "${p.from} -> ${p.to}" merujuk konstruk yang tidak ada.`);
      continue;
    }
    if (p.from === p.to) {
      errors.push(`Self-loop tidak diperbolehkan pada konstruk "${p.from}".`);
      continue;
    }
    const edgeKey = `${p.from}->${p.to}`;
    if (edgeKeys.has(edgeKey)) {
      warnings.push(`Jalur "${edgeKey}" muncul lebih dari sekali.`);
      continue;
    }
    edgeKeys.add(edgeKey);
    adj[p.from].push(p.to);
    inDegree[p.to]++;
    outDegree[p.from]++;
  }

  // Kahn topological sort
  const inDegCopy = { ...inDegree };
  const queue: string[] = Object.keys(inDegCopy).filter((k) => inDegCopy[k] === 0);
  let visited = 0;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    visited++;
    for (const next of adj[cur]) {
      inDegCopy[next]--;
      if (inDegCopy[next] === 0) queue.push(next);
    }
  }
  if (visited < spec.constructs.length) {
    errors.push('Graf struktural mengandung siklus (non-DAG). Hapus salah satu panah balik.');
  }

  const exogenous: string[] = [];
  const endogenous: string[] = [];
  for (const c of spec.constructs) {
    if (inDegree[c.name] > 0) {
      endogenous.push(c.name);
    } else {
      exogenous.push(c.name);
    }
    if (inDegree[c.name] === 0 && outDegree[c.name] === 0) {
      warnings.push(`Konstruk "${c.name}" belum terhubung ke jalur struktural mana pun.`);
    }
  }

  const hasA = spec.constructs.some((c) => c.mode === 'A');
  const hasB = spec.constructs.some((c) => c.mode === 'B');
  const modelType: ModelValidationResult['modelType'] =
    hasA && hasB ? 'Mixed' : hasB ? 'Mode B' : 'Mode A';

  const maxPreds = Math.max(1, ...Object.values(inDegree));
  const recommendedNMin = Math.max(
    Math.min(20, Math.max(6, Math.floor(nRows / 5))),
    maxModeBIndicators + 3,
    maxPreds + 5,
  );

  if (nRows > 0 && nRows < recommendedNMin) {
    warnings.push(`Ukuran sampel N=${nRows} lebih kecil dari rekomendasi minimum (${recommendedNMin}).`);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    exogenous,
    endogenous,
    modelType,
    recommendedNMin,
  };
}
