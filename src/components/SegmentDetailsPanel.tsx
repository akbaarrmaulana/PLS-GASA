import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import { GitBranch, MapPin, Play, ScatterChart } from 'lucide-react';
import { olsSolve } from '../engine/matrix';
import { bootstrapPlsFull } from '../engine/plsSem';
import type {
  BootstrapFullResult,
  PartitionEvalResult,
  PlsModelSpec,
  PlsResult,
} from '../engine/types';
import {
  type ConstructPos,
  type IndicatorSide,
  PathDiagramCanvas,
} from './PathDiagramCanvas';

interface SegmentDetailsPanelProps {
  spec: PlsModelSpec;
  baseResult: PlsResult;
  rows: Record<string, number | string>[];
  idColumn?: string;
  partition: number[];
  evalRes: PartitionEvalResult;
  methodLabel: string;
  nBoot: number;
  onChangeNBoot: (n: number) => void;
  constructPositions: Record<string, ConstructPos>;
  onChangeConstructPositions: React.Dispatch<React.SetStateAction<Record<string, ConstructPos>>>;
  indicatorSides: Record<string, IndicatorSide>;
  onUpdateIndicatorSide: (constructName: string, side: IndicatorSide) => void;
  seed?: number;
}

const SEG_COLORS = ['#C2410C', '#0F766E', '#D97706', '#334155', '#BE123C'];

