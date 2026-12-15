import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  GitFork,
  Info,
} from 'lucide-react';
import type {
  EndogenousResidualDiag,
  HeterogeneityDiagnosticResult,
  PreScreenRow,
} from '../engine/types';

interface HeterogeneityDiagnosticsSectionProps {
  diagnostics: HeterogeneityDiagnosticResult | null;
  clusterMethod: 'kmeans' | 'ward';
  onChangeClusterMethod: (m: 'kmeans' | 'ward') => void;
  nMin: number;
  onChangeNMin: (val: number) => void;
  onProceedToSegment: (targetTab: 'ga' | 'sa', recommendedK: number) => void;
}

function ResidualHistogramSvg({ diag }: { diag: EndogenousResidualDiag }) {
  const bins = diag.histogram;
  if (bins.length === 0) return null;

  const w = 520;
  const h = 230;
  const padL = 40;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxY = Math.max(
    1,
    ...bins.map((b) => Math.max(b.count, b.normalDensity)),
  ) * 1.12;

  const barW = plotW / bins.length;
  const curvePts = bins
    .map((b, idx) => {
      const cx = padL + (idx + 0.5) * barW;
      const cy = padT + plotH - (b.normalDensity / maxY) * plotH;
      return `${idx === 0 ? 'M' : 'L'} ${cx.toFixed(1)} ${cy.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto bg-white rounded-xl border border-slate-200">
      {/* Garis sumbu & grid horizontal */}
      {[0, 0.5, 1].map((frac) => {
        const y = padT + plotH - frac * plotH;
        const val = Math.round(frac * maxY);
        return (
          <g key={frac}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
            <text
              x={padL - 6}
              y={y + 4}
              textAnchor="end"
              fill="#64748B"
              fontSize="10.5"
              fontFamily="system-ui, sans-serif"
            >
              {val}
            </text>
          </g>
        );
      })}

      {/* Batang Histogram */}
      {bins.map((b, idx) => {
        const barH = (b.count / maxY) * plotH;
        const bx = padL + idx * barW + 2;
        const by = padT + plotH - barH;
        return (
          <rect
            key={idx}
            x={bx}
            y={by}
            width={Math.max(4, barW - 4)}
            height={barH}
            rx="2"
            fill="#C2410C"
            fillOpacity="0.82"
          />
        );
      })}

      {/* Kurva Normal Referensi */}
      <path d={curvePts} fill="none" stroke="#0F172A" strokeWidth="2.2" />

      {/* Sumbu X */}
      <line x1={padL} y1={padT + plotH} x2={w - padR} y2={padT + plotH} stroke="#94A3B8" />
      <text
        x={padL}
        y={h - 10}
        textAnchor="start"
        fill="#64748B"
        fontSize="10.5"
        fontFamily="system-ui, sans-serif"
      >
        {bins[0].binStart.toFixed(2)}
      </text>
      <text
        x={padL + plotW / 2}
        y={h - 10}
        textAnchor="middle"
        fill="#475569"
        fontSize="11"
        fontWeight="600"
        fontFamily="system-ui, sans-serif"
      >
        Residual Struktural ({diag.construct})
      </text>
      <text
        x={w - padR}
        y={h - 10}
        textAnchor="end"
        fill="#64748B"
        fontSize="10.5"
        fontFamily="system-ui, sans-serif"
      >
        {bins[bins.length - 1].binEnd.toFixed(2)}
      </text>
    </svg>
  );
}

function ElbowChartSvg({ rows }: { rows: PreScreenRow[] }) {
  const validRows = rows.filter((r) => r.valid && Number.isFinite(r.totalRss));
  if (validRows.length === 0) {
    return (
      <div className="h-52 flex items-center justify-center border border-slate-200 rounded-xl text-xs text-slate-600 bg-slate-50">
        Sampel terlalu kecil untuk membagi K ≥ 2 dengan batas n_min saat ini.
      </div>
    );
  }

  const w = 520;
  const h = 230;
  const padL = 56;
  const padR = 54;
  const padT = 24;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const rssVals = validRows.map((r) => r.totalRss);
  const aicVals = validRows.map((r) => r.aic3);
  const minRss = Math.min(...rssVals) * 0.95;
  const maxRss = Math.max(...rssVals) * 1.04;
  const minAic = Math.min(...aicVals) - 5;
  const maxAic = Math.max(...aicVals) + 5;

  const mapX = (k: number) => padL + ((k - 1) / 3) * plotW;
  const mapRssY = (v: number) =>
    padT + plotH - ((v - minRss) / Math.max(1e-6, maxRss - minRss)) * plotH;
  const mapAicY = (v: number) =>
    padT + plotH - ((v - minAic) / Math.max(1e-6, maxAic - minAic)) * plotH;

  const rssPath = validRows
    .map((r, i) => `${i === 0 ? 'M' : 'L'} ${mapX(r.k).toFixed(1)} ${mapRssY(r.totalRss).toFixed(1)}`)
    .join(' ');
  const aicPath = validRows
    .map((r, i) => `${i === 0 ? 'M' : 'L'} ${mapX(r.k).toFixed(1)} ${mapAicY(r.aic3).toFixed(1)}`)
    .join(' ');

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto bg-white rounded-xl border border-slate-200">
      {[0, 0.5, 1].map((frac) => {
        const y = padT + plotH - frac * plotH;
        const rssTick = minRss + frac * (maxRss - minRss);
        return (
          <g key={frac}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
            <text
              x={padL - 6}
              y={y + 4}
              textAnchor="end"
              fill="#C2410C"
              fontSize="10.5"
              fontWeight="600"
              fontFamily="system-ui, sans-serif"
            >
              {rssTick.toFixed(0)}
            </text>
          </g>
        );
      })}

      {/* Sumbu X K = 1..4 */}
      {[1, 2, 3, 4].map((k) => (
        <text
          key={k}
          x={mapX(k)}
          y={h - 10}
          textAnchor="middle"
          fill="#334155"
          fontSize="11"
          fontWeight="600"
          fontFamily="system-ui, sans-serif"
        >
          K = {k}
        </text>
      ))}

      {/* Kurva AIC3 (Garis putus-putus Charcoal) */}
      <path d={aicPath} fill="none" stroke="#0F172A" strokeWidth="2" strokeDasharray="5 4" />
      {validRows.map((r) => (
        <circle
          key={`aic-${r.k}`}
          cx={mapX(r.k)}
          cy={mapAicY(r.aic3)}
          r="4"
          fill="#0F172A"
        />
      ))}

      {/* Kurva Total RSS (Garis solid Burnt Orange) */}
      <path d={rssPath} fill="none" stroke="#C2410C" strokeWidth="2.5" />
      {validRows.map((r) => (
        <circle
          key={`rss-${r.k}`}
          cx={mapX(r.k)}
          cy={mapRssY(r.totalRss)}
          r="5"
          fill="#C2410C"
          stroke="#FFFFFF"
          strokeWidth="1.5"
        />
      ))}

      {/* Legenda mini */}
      <text
        x={w - padR}
        y={14}
        textAnchor="end"
        fill="#0F172A"
        fontSize="10.5"
        fontWeight="600"
        fontFamily="system-ui, sans-serif"
      >
        ── Total RSS (Kiri)   --- AIC3 (Kanan)
      </text>
    </svg>
  );
}

export function HeterogeneityDiagnosticsSection({
  diagnostics,
  clusterMethod,
  onChangeClusterMethod,
  nMin,
  onChangeNMin,
  onProceedToSegment,
}: HeterogeneityDiagnosticsSectionProps) {
  const [selectedEndo, setSelectedEndo] = useState<string>('');

  useEffect(() => {
    if (diagnostics && diagnostics.endogenous.length > 0) {
      if (!diagnostics.endogenous.some((d) => d.construct === selectedEndo)) {
        setSelectedEndo(diagnostics.endogenous[0].construct);
      }
    }
  }, [diagnostics, selectedEndo]);

  if (!diagnostics) return null;

  const activeEndo =
    diagnostics.endogenous.find((d) => d.construct === selectedEndo) ??
    diagnostics.endogenous[0] ??
    null;

  const bannerTheme =
    diagnostics.severity === 'kuat'
      ? 'bg-orange-50 border-orange-300 text-orange-950'
      : diagnostics.severity === 'sedang'
        ? 'bg-amber-50 border-amber-300 text-amber-950'
        : 'bg-emerald-50 border-emerald-200 text-emerald-950';

  const BannerIcon =
    diagnostics.severity === 'kuat'
      ? AlertTriangle
      : diagnostics.severity === 'sedang'
        ? Info
        : CheckCircle2;

  return (
    <section className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase tracking-wider text-orange-700">
            Bagian 4 — Diagnostik Unobserved Heterogeneity &amp; Pre-Screening K
          </div>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5">
            Pemeriksaan Indikasi Segmen Tersembunyi Sebelum Menjalankan GA &amp; SA
          </h2>
        </div>

        <span className="px-3 py-1.5 rounded-lg bg-orange-100 text-orange-900 text-xs font-bold">
          Rekomendasi Kandidat: K = {diagnostics.recommendedK}
        </span>
      </div>

      {/* Banner Status Otomatis */}
      <div className="px-5 sm:px-6 pt-5">
        <div className={`rounded-xl border p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${bannerTheme}`}>
          <div className="flex items-start gap-3">
            <BannerIcon className="w-5 h-5 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-bold">{diagnostics.summaryText}</div>
              {diagnostics.flags.length > 0 && (
                <ul className="mt-1.5 space-y-0.5 text-xs opacity-90">
                  {diagnostics.flags.map((f, idx) => (
                    <li key={idx}>• {f}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onProceedToSegment('ga', Math.max(2, diagnostics.recommendedK))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-orange-700 hover:bg-orange-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <GitFork className="w-3.5 h-3.5" />
              Uji K={Math.max(2, diagnostics.recommendedK)} di Tab GA
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onProceedToSegment('sa', Math.max(2, diagnostics.recommendedK))}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Uji K={Math.max(2, diagnostics.recommendedK)} di Tab SA
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Grid Dua Kolom Rata: Plot Residual vs Grafik Elbow */}
      <div className="px-5 sm:px-6 py-5 grid grid-cols-1 lg:grid-cols-2 gap-6 border-b border-slate-200">
        {/* Kiri: Distribusi Residual Struktural */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              1. Distribusi Residual Struktural Model Agregat
            </h3>
            <div className="flex flex-wrap gap-1">
              {diagnostics.endogenous.map((d) => (
                <button
                  key={d.construct}
                  type="button"
                  onClick={() => setSelectedEndo(d.construct)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                    activeEndo?.construct === d.construct
                      ? 'bg-orange-700 border-orange-800 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-orange-700'
                  }`}
                >
                  {d.construct}
                </button>
              ))}
            </div>
          </div>

          {activeEndo && (
            <>
              <ResidualHistogramSvg diag={activeEndo} />
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-600">Bimodality (BC)</div>
                  <div
                    className={`font-bold tabular-nums mt-0.5 ${
                      activeEndo.bimodalityCoef > 0.555 ? 'text-orange-700' : 'text-slate-900'
                    }`}
                  >
                    {activeEndo.bimodalityCoef.toFixed(3)}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-600">Jarque–Bera p</div>
                  <div
                    className={`font-bold tabular-nums mt-0.5 ${
                      activeEndo.jbP < 0.05 ? 'text-orange-700' : 'text-slate-900'
                    }`}
                  >
                    {activeEndo.jbP.toFixed(4)}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-600">White / BP p</div>
                  <div
                    className={`font-bold tabular-nums mt-0.5 ${
                      activeEndo.bpP < 0.05 ? 'text-orange-700' : 'text-slate-900'
                    }`}
                  >
                    {activeEndo.bpP.toFixed(4)}
                  </div>
                </div>
                <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-slate-600">Cancellation</div>
                  <div
                    className={`font-bold mt-0.5 ${
                      diagnostics.cancellationSuspected ? 'text-orange-700' : 'text-slate-900'
                    }`}
                  >
                    {diagnostics.cancellationSuspected ? 'Terindikasi' : 'Aman'}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Kanan: Kurva Elbow Total RSS & AIC3 */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900">
              2. Kurva Elbow Pre-Screening (K = 1 s.d. 4)
            </h3>

            <div className="flex items-center gap-2 text-xs">
              <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => onChangeClusterMethod('kmeans')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    clusterMethod === 'kmeans'
                      ? 'bg-orange-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  K-Means
                </button>
                <button
                  type="button"
                  onClick={() => onChangeClusterMethod('ward')}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                    clusterMethod === 'ward'
                      ? 'bg-orange-700 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Ward
                </button>
              </div>

              <label className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                n_min:
                <input
                  type="number"
                  min={4}
                  max={50}
                  value={nMin}
                  onChange={(e) => onChangeNMin(Math.max(4, Number(e.target.value) || 6))}
                  className="w-14 px-2 py-1 rounded-md border border-slate-300 text-xs tabular-nums"
                />
              </label>
            </div>
          </div>

          <ElbowChartSvg rows={diagnostics.preScreening} />
          <p className="text-xs text-slate-600">
            Titik siku (<em>elbow</em>) penurunan Total RSS disertai AIC3/CAIC terendah dan kenaikan{' '}
            <span className="font-semibold text-slate-800">ΔR²_weighted</span> yang besar menunjukkan
            kandidat jumlah segmen optimal untuk dioptimalkan oleh PLS-GAS &amp; PLS-SA.
          </p>
        </div>
      </div>

      {/* Tabel Pre-Screening K = 1..4 */}
      <div className="px-5 sm:px-6 py-4 overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 text-slate-600">
              <th className="py-2 pr-3 font-semibold">K</th>
              <th className="py-2 px-2.5 font-semibold">Metode</th>
              <th className="py-2 px-2.5 font-semibold">Ukuran Segmen</th>
              <th className="py-2 px-2.5 font-semibold text-right">Total RSS</th>
              <th className="py-2 px-2.5 font-semibold text-right">R² Weighted</th>
              <th className="py-2 px-2.5 font-semibold text-right">ΔR²</th>
              <th className="py-2 px-2.5 font-semibold text-right">AIC3</th>
              <th className="py-2 px-2.5 font-semibold text-right">CAIC</th>
              <th className="py-2 px-2.5 font-semibold text-right">BIC</th>
              <th className="py-2 px-2.5 font-semibold text-right">VRC</th>
              <th className="py-2 pl-2.5 font-semibold text-right">Silhouette</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {diagnostics.preScreening.map((row) => {
              const isRec = row.k === diagnostics.recommendedK;
              return (
                <tr key={row.k} className={isRec ? 'bg-orange-50/70' : 'hover:bg-slate-50'}>
                  <td className="py-2 pr-3 font-bold text-slate-900">
                    K = {row.k}
                    {isRec && (
                      <span className="ml-1.5 px-1.5 py-0.5 rounded bg-orange-700 text-white font-semibold">
                        Kandidat
                      </span>
                    )}
                  </td>
                  <td className="py-2 px-2.5 text-slate-700">{row.method}</td>
                  <td className="py-2 px-2.5 text-slate-700 tabular-nums">
                    {row.counts.length > 0 ? row.counts.join(' / ') : 'Tidak valid (< n_min)'}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums font-semibold text-slate-900">
                    {row.valid ? row.totalRss.toFixed(2) : '—'}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-slate-800">
                    {row.valid ? row.r2Weighted.toFixed(4) : '—'}
                  </td>
                  <td
                    className={`py-2 px-2.5 text-right tabular-nums font-semibold ${
                      row.deltaR2 >= 0.08 ? 'text-emerald-800' : 'text-slate-600'
                    }`}
                  >
                    {row.valid ? (row.k === 1 ? '0.0000' : `+${row.deltaR2.toFixed(4)}`) : '—'}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-slate-800">
                    {row.valid ? row.aic3.toFixed(1) : '—'}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-slate-700">
                    {row.valid ? row.caic.toFixed(1) : '—'}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-slate-700">
                    {row.valid ? row.bic.toFixed(1) : '—'}
                  </td>
                  <td className="py-2 px-2.5 text-right tabular-nums text-slate-700">
                    {row.k === 1 ? '—' : Number.isFinite(row.vrc) ? row.vrc.toFixed(1) : '—'}
                  </td>
                  <td className="py-2 pl-2.5 text-right tabular-nums text-slate-700">
                    {row.k === 1 ? '—' : Number.isFinite(row.silhouette) ? row.silhouette.toFixed(3) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
