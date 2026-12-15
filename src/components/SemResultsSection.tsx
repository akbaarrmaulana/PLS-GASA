import { useEffect, useMemo, useState } from 'react';
import { Activity, CheckCircle2, Play } from 'lucide-react';
import type {
  BootstrapFullResult,
  PlsModelSpec,
  PlsResult,
} from '../engine/types';

interface SemResultsSectionProps {
  title: string;
  spec: PlsModelSpec;
  validationValid: boolean;
  plsResult: PlsResult | null;
  bootResult: BootstrapFullResult | null;
  plsElapsedMs: number;
  bootElapsedMs: number;
  nBoot: number;
  bootRunN: number | null;
  onChangeNBoot: (n: number) => void;
  onRunPls: () => void;
  onRunBootstrap: (n: number) => void;
}

type ResultSubTab = 'inner' | 'outer' | 'discriminant';

function formatF2Category(f2: number): string {
  if (f2 >= 0.35) return 'Besar';
  if (f2 >= 0.15) return 'Sedang';
  if (f2 >= 0.02) return 'Kecil';
  return 'Sangat Kecil';
}

export function SemResultsSection({
  title,
  spec,
  validationValid,
  plsResult,
  bootResult,
  plsElapsedMs,
  bootElapsedMs,
  nBoot,
  bootRunN,
  onChangeNBoot,
  onRunPls,
  onRunBootstrap,
}: SemResultsSectionProps) {
  const [subTab, setSubTab] = useState<ResultSubTab>('inner');
  const [draftNBoot, setDraftNBoot] = useState<string>(String(nBoot));

  useEffect(() => {
    setDraftNBoot(String(nBoot));
  }, [nBoot]);

  const parseClampedNBoot = (): number => {
    const parsed = Math.round(Number(draftNBoot));
    const clamped = Number.isFinite(parsed) ? Math.min(5000, Math.max(20, parsed)) : 200;
    setDraftNBoot(String(clamped));
    if (clamped !== nBoot) onChangeNBoot(clamped);
    return clamped;
  };

  const bootPathMap = useMemo(() => {
    const map: Record<string, BootstrapFullResult['paths'][number]> = {};
    if (bootResult) {
      for (const r of bootResult.paths) map[r.path] = r;
    }
    return map;
  }, [bootResult]);

  // Kondisi 1: PLS-SEM belum dijalankan (awal muat data / setelah edit model)
  if (!plsResult) {
    return (
      <section className="rounded-2xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-orange-700">
              Bagian 3 — Estimasi SEM-PLS &amp; Uji Hipotesis Bootstrap
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-0.5">{title}</h2>
            <p className="text-xs sm:text-sm text-slate-600 mt-1">
              {validationValid
                ? 'Model struktural & indikator sudah valid. Klik Run PLS untuk menghitung bobot outer, loading, β, R², dan Total RSS terlebih dahulu, lalu jalankan Run Bootstrap secara terpisah.'
                : 'Lengkapi konstruk, indikator, dan jalur struktural pada Bagian 2 (Path Diagram Builder) hingga berstatus Valid sebelum menjalankan Run PLS.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={!validationValid}
              onClick={onRunPls}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-orange-700 hover:bg-orange-800 disabled:opacity-45 text-white text-xs sm:text-sm font-bold shadow-sm transition-colors cursor-pointer"
            >
              <Play className="w-4 h-4" />
              Run PLS
            </button>

            <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs">
              <label htmlFor="idle-n-bootstrap" className="font-semibold text-slate-700">
                n_bootstrap:
              </label>
              <input
                id="idle-n-bootstrap"
                type="number"
                min={20}
                max={5000}
                step={50}
                value={draftNBoot}
                onChange={(e) => setDraftNBoot(e.target.value)}
                onBlur={() => parseClampedNBoot()}
                className="w-16 px-1.5 py-0.5 rounded border border-slate-300 bg-white font-bold text-right tabular-nums text-slate-900"
              />
              <button
                type="button"
                disabled
                title="Jalankan Run PLS terlebih dahulu"
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-slate-900 text-white font-semibold opacity-40 cursor-not-allowed"
              >
                <Play className="w-3.5 h-3.5" />
                Run Bootstrap
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  const endogenousNames = Object.keys(plsResult.r2);

  return (
    <section className="rounded-3xl bg-orange-800 text-white shadow-xl shadow-orange-950/15 overflow-hidden">
      {/* Header Panel Oranye Pekat dengan Kontrol Terpisah Run PLS & Run Bootstrap */}
      <div className="px-6 sm:px-8 pt-6 pb-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/15">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-orange-100">
            <CheckCircle2 className="w-4 h-4 text-amber-300" />
            Bagian 3 — Hasil Lengkap Model SEM-PLS Agregat (1 Segmen)
          </div>
          <h2 className="font-bold text-xl sm:text-2xl text-white mt-1">{title}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!validationValid}
            onClick={onRunPls}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white hover:bg-orange-50 text-orange-900 text-xs font-bold shadow-xs cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Run PLS
          </button>

          <div className="inline-flex items-center gap-1.5 bg-orange-950/60 border border-white/20 rounded-xl px-2.5 py-1.5 text-xs">
            <label htmlFor="tab1-n-bootstrap" className="text-orange-100 font-medium">
              n_bootstrap:
            </label>
            <input
              id="tab1-n-bootstrap"
              type="number"
              min={20}
              max={5000}
              step={50}
              value={draftNBoot}
              onChange={(e) => setDraftNBoot(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  const targetN = parseClampedNBoot();
                  onRunBootstrap(targetN);
                }
              }}
              className="w-16 bg-white/15 border border-white/25 rounded-md px-1.5 py-0.5 text-white font-bold text-right tabular-nums focus:outline-none focus:ring-1 focus:ring-amber-300"
            />
            <button
              type="button"
              onClick={() => {
                const targetN = parseClampedNBoot();
                onRunBootstrap(targetN);
              }}
              className="ml-0.5 inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-300 hover:bg-amber-200 text-slate-900 font-bold cursor-pointer"
            >
              <Play className="w-3 h-3" />
              Run Bootstrap
            </button>
          </div>

          <span className="px-3 py-2 rounded-xl bg-orange-950/50 border border-white/15 text-orange-100 text-xs font-semibold tabular-nums">
            N = {plsResult.n} • {plsResult.iterations} iter • PLS {plsElapsedMs.toFixed(1)} ms
            {bootRunN !== null ? ` • Boot ${bootRunN}x (${bootElapsedMs.toFixed(0)} ms)` : ''}
          </span>
        </div>
      </div>

      {/* 4 Metrik Fit Global */}
      <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-white/15">
        <div className="px-6 sm:px-8 py-5">
          <div className="text-xs font-medium text-orange-100">Total RSS (Outer + Inner)</div>
          <div className="font-bold text-2xl sm:text-3xl text-white mt-1 tabular-nums">
            {plsResult.totalRss.toFixed(2)}
          </div>
          <div className="text-xs text-orange-200 mt-1 tabular-nums">
            Outer {plsResult.outerRss.toFixed(1)} • Inner {plsResult.innerRss.toFixed(1)}
          </div>
        </div>

        <div className="px-6 sm:px-8 py-5">
          <div className="text-xs font-medium text-orange-100">Mean R² (Inner)</div>
          <div className="font-bold text-2xl sm:text-3xl text-white mt-1 tabular-nums">
            {plsResult.meanR2.toFixed(4)}
          </div>
          <div className="text-xs text-orange-200 mt-1">
            Tipe Model: {plsResult.modelType}
          </div>
        </div>

        <div className="px-6 sm:px-8 py-5">
          <div className="text-xs font-medium text-orange-100">GoF Tenenhaus</div>
          <div className="font-bold text-2xl sm:text-3xl text-white mt-1 tabular-nums">
            {plsResult.gof.toFixed(4)}
          </div>
          <div className="text-xs text-orange-200 mt-1">
            Konvergen: {plsResult.converged ? 'Ya' : 'Tidak'}
          </div>
        </div>

        <div className="px-6 sm:px-8 py-5">
          <div className="text-xs font-medium text-orange-100">SRMR</div>
          <div className="font-bold text-2xl sm:text-3xl text-white mt-1 tabular-nums">
            {plsResult.srmr.toFixed(4)}
          </div>
          <div className="text-xs text-orange-200 mt-1">Ambang ideal &lt; 0.08</div>
        </div>
      </div>

      {/* Konten Putih Tabel Evaluasi Lengkap */}
      <div className="bg-white text-slate-800 p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs">
            {(
              [
                ['inner', 'Inner Model & Hipotesis'],
                ['outer', 'Outer Model (Validitas & Reliabilitas)'],
                ['discriminant', 'Validitas Diskriminan'],
              ] as [ResultSubTab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`px-3.5 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                  subTab === id
                    ? 'bg-orange-700 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <span className="text-xs text-slate-600 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-orange-700" />
            {bootRunN !== null
              ? `Bootstrap Nonparametrik (${bootRunN} subsampel)`
              : 'Bootstrap belum dijalankan — atur n_bootstrap & klik Run Bootstrap'}
          </span>
        </div>

        {/* SUB-TAB 1: INNER MODEL & R² */}
        {subTab === 'inner' && (
          <div className="space-y-6">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 pr-3 font-semibold">Jalur Struktural</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">Beta (β)</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">f² (Efek)</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">SE Boot</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">t-stat</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">p-value</th>
                    <th className="py-2.5 px-2.5 font-semibold text-right">95% CI</th>
                    <th className="py-2.5 pl-2.5 font-semibold text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {spec.paths.map((p) => {
                    const pathKey = `${p.from}->${p.to}`;
                    const betaVal = plsResult.paths[pathKey] ?? 0;
                    const f2Val = plsResult.f2[pathKey] ?? 0;
                    const bootRow = bootPathMap[pathKey];

                    return (
                      <tr key={pathKey} className="hover:bg-orange-50/30">
                        <td className="py-2.5 pr-3 font-semibold text-slate-900">{pathKey}</td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-900 font-semibold">
                          {betaVal.toFixed(4)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                          {f2Val.toFixed(3)}{' '}
                          <span className="text-slate-500 font-normal">({formatF2Category(f2Val)})</span>
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                          {bootRow ? bootRow.bootSe.toFixed(4) : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                          {bootRow ? bootRow.tStat.toFixed(3) : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-700">
                          {bootRow ? bootRow.pValue.toFixed(4) : '—'}
                        </td>
                        <td className="py-2.5 px-2.5 text-right tabular-nums text-slate-600 text-xs">
                          {bootRow
                            ? `[${bootRow.ciLow.toFixed(3)}, ${bootRow.ciHigh.toFixed(3)}]`
                            : '—'}
                        </td>
                        <td className="py-2.5 pl-2.5 text-center">
                          {bootRow ? (
                            <span
                              className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                bootRow.significant
                                  ? 'bg-orange-100 text-orange-900'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {bootRow.significant ? `Signifikan (${bootRow.sig})` : 'Tidak Sig. (ns)'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                              Belum Uji
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Tabel R² per Konstruk Endogen */}
            <div className="border-t border-slate-200 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2.5">
                Koefisien Determinasi Konstruk Endogen (R² &amp; R² Adjusted)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                {endogenousNames.map((cName) => (
                  <div
                    key={cName}
                    className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200"
                  >
                    <div className="text-xs font-bold text-slate-900">{cName}</div>
                    <div className="text-base font-bold text-orange-700 tabular-nums mt-0.5">
                      R² = {plsResult.r2[cName].toFixed(4)}
                    </div>
                    <div className="text-xs text-slate-600 tabular-nums">
                      Adj = {plsResult.r2Adj[cName].toFixed(4)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: OUTER MODEL */}
        {subTab === 'outer' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Reliabilitas &amp; Validitas Konvergen Tingkat Konstruk
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="py-2 px-3 font-semibold">Konstruk</th>
                      <th className="py-2 px-3 font-semibold text-center">Mode</th>
                      <th className="py-2 px-3 font-semibold text-right">Cronbach&apos;s α</th>
                      <th className="py-2 px-3 font-semibold text-right">Composite Rel. (ρc ≥ 0.70)</th>
                      <th className="py-2 px-3 font-semibold text-right">AVE (≥ 0.50)</th>
                      <th className="py-2 px-3 font-semibold text-right">Max VIF (&lt; 5)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {spec.constructs.map((c) => {
                      const alphaVal = plsResult.cronbachAlpha[c.name];
                      const crVal = plsResult.cr[c.name];
                      const aveVal = plsResult.ave[c.name];
                      const maxVif = Math.max(...(plsResult.vif[c.name] ?? [1]));

                      return (
                        <tr key={c.name}>
                          <td className="py-2 px-3 font-bold text-slate-900">{c.name}</td>
                          <td className="py-2 px-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded font-semibold ${
                                c.mode === 'A'
                                  ? 'bg-orange-100 text-orange-900'
                                  : 'bg-amber-200 text-slate-900'
                              }`}
                            >
                              Mode {c.mode}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right tabular-nums">
                            {Number.isNaN(alphaVal) ? 'N/A (Formatif)' : alphaVal.toFixed(4)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right tabular-nums font-semibold ${
                              Number.isNaN(crVal)
                                ? 'text-slate-500 font-normal'
                                : crVal >= 0.7
                                  ? 'text-emerald-800'
                                  : 'text-red-700'
                            }`}
                          >
                            {Number.isNaN(crVal) ? 'N/A' : crVal.toFixed(4)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right tabular-nums font-semibold ${
                              Number.isNaN(aveVal)
                                ? 'text-slate-500 font-normal'
                                : aveVal >= 0.5
                                  ? 'text-emerald-800'
                                  : 'text-red-700'
                            }`}
                          >
                            {Number.isNaN(aveVal) ? 'N/A' : aveVal.toFixed(4)}
                          </td>
                          <td
                            className={`py-2 px-3 text-right tabular-nums font-semibold ${
                              maxVif < 5 ? 'text-slate-800' : 'text-red-700'
                            }`}
                          >
                            {maxVif.toFixed(3)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Outer Loadings (λ), Outer Weights (w), &amp; Kolinearitas (VIF) per Indikator
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="py-2 px-3 font-semibold">Konstruk</th>
                      <th className="py-2 px-3 font-semibold">Indikator</th>
                      <th className="py-2 px-3 font-semibold text-center">Mode</th>
                      <th className="py-2 px-3 font-semibold text-right">Loading (λ ≥ 0.70)</th>
                      <th className="py-2 px-3 font-semibold text-right">λ²</th>
                      <th className="py-2 px-3 font-semibold text-right">Weight (w)</th>
                      <th className="py-2 px-3 font-semibold text-right">p-value Boot</th>
                      <th className="py-2 px-3 font-semibold text-right">VIF (&lt; 5)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {spec.constructs.flatMap((c) => {
                      const loads = plsResult.loadings[c.name] ?? [];
                      const wts = plsResult.weights[c.name] ?? [];
                      const vifs = plsResult.vif[c.name] ?? [];
                      const bootOutRows = bootResult?.outer[c.name] ?? [];

                      return c.indicators.map((indName, idx) => {
                        const lam = loads[idx] ?? 0;
                        const wt = wts[idx] ?? 0;
                        const vifVal = vifs[idx] ?? 1;
                        const bootRow = bootOutRows[idx];

                        return (
                          <tr key={`${c.name}-${indName}`} className="hover:bg-orange-50/30">
                            <td className="py-2 px-3 font-semibold text-slate-900">{c.name}</td>
                            <td className="py-2 px-3 font-medium text-slate-800">{indName}</td>
                            <td className="py-2 px-3 text-center text-slate-600">{c.mode}</td>
                            <td
                              className={`py-2 px-3 text-right tabular-nums font-semibold ${
                                c.mode === 'B'
                                  ? 'text-slate-700'
                                  : Math.abs(lam) >= 0.7
                                    ? 'text-emerald-800'
                                    : 'text-amber-800'
                              }`}
                            >
                              {lam.toFixed(4)}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                              {(lam * lam).toFixed(4)}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-800">
                              {wt.toFixed(4)}
                            </td>
                            <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                              {!bootRow
                                ? '—'
                                : bootRow.isSingleIndicator
                                  ? '— (1 ind.)'
                                  : `${bootRow.pValue.toFixed(4)} ${bootRow.sig}`}
                            </td>
                            <td
                              className={`py-2 px-3 text-right tabular-nums ${
                                vifVal >= 5 ? 'text-red-700 font-bold' : 'text-slate-700'
                              }`}
                            >
                              {vifVal.toFixed(3)}
                            </td>
                          </tr>
                        );
                      });
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 3: VALIDITAS DISKRIMINAN */}
        {subTab === 'discriminant' && (
          <div className="space-y-6">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Kriteria Fornell–Larcker (Diagonal = √AVE, Off-Diagonal = Korelasi Antar Konstruk)
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                      <th className="py-2 px-3 font-semibold">Konstruk</th>
                      {plsResult.constructNames.map((cn) => (
                        <th key={cn} className="py-2 px-3 font-semibold text-right">
                          {cn}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {plsResult.constructNames.map((rowName, rIdx) => (
                      <tr key={rowName}>
                        <td className="py-2 px-3 font-bold text-slate-900">{rowName}</td>
                        {plsResult.constructNames.map((_, cIdx) => {
                          if (cIdx > rIdx) {
                            return <td key={cIdx} className="py-2 px-3 text-right text-slate-300">—</td>;
                          }
                          const val = plsResult.fornellLarcker[rIdx]?.[cIdx] ?? Number.NaN;
                          const isDiag = rIdx === cIdx;
                          return (
                            <td
                              key={cIdx}
                              className={`py-2 px-3 text-right tabular-nums ${
                                isDiag
                                  ? 'font-bold bg-orange-50 text-orange-900'
                                  : 'text-slate-700'
                              }`}
                            >
                              {Number.isNaN(val) ? 'N/A (B)' : val.toFixed(4)}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                Matriks Cross-Loadings (Korelasi Indikator terhadap Seluruh Konstruk)
              </h3>
              <div className="overflow-x-auto border border-slate-200 rounded-xl max-h-80">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-700">
                    <tr>
                      <th className="py-2 px-3 font-semibold">Indikator</th>
                      {plsResult.constructNames.map((cn) => (
                        <th key={cn} className="py-2 px-3 font-semibold text-right">
                          {cn}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {spec.constructs.flatMap((c) =>
                      c.indicators.map((ind) => (
                        <tr key={ind}>
                          <td className="py-1.5 px-3 font-semibold text-slate-900">
                            {ind}{' '}
                            <span className="text-slate-500 font-normal">({c.name})</span>
                          </td>
                          {plsResult.constructNames.map((targetC) => {
                            const val = plsResult.crossLoadings[ind]?.[targetC] ?? 0;
                            const isOwn = targetC === c.name;
                            return (
                              <td
                                key={targetC}
                                className={`py-1.5 px-3 text-right tabular-nums ${
                                  isOwn
                                    ? 'font-bold bg-orange-50 text-orange-900'
                                    : 'text-slate-600'
                                }`}
                              >
                                {val.toFixed(4)}
                              </td>
                            );
                          })}
                        </tr>
                      )),
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