export function SegmentDetailsPanel({
  spec,
  baseResult,
  rows,
  idColumn,
  partition,
  evalRes,
  methodLabel,
  nBoot,
  onChangeNBoot,
  constructPositions,
  onChangeConstructPositions,
  indicatorSides,
  onUpdateIndicatorSide,
  seed = 42,
}: SegmentDetailsPanelProps) {
  const kSegments = evalRes.counts.length;
  const [selectedSeg, setSelectedSeg] = useState<number>(0);
  const [draftNBoot, setDraftNBoot] = useState<string>(String(nBoot));
  const [segBootCache, setSegBootCache] = useState<Record<number, BootstrapFullResult>>({});
  const [bootTestedN, setBootTestedN] = useState<number | null>(null);

  useEffect(() => {
    setDraftNBoot(String(nBoot));
  }, [nBoot]);

  // Bersihkan hasil bootstrap segmen lama bila partisi atau model berubah
  useEffect(() => {
    setSegBootCache({});
    setBootTestedN(null);
  }, [evalRes, partition, spec]);

  const handleRunSegmentBootstrap = () => {
    const parsed = Math.round(Number(draftNBoot));
    const clamped = Number.isFinite(parsed) ? Math.min(5000, Math.max(20, parsed)) : 100;
    setDraftNBoot(String(clamped));
    if (clamped !== nBoot) onChangeNBoot(clamped);

    const nextCache: Record<number, BootstrapFullResult> = {};
    for (let g = 0; g < kSegments; g++) {
      const segRows = rows.filter((_, i) => partition[i] === g);
      const segRes = evalRes.segments[g];
      if (segRows.length >= 4 && segRes) {
        nextCache[g] = bootstrapPlsFull(segRows, spec, segRes, clamped, 0.05, seed + g);
      }
    }
    setSegBootCache(nextCache);
    setBootTestedN(clamped);
  };

  const constructNames = spec.constructs.map((c) => c.name);
  const [xConstruct, setXConstruct] = useState<string>(constructNames[0] ?? '');
  const [yConstruct, setYConstruct] = useState<string>(
    constructNames[constructNames.length - 1] ?? constructNames[0] ?? '',
  );

  const safeSeg = selectedSeg < kSegments ? selectedSeg : 0;
  const segResult = evalRes.segments[safeSeg] ?? null;

  const validX = constructNames.includes(xConstruct) ? xConstruct : constructNames[0];
  const validY = constructNames.includes(yConstruct)
    ? yConstruct
    : constructNames[constructNames.length - 1];

  // Siapkan data scatter plot 2D berbasis skor laten agregat per observasi + garis regresi OLS per segmen
  const scatterData = useMemo(() => {
    const xIdx = baseResult.constructNames.indexOf(validX);
    const yIdx = baseResult.constructNames.indexOf(validY);
    if (xIdx === -1 || yIdx === -1) return null;

    const pts = baseResult.scores.map((row, i) => ({
      x: row[xIdx],
      y: row[yIdx],
      seg: partition[i] ?? 0,
      idLabel: idColumn ? String(rows[i]?.[idColumn] ?? i + 1) : `#${i + 1}`,
    }));

    const xVals = pts.map((p) => p.x);
    const yVals = pts.map((p) => p.y);
    const minX = Math.min(-2.5, ...xVals) - 0.2;
    const maxX = Math.max(2.5, ...xVals) + 0.2;
    const minY = Math.min(-2.5, ...yVals) - 0.2;
    const maxY = Math.max(2.5, ...yVals) + 0.2;

    const regLines = Array.from({ length: kSegments }, (_, g) => {
      const sub = pts.filter((p) => p.seg === g);
      if (sub.length < 3) return null;
      const X = sub.map((p) => [1, p.x]);
      const y = sub.map((p) => p.y);
      const [b0, b1] = olsSolve(X, y, 1e-6);
      return {
        seg: g,
        yLeft: b0 + b1 * minX,
        yRight: b0 + b1 * maxX,
        slope: b1,
      };
    });

    return { pts, minX, maxX, minY, maxY, regLines };
  }, [baseResult, partition, validX, validY, kSegments, idColumn, rows]);

  // Daftar anggota wilayah bila ada idColumn (contoh: 38 kab/kota TBC Jatim)
  const memberLists = useMemo(() => {
    if (!idColumn) return null;
    return Array.from({ length: kSegments }, (_, g) => {
      const names: string[] = [];
      for (let i = 0; i < partition.length; i++) {
        if (partition[i] === g) names.push(String(rows[i]?.[idColumn] ?? i + 1));
      }
      return names;
    });
  }, [idColumn, kSegments, partition, rows]);

  return (
    <div className="space-y-6 pt-5 border-t border-slate-200">
      {/* 1. Path Diagram Per Segmen */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-orange-700" />
            Path Diagram Hasil {methodLabel} Per Segmen
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-300 bg-slate-50 text-xs">
              <label htmlFor={`seg-nboot-${methodLabel}`} className="font-semibold text-slate-700">
                n_bootstrap:
              </label>
              <input
                id={`seg-nboot-${methodLabel}`}
                type="number"
                min={20}
                max={5000}
                step={50}
                value={draftNBoot}
                onChange={(e) => setDraftNBoot(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRunSegmentBootstrap();
                }}
                className="w-16 px-1.5 py-0.5 rounded border border-slate-300 bg-white font-bold text-right tabular-nums text-slate-900"
              />
              <button
                type="button"
                onClick={handleRunSegmentBootstrap}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-orange-700 hover:bg-orange-800 text-white font-semibold cursor-pointer"
              >
                <Play className="w-3 h-3" />
                Uji Hipotesis
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {evalRes.counts.map((cnt, g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setSelectedSeg(g)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                    safeSeg === g
                      ? 'bg-orange-700 border-orange-800 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:border-orange-700'
                  }`}
                >
                  Segmen {g + 1} (n = {cnt})
                </button>
              ))}
            </div>
          </div>
        </div>

        <PathDiagramCanvas
          spec={spec}
          plsResult={segResult}
          bootResult={segBootCache[safeSeg] ?? null}
          positions={constructPositions}
          onChangePositions={onChangeConstructPositions}
          indicatorSides={indicatorSides}
          onUpdateIndicatorSide={onUpdateIndicatorSide}
          layoutKey={`${methodLabel}-seg-${kSegments}-${spec.constructs.length}`}
          readOnly
        />

        {segBootCache[safeSeg] && (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-bold text-slate-800">
              Hasil Uji Hipotesis Bootstrap Segmen {safeSeg + 1} (n_bootstrap = {bootTestedN})
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                    <th className="py-2 px-3 font-semibold">Jalur</th>
                    <th className="py-2 px-2.5 font-semibold text-right">Beta (β)</th>
                    <th className="py-2 px-2.5 font-semibold text-right">SE Boot</th>
                    <th className="py-2 px-2.5 font-semibold text-right">t-stat</th>
                    <th className="py-2 px-2.5 font-semibold text-right">p-value</th>
                    <th className="py-2 px-2.5 font-semibold text-right">95% CI</th>
                    <th className="py-2 px-3 font-semibold text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {segBootCache[safeSeg].paths.map((r) => (
                    <tr key={r.path}>
                      <td className="py-1.5 px-3 font-semibold text-slate-900">{r.path}</td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums font-semibold">
                        {r.betaOriginal.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums text-slate-700">
                        {r.bootSe.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums text-slate-700">
                        {r.tStat.toFixed(3)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums text-slate-700">
                        {r.pValue.toFixed(4)}
                      </td>
                      <td className="py-1.5 px-2.5 text-right tabular-nums text-slate-600">
                        [{r.ciLow.toFixed(3)}, {r.ciHigh.toFixed(3)}]
                      </td>
                      <td className="py-1.5 px-3 text-center">
                        <span
                          className={`inline-flex px-2 py-0.5 rounded-full font-semibold ${
                            r.significant
                              ? 'bg-orange-100 text-orange-900'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {r.significant ? `Sig. (${r.sig})` : 'Tidak Sig. (ns)'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 2. Tabel Perbandingan Koefisien Jalur Agregat vs Segmen 1..K */}
      <div className="space-y-2">
        <h3 className="text-sm font-bold text-slate-900">
          Perbandingan Koefisien Jalur (β) &amp; Kualitas Segmen
        </h3>
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <th className="py-2 px-3 font-semibold">Jalur / Metrik</th>
                <th className="py-2 px-3 font-semibold text-right">SEM Biasa (Agregat)</th>
                {evalRes.counts.map((cnt, g) => (
                  <th key={g} className="py-2 px-3 font-semibold text-right">
                    Segmen {g + 1} (n={cnt})
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {spec.paths.map((p) => {
                const key = `${p.from}->${p.to}`;
                return (
                  <tr key={key} className="hover:bg-orange-50/30">
                    <td className="py-2 px-3 font-semibold text-slate-900">{key}</td>
                    <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                      {(baseResult.paths[key] ?? 0).toFixed(4)}
                    </td>
                    {evalRes.counts.map((_, g) => (
                      <td key={g} className="py-2 px-3 text-right tabular-nums font-semibold text-slate-900">
                        {(evalRes.segments[g]?.paths[key] ?? 0).toFixed(4)}
                      </td>
                    ))}
                  </tr>
                );
              })}

              <tr className="bg-slate-50/70 font-semibold">
                <td className="py-2 px-3 text-slate-800">Mean R² (Inner)</td>
                <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                  {baseResult.meanR2.toFixed(4)}
                </td>
                {evalRes.counts.map((_, g) => (
                  <td key={g} className="py-2 px-3 text-right tabular-nums text-orange-800">
                    {(evalRes.segments[g]?.meanR2 ?? 0).toFixed(4)}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="py-2 px-3 text-slate-700">GoF Tenenhaus</td>
                <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                  {baseResult.gof.toFixed(4)}
                </td>
                {evalRes.counts.map((_, g) => (
                  <td key={g} className="py-2 px-3 text-right tabular-nums text-slate-800">
                    {(evalRes.segments[g]?.gof ?? 0).toFixed(4)}
                  </td>
                ))}
              </tr>

              <tr>
                <td className="py-2 px-3 text-slate-700">SRMR</td>
                <td className="py-2 px-3 text-right tabular-nums text-slate-700">
                  {baseResult.srmr.toFixed(4)}
                </td>
                {evalRes.counts.map((_, g) => (
                  <td key={g} className="py-2 px-3 text-right tabular-nums text-slate-800">
                    {(evalRes.segments[g]?.srmr ?? 0).toFixed(4)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Scatter Plot 2D Anggota Segmen + Garis Slope OLS */}
      {scatterData && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <ScatterChart className="w-4 h-4 text-orange-700" />
              Sebaran 2D Skor Laten &amp; Perbedaan Slope Antar Segmen
            </h3>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <label className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                Sumbu X:
                <select
                  value={validX}
                  onChange={(e) => setXConstruct(e.target.value)}
                  className="px-2 py-1 rounded-md border border-slate-300 bg-white font-medium text-slate-900"
                >
                  {constructNames.map((cn) => (
                    <option key={cn} value={cn}>
                      {cn}
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex items-center gap-1 text-slate-700 font-semibold">
                Sumbu Y:
                <select
                  value={validY}
                  onChange={(e) => setYConstruct(e.target.value)}
                  className="px-2 py-1 rounded-md border border-slate-300 bg-white font-medium text-slate-900"
                >
                  {constructNames.map((cn) => (
                    <option key={cn} value={cn}>
                      {cn}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-8">
              {(() => {
                const w = 620;
                const h = 280;
                const padL = 46;
                const padR = 20;
                const padT = 20;
                const padB = 34;
                const pW = w - padL - padR;
                const pH = h - padT - padB;
                const mx = (v: number) =>
                  padL + ((v - scatterData.minX) / (scatterData.maxX - scatterData.minX)) * pW;
                const my = (v: number) =>
                  padT + pH - ((v - scatterData.minY) / (scatterData.maxY - scatterData.minY)) * pH;

                return (
                  <svg
                    viewBox={`0 0 ${w} ${h}`}
                    className="w-full h-auto bg-white rounded-xl border border-slate-200"
                  >
                    <line
                      x1={padL}
                      y1={my(0)}
                      x2={w - padR}
                      y2={my(0)}
                      stroke="#CBD5E1"
                      strokeDasharray="3 3"
                    />
                    <line
                      x1={mx(0)}
                      y1={padT}
                      x2={mx(0)}
                      y2={padT + pH}
                      stroke="#CBD5E1"
                      strokeDasharray="3 3"
                    />

                    {/* Garis tren OLS per segmen */}
                    {scatterData.regLines.map((rl) => {
                      if (!rl) return null;
                      const color = SEG_COLORS[rl.seg % SEG_COLORS.length];
                      return (
                        <line
                          key={`reg-${rl.seg}`}
                          x1={mx(scatterData.minX)}
                          y1={my(rl.yLeft)}
                          x2={mx(scatterData.maxX)}
                          y2={my(rl.yRight)}
                          stroke={color}
                          strokeWidth="2"
                          strokeOpacity="0.8"
                        />
                      );
                    })}

                    {/* Titik observasi */}
                    {scatterData.pts.map((pt, idx) => (
                      <circle
                        key={idx}
                        cx={mx(pt.x)}
                        cy={my(pt.y)}
                        r="3.8"
                        fill={SEG_COLORS[pt.seg % SEG_COLORS.length]}
                        fillOpacity="0.78"
                        stroke="#FFFFFF"
                        strokeWidth="0.8"
                      >
                        <title>{`${pt.idLabel} — Segmen ${pt.seg + 1} (${validX}=${pt.x.toFixed(2)}, ${validY}=${pt.y.toFixed(2)})`}</title>
                      </circle>
                    ))}

                    <text
                      x={padL + pW / 2}
                      y={h - 10}
                      textAnchor="middle"
                      fill="#475569"
                      fontSize="11"
                      fontWeight="600"
                      fontFamily="system-ui, sans-serif"
                    >
                      Skor Laten {validX}
                    </text>
                    <text
                      x={14}
                      y={padT + pH / 2}
                      textAnchor="middle"
                      transform={`rotate(-90 14 ${padT + pH / 2})`}
                      fill="#475569"
                      fontSize="11"
                      fontWeight="600"
                      fontFamily="system-ui, sans-serif"
                    >
                      {validY}
                    </text>
                  </svg>
                );
              })()}
            </div>

            <div className="lg:col-span-4 space-y-2">
              {evalRes.counts.map((cnt, g) => {
                const rl = scatterData.regLines[g];
                return (
                  <div
                    key={g}
                    className="px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-xs flex items-center justify-between"
                  >
                    <span className="inline-flex items-center gap-2 font-bold text-slate-900">
                      <span
                        className="w-3 h-3 rounded-full inline-block"
                        style={{ backgroundColor: SEG_COLORS[g % SEG_COLORS.length] }}
                      />
                      Segmen {g + 1} ({cnt} obs)
                    </span>
                    <span className="tabular-nums text-slate-700 font-medium">
                      Slope {rl ? rl.slope.toFixed(2) : '—'}
                    </span>
                  </div>
                );
              })}

              {memberLists && (
                <div className="p-3 rounded-xl border border-slate-200 bg-white space-y-2 max-h-44 overflow-y-auto">
                  <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-orange-700" />
                    Anggota Wilayah Per Segmen
                  </div>
                  {memberLists.map((names, g) => (
                    <div key={g} className="text-xs text-slate-700">
                      <span className="font-bold text-slate-900">Segmen {g + 1}: </span>
                      <span>{names.join(', ')}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
