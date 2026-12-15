import type { GaHistoryPoint, SaHistoryPoint } from '../engine/types';

interface GaConvergenceChartProps {
  history: GaHistoryPoint[];
  stage1EndEval: number;
  aggregateObj?: number;
}

export function GaConvergenceChart({
  history,
  stage1EndEval,
  aggregateObj,
}: GaConvergenceChartProps) {
  if (history.length === 0) return null;

  const w = 680;
  const h = 250;
  const padL = 58;
  const padR = 24;
  const padT = 26;
  const padB = 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxEval = Math.max(10, ...history.map((p) => p.evals));
  const allVals = history.flatMap((p) => [p.bestObj, p.meanObj]);
  if (aggregateObj !== undefined && Number.isFinite(aggregateObj)) {
    allVals.push(aggregateObj);
  }
  const minY = Math.min(...allVals) * 0.96;
  const maxY = Math.max(...allVals) * 1.03;

  const mapX = (ev: number) => padL + (ev / maxEval) * plotW;
  const mapY = (v: number) =>
    padT + plotH - ((v - minY) / Math.max(1e-6, maxY - minY)) * plotH;

  const bestPath = history
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.evals).toFixed(1)} ${mapY(p.bestObj).toFixed(1)}`)
    .join(' ');
  const meanPath = history
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.evals).toFixed(1)} ${mapY(p.meanObj).toFixed(1)}`)
    .join(' ');

  const hasStage2 = history.some((p) => p.stage === 2);
  const splitX = mapX(stage1EndEval);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto bg-white rounded-xl border border-slate-200">
      {/* Grid & Y Ticks */}
      {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
        const y = padT + plotH - frac * plotH;
        const val = minY + frac * (maxY - minY);
        return (
          <g key={frac}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
            <text
              x={padL - 8}
              y={y + 4}
              textAnchor="end"
              fill="#475569"
              fontSize="11"
              fontFamily="system-ui, sans-serif"
            >
              {val.toFixed(1)}
            </text>
          </g>
        );
      })}

      {/* Referensi Agregat */}
      {aggregateObj !== undefined && Number.isFinite(aggregateObj) && (
        <g>
          <line
            x1={padL}
            y1={mapY(aggregateObj)}
            x2={w - padR}
            y2={mapY(aggregateObj)}
            stroke="#94A3B8"
            strokeWidth="1.4"
            strokeDasharray="6 4"
          />
          <text
            x={w - padR - 4}
            y={mapY(aggregateObj) - 5}
            textAnchor="end"
            fill="#64748B"
            fontSize="10.5"
            fontWeight="600"
            fontFamily="system-ui, sans-serif"
          >
            Agregat ({aggregateObj.toFixed(1)})
          </text>
        </g>
      )}

      {/* Pembatas Tahap 1 GA vs Tahap 2 Reassignment */}
      {hasStage2 && (
        <g>
          <line
            x1={splitX}
            y1={padT}
            x2={splitX}
            y2={padT + plotH}
            stroke="#0F766E"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          <text
            x={splitX + 5}
            y={padT + 12}
            textAnchor="start"
            fill="#0F766E"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="system-ui, sans-serif"
          >
            Tahap 2: Reassignment
          </text>
        </g>
      )}

      {/* Kurva Mean Populasi & Best */}
      <path d={meanPath} fill="none" stroke="#64748B" strokeWidth="1.8" strokeDasharray="4 3" />
      <path d={bestPath} fill="none" stroke="#C2410C" strokeWidth="2.8" />

      {/* Sumbu X */}
      <line x1={padL} y1={padT + plotH} x2={w - padR} y2={padT + plotH} stroke="#94A3B8" />
      {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
        const ev = Math.round(frac * maxEval);
        return (
          <text
            key={frac}
            x={mapX(ev)}
            y={h - 14}
            textAnchor="middle"
            fill="#475569"
            fontSize="11"
            fontFamily="system-ui, sans-serif"
          >
            {ev}
          </text>
        );
      })}

      {/* Legenda */}
      <text
        x={padL}
        y={15}
        textAnchor="start"
        fill="#0F172A"
        fontSize="11"
        fontWeight="700"
        fontFamily="system-ui, sans-serif"
      >
        ── Best RSS   - - Mean Populasi (Sumbu X: Evaluasi PLS)
      </text>
    </svg>
  );
}

interface SaConvergenceChartProps {
  history: SaHistoryPoint[];
  stage1EndEval: number;
  aggregateObj?: number;
}

