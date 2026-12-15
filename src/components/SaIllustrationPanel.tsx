import { useState } from 'react';
import { ChevronDown, ChevronUp, Flame, RefreshCw } from 'lucide-react';

export function SaIllustrationPanel() {
  const [open, setOpen] = useState(false);
  const [temp, setTemp] = useState<number>(4.0);
  const [deltaF, setDeltaF] = useState<number>(2.0);
  const [partition, setPartition] = useState<number[]>([0, 0, 0, 0, 0, 1, 1, 1, 1, 1]);
  const [lastLog, setLastLog] = useState<string>(
    'Klik tombol di bawah untuk mensimulasikan 1 usulan Neighbor Move & keputusan Metropolis.',
  );

  const metropolisProb = deltaF <= 0 ? 1 : Math.exp(-deltaF / Math.max(temp, 0.05));

  const handleProposeMove = () => {
    const idx = Math.floor(Math.random() * partition.length);
    const simulatedDelta = Number(((Math.random() * 5.0 - 1.2)).toFixed(2));
    const p = simulatedDelta <= 0 ? 1 : Math.exp(-simulatedDelta / Math.max(temp, 0.05));
    const u = Math.random();
    const accepted = u < p;

    setDeltaF(simulatedDelta);
    if (accepted) {
      setPartition((prev) => prev.map((v, i) => (i === idx ? 1 - v : v)));
      setLastLog(
        simulatedDelta <= 0
          ? `Obs #${idx + 1} pindah segmen: Δf = ${simulatedDelta} (< 0, turun) → LANGSUNG DITERIMA.`
          : `Obs #${idx + 1} pindah segmen: Δf = +${simulatedDelta} (uphill), P = ${(p * 100).toFixed(1)}%, u = ${(u * 100).toFixed(1)}% → DITERIMA (Metropolis lolos dari local optimum!).`,
      );
    } else {
      setLastLog(
        `Obs #${idx + 1} diusulkan pindah: Δf = +${simulatedDelta} (uphill), P = ${(p * 100).toFixed(1)}%, u = ${(u * 100).toFixed(1)}% → DITOLAK (partisi tetap).`,
      );
    }
  };

  // Kurva SVG P = exp(-df / T) untuk df in [0, 8]
  const w = 380;
  const h = 150;
  const padL = 38;
  const padR = 14;
  const padT = 14;
  const padB = 26;
  const pW = w - padL - padR;
  const pH = h - padT - padB;
  const maxDf = 8;

  const curvePts = Array.from({ length: 41 }, (_, i) => {
    const d = (i / 40) * maxDf;
    const prob = Math.exp(-d / Math.max(temp, 0.05));
    const x = padL + (d / maxDf) * pW;
    const y = padT + pH - prob * pH;
    return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
  }).join(' ');

  const clampedDf = Math.max(0, Math.min(maxDf, deltaF));
  const dotX = padL + (clampedDf / maxDf) * pW;
  const dotY = padT + pH - metropolisProb * pH;

  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <Flame className="w-4 h-4 text-orange-700" />
          <span className="text-sm font-bold text-slate-900">
            Ilustrasi Interaktif Mekanisme PLS-SA &amp; Kriteria Metropolis
          </span>
        </div>
        {open ? (
          <ChevronUp className="w-4 h-4 text-slate-600" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-600" />
        )}
      </button>

      {open && (
        <div className="px-5 pb-5 pt-3 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
          <div className="lg:col-span-6 space-y-3 text-xs">
            <div>
              <div className="flex justify-between font-semibold text-slate-800 mb-1">
                <span>Suhu Saat Ini (T)</span>
                <span className="tabular-nums text-orange-700">T = {temp.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={12}
                step={0.1}
                value={temp}
                onChange={(e) => setTemp(Number(e.target.value))}
                className="w-full accent-orange-700"
              />
            </div>

            <div>
              <div className="flex justify-between font-semibold text-slate-800 mb-1">
                <span>Kenaikan Total RSS (Δf = f′ − f)</span>
                <span className="tabular-nums text-slate-900">Δf = {deltaF.toFixed(2)}</span>
              </div>
              <input
                type="range"
                min={-1}
                max={8}
                step={0.2}
                value={deltaF}
                onChange={(e) => setDeltaF(Number(e.target.value))}
                className="w-full accent-orange-700"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-orange-50 border border-orange-200 rounded-xl px-3.5 py-2.5">
              <span className="font-semibold text-slate-800">
                Peluang Terima Metropolis: <strong className="text-orange-800 tabular-nums">{(metropolisProb * 100).toFixed(1)}%</strong>
              </span>
              <button
                type="button"
                onClick={handleProposeMove}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-orange-700 hover:bg-orange-800 text-white font-semibold cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Usulkan Pindah 1 Obs
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {partition.map((seg, i) => (
                <span
                  key={i}
                  className={`w-7 h-7 rounded-lg text-xs font-bold inline-flex items-center justify-center ${
                    seg === 0 ? 'bg-orange-700 text-white' : 'bg-teal-700 text-white'
                  }`}
                >
                  S{seg + 1}
                </span>
              ))}
            </div>

            <p className="text-slate-700 bg-slate-50 rounded-lg px-3 py-2 border border-slate-200">
              {lastLog}
            </p>
          </div>

          <div className="lg:col-span-6">
            <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto bg-white rounded-xl border border-slate-200">
              <line x1={padL} y1={padT + pH} x2={w - padR} y2={padT + pH} stroke="#CBD5E1" />
              <line x1={padL} y1={padT} x2={padL} y2={padT + pH} stroke="#CBD5E1" />
              <path d={curvePts} fill="none" stroke="#C2410C" strokeWidth="2.4" />
              <circle cx={dotX} cy={dotY} r="5.5" fill="#F59E0B" stroke="#0F172A" strokeWidth="1.5" />
              <text
                x={padL - 6}
                y={padT + 8}
                textAnchor="end"
                fill="#475569"
                fontSize="10"
                fontFamily="system-ui, sans-serif"
              >
                1.0
              </text>
              <text
                x={padL - 6}
                y={padT + pH}
                textAnchor="end"
                fill="#475569"
                fontSize="10"
                fontFamily="system-ui, sans-serif"
              >
                0
              </text>
              <text
                x={padL + pW / 2}
                y={h - 6}
                textAnchor="middle"
                fill="#475569"
                fontSize="10.5"
                fontWeight="600"
                fontFamily="system-ui, sans-serif"
              >
                Kenaikan Biaya Δf = f(c′) − f(c) (T = {temp.toFixed(1)})
              </text>
            </svg>
          </div>
        </div>
      )}
    </div>
  );
}