export function SaConvergenceChart({
  history,
  stage1EndEval,
  aggregateObj,
}: SaConvergenceChartProps) {
  if (history.length === 0) return null;

  const w = 680;
  const h = 250;
  const padL = 58;
  const padR = 54;
  const padT = 26;
  const padB = 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const maxEval = Math.max(10, ...history.map((p) => p.evals));
  const objVals = history.flatMap((p) => [p.bestObj, p.currentObj]);
  if (aggregateObj !== undefined && Number.isFinite(aggregateObj)) {
    objVals.push(aggregateObj);
  }
  const minY = Math.min(...objVals) * 0.96;
  const maxY = Math.max(...objVals) * 1.03;

  const maxTemp = Math.max(1e-6, ...history.map((p) => p.temp));
  const minTemp = 0;

  const mapX = (ev: number) => padL + (ev / maxEval) * plotW;
  const mapY = (v: number) =>
    padT + plotH - ((v - minY) / Math.max(1e-6, maxY - minY)) * plotH;
  const mapTempY = (t: number) =>
    padT + plotH - ((t - minTemp) / Math.max(1e-6, maxTemp - minTemp)) * plotH;

  // Downsampling ringan bila evaluasi sangat banyak agar SVG tetap ringan
  const step = Math.max(1, Math.floor(history.length / 240));
  const sampled = history.filter((_, idx) => idx % step === 0 || idx === history.length - 1);

  const bestPath = sampled
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.evals).toFixed(1)} ${mapY(p.bestObj).toFixed(1)}`)
    .join(' ');
  const curPath = sampled
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.evals).toFixed(1)} ${mapY(p.currentObj).toFixed(1)}`)
    .join(' ');
  const tempPath = sampled
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${mapX(p.evals).toFixed(1)} ${mapTempY(p.temp).toFixed(1)}`)
    .join(' ');

  const hasStage2 = history.some((p) => p.stage === 2);
  const splitX = mapX(stage1EndEval);

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto bg-white rounded-xl border border-slate-200">
      {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
        const y = padT + plotH - frac * plotH;
        const val = minY + frac * (maxY - minY);
        const tempTick = frac * maxTemp;
        return (
          <g key={frac}>
            <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
            <text
              x={padL - 8}
              y={y + 4}
              textAnchor="end"
              fill="#C2410C"
              fontSize="11"
              fontFamily="system-ui, sans-serif"
            >
              {val.toFixed(1)}
            </text>
            <text
              x={w - padR + 8}
              y={y + 4}
              textAnchor="start"
              fill="#0F172A"
              fontSize="10.5"
              fontFamily="system-ui, sans-serif"
            >
              {tempTick.toFixed(1)}
            </text>
          </g>
        );
      })}

      {aggregateObj !== undefined && Number.isFinite(aggregateObj) && (
        <line
          x1={padL}
          y1={mapY(aggregateObj)}
          x2={w - padR}
          y2={mapY(aggregateObj)}
          stroke="#94A3B8"
          strokeWidth="1.3"
          strokeDasharray="6 4"
        />
      )}

      {hasStage2 && (
        <g>
          <line
            x1={splitX}
            y1={padT}
            x2={splitX}
            y2={padT + plotH}
            stroke="#0F766E"
            strokeWidth="1.5"
            strokeDasharray="4 4"
          />
          <text
            x={splitX + 5}
            y={padT + 12}
            textAnchor="start"
            fill="#0F766E"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="system-ui, sans-serif"
          >
            Tahap 2
          </text>
        </g>
      )}

      {/* Kurva Suhu T_t (Kanan) */}
      <path d={tempPath} fill="none" stroke="#0F172A" strokeWidth="1.6" strokeDasharray="5 4" />
      {/* Current RSS (Eksplorasi Metropolis) */}
      <path d={curPath} fill="none" stroke="#D97706" strokeWidth="1.4" strokeOpacity="0.85" />
      {/* Best-so-Far RSS */}
      <path d={bestPath} fill="none" stroke="#C2410C" strokeWidth="2.8" />

      <line x1={padL} y1={padT + plotH} x2={w - padR} y2={padT + plotH} stroke="#94A3B8" />
      {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
        const ev = Math.round(frac * maxEval);
        return (
          <text
            key={frac}
            x={mapX(ev)}
            y={h - 14}
            textAnchor="middle"
            fill="#475569"
            fontSize="11"
            fontFamily="system-ui, sans-serif"
          >
            {ev}
          </text>
        );
      })}

      <text
        x={padL}
        y={15}
        textAnchor="start"
        fill="#0F172A"
        fontSize="11"
        fontWeight="700"
        fontFamily="system-ui, sans-serif"
      >
        ── Best RSS   ── Current RSS (Metropolis)   - - Suhu T_t (Kanan)
      </text>
    </svg>
  );
}
