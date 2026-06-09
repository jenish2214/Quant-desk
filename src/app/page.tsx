"use client";

import {
  Activity,
  BarChart3,
  Brain,
  CalendarDays,
  CandlestickChart,
  Crosshair,
  DollarSign,
  Gauge,
  Layers3,
  Loader2,
  Play,
  Search,
  Shield,
  Sigma,
  Target,
  TrendingUp,
} from "lucide-react";
import type { PointerEvent as ReactPointerEvent, ReactNode } from "react";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

type PricePoint = {
  date: string;
  close: number;
  sma20: number | null;
  sma50: number | null;
  volume: number;
};

type Fundamental = {
  label: string;
  value: string;
};

type SymbolIdea = {
  symbol: string;
  name: string;
  group: string;
};

type ForecastScenario = {
  label: string;
  price: number;
  returnPct: number;
};

type ForecastPath = {
  day: number;
  base: number;
  low: number;
  high: number;
  returnPct: number;
  probabilityUpPct: number;
  probabilityDownPct: number;
  expectedMovePct: number;
};

type Market = {
  name: string;
  exchange: string;
  currency: string;
  marketCap: string;
  marketCapRaw: number;
  industry: string;
  country: string;
  quoteType: string;
  todayDate: string;
  todayPrice: number;
};

type Analysis = {
  ticker: string;
  companyName: string;
  sector: string;
  market: Market;
  period: string;
  horizonDays: number;
  lastClose: number;
  forecastPrice: number;
  expectedReturnPct: number;
  confidence: string;
  signalScore: number;
  recommendation: string;
  thesis: string[];
  risk: {
    annualVolatilityPct: number;
    maxDrawdownPct: number;
    sharpe: number;
    downsideDeviationPct: number;
    var95Pct: number;
    cvar95Pct: number;
    bestDayPct: number;
    worstDayPct: number;
  };
  forecast: {
    scenarios: ForecastScenario[];
    path: ForecastPath[];
  };
  performance: {
    lookbackReturnPct: number;
    annualizedReturnPct: number;
    averageDailyReturnPct: number;
    positiveDaysPct: number;
    averageVolume: number;
  };
  backtest: {
    strategyReturnPct: number;
    buyHoldReturnPct: number;
    winRatePct: number;
    trades: number;
  };
  indicators: {
    rsi14: number;
    sma20: number;
    sma50: number;
    macd: number;
    macdSignal: number;
  };
  fundamentals: Fundamental[];
  prices: PricePoint[];
  generatedAt: string;
  dataSource: string;
};

const symbolIdeas: SymbolIdea[] = [
  { symbol: "AAPL", name: "Apple", group: "Mega cap" },
  { symbol: "MSFT", name: "Microsoft", group: "Mega cap" },
  { symbol: "NVDA", name: "Nvidia", group: "AI chips" },
  { symbol: "GOOGL", name: "Alphabet", group: "Internet" },
  { symbol: "AMZN", name: "Amazon", group: "Consumer" },
  { symbol: "META", name: "Meta Platforms", group: "Internet" },
  { symbol: "TSLA", name: "Tesla", group: "EV" },
  { symbol: "JPM", name: "JPMorgan Chase", group: "Banks" },
  { symbol: "GS", name: "Goldman Sachs", group: "Banks" },
  { symbol: "XOM", name: "Exxon Mobil", group: "Energy" },
  { symbol: "LLY", name: "Eli Lilly", group: "Healthcare" },
  { symbol: "UNH", name: "UnitedHealth", group: "Healthcare" },
  { symbol: "SPY", name: "S&P 500 ETF", group: "ETF" },
  { symbol: "QQQ", name: "Nasdaq 100 ETF", group: "ETF" },
  { symbol: "IWM", name: "Russell 2000 ETF", group: "ETF" },
  { symbol: "DIA", name: "Dow 30 ETF", group: "ETF" },
  { symbol: "GLD", name: "Gold ETF", group: "Commodity" },
  { symbol: "TLT", name: "20+ Year Treasury ETF", group: "Rates" },
];

const defaultTickers = symbolIdeas.slice(0, 12);

const periods = [
  { value: "6mo", label: "6M" },
  { value: "1y", label: "1Y" },
  { value: "2y", label: "2Y" },
  { value: "5y", label: "5Y" },
];

const horizons = [5, 20, 60, 120];

const chartPadding = { top: 16, right: 18, bottom: 28, left: 48 };

type HoverPoint = {
  x: number;
  y: number;
  label: string;
  price: number;
  detail: string;
  kind: "history" | "forecast";
};

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatCompact(value: number) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function formatPct(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function metricTone(value: number) {
  if (value > 0) return "text-emerald-300";
  if (value < 0) return "text-rose-300";
  return "text-zinc-300";
}

function linePath(points: Array<{ x: number; y: number }>) {
  return points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");
}

function PriceChart({
  analysis,
  selectedFutureDay,
  onSelectFutureDay,
}: {
  analysis: Analysis;
  selectedFutureDay: number;
  onSelectFutureDay: (day: number) => void;
}) {
  const [hoverPoint, setHoverPoint] = useState<HoverPoint | null>(null);
  const chart = useMemo(() => {
    const sample = analysis.prices.slice(-140);
    const values = sample.flatMap((item) => [item.close, item.sma20, item.sma50]).filter((item): item is number => item !== null);
    const forecastValues = analysis.forecast.path.flatMap((item) => [item.low, item.base, item.high]);
    const min = Math.min(...values, ...forecastValues);
    const max = Math.max(...values, ...forecastValues);
    const spread = max - min || 1;
    const width = 760;
    const height = 320;
    const innerWidth = width - chartPadding.left - chartPadding.right;
    const innerHeight = height - chartPadding.top - chartPadding.bottom;

    const toY = (value: number) => chartPadding.top + (1 - (value - min) / spread) * innerHeight;
    const toX = (index: number, count: number) =>
      chartPadding.left + (count <= 1 ? 0 : (index / (count - 1)) * innerWidth);

    const pricePoints = sample.map((item, index) => ({ x: toX(index, sample.length), y: toY(item.close) }));
    const sma20Points = sample
      .map((item, index) => (item.sma20 === null ? null : { x: toX(index, sample.length), y: toY(item.sma20) }))
      .filter((item): item is { x: number; y: number } => item !== null);
    const sma50Points = sample
      .map((item, index) => (item.sma50 === null ? null : { x: toX(index, sample.length), y: toY(item.sma50) }))
      .filter((item): item is { x: number; y: number } => item !== null);
    const path = analysis.forecast.path;
    const forecastPoints = path.map((item, index) => ({
      x: chartPadding.left + innerWidth + ((index + 1) / Math.max(path.length, 1)) * 112,
      y: toY(item.base),
      low: toY(item.low),
      high: toY(item.high),
      day: item.day,
      price: item.base,
      returnPct: item.returnPct,
      probabilityUpPct: item.probabilityUpPct,
    }));
    const volumes = sample.slice(-48);
    const maxVolume = Math.max(...volumes.map((item) => item.volume), 1);
    const todayPoint = pricePoints[pricePoints.length - 1];
    const selectedForecastPoint =
      forecastPoints.find((item) => item.day === selectedFutureDay) ?? forecastPoints[forecastPoints.length - 1];
    const hoverPoints: HoverPoint[] = [
      ...sample.map((item, index) => ({
        x: pricePoints[index].x,
        y: pricePoints[index].y,
        label: item.date,
        price: item.close,
        detail: `Volume ${formatCompact(item.volume)}`,
        kind: "history" as const,
      })),
      ...forecastPoints.map((item) => ({
        x: item.x,
        y: item.y,
        label: `Day ${item.day}`,
        price: item.price,
        detail: `${formatPct(item.returnPct)} / ${item.probabilityUpPct.toFixed(1)}% up probability`,
        kind: "forecast" as const,
      })),
    ];
    const selectedHoverPoint = selectedForecastPoint
      ? {
          x: selectedForecastPoint.x,
          y: selectedForecastPoint.y,
          label: `Day ${selectedForecastPoint.day}`,
          price: selectedForecastPoint.price,
          detail: `${formatPct(selectedForecastPoint.returnPct)} / ${selectedForecastPoint.probabilityUpPct.toFixed(1)}% up probability`,
          kind: "forecast" as const,
        }
      : null;

    return {
      width,
      height,
      min,
      max,
      pricePath: linePath(pricePoints),
      sma20Path: linePath(sma20Points),
      sma50Path: linePath(sma50Points),
      forecastPath: linePath(forecastPoints),
      forecastPoints,
      selectedForecastPoint,
      selectedHoverPoint,
      todayPoint,
      hoverPoints,
      volumes: volumes.map((item, index) => ({
        x: chartPadding.left + (index / Math.max(volumes.length - 1, 1)) * innerWidth,
        h: (item.volume / maxVolume) * 44,
      })),
    };
  }, [analysis, selectedFutureDay]);

  const yTicks = [chart.max, (chart.max + chart.min) / 2, chart.min];
  const activePoint = hoverPoint ?? chart.selectedHoverPoint;

  function nearestPoint(x: number) {
    return chart.hoverPoints.reduce((best, point) =>
      Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best,
    );
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 900;
    setHoverPoint(nearestPoint(x));
  }

  return (
    <section className="rounded border border-white/10 bg-zinc-950 p-4">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <BarChart3 className="size-4 text-emerald-300" />
          <h3 className="font-medium text-white">Price, trend, forecast band</h3>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-zinc-400">
          <span className="inline-flex items-center gap-2"><i className="size-2 bg-emerald-300" />Close</span>
          <span className="inline-flex items-center gap-2"><i className="size-2 bg-cyan-300" />SMA 20</span>
          <span className="inline-flex items-center gap-2"><i className="size-2 bg-amber-300" />SMA 50</span>
          <span className="inline-flex items-center gap-2"><i className="size-2 bg-zinc-400" />Forecast</span>
        </div>
      </div>

      <div className="overflow-hidden rounded border border-white/10 bg-[#080a0d]">
        <svg
          viewBox="0 0 900 320"
          className="h-[320px] w-full touch-none"
          role="img"
          aria-label="Historical price and forecast chart"
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId);
            const rect = event.currentTarget.getBoundingClientRect();
            const x = ((event.clientX - rect.left) / rect.width) * 900;
            const nearest = nearestPoint(x);
            setHoverPoint(nearest);
            if (nearest.kind === "forecast") {
              const day = Number(nearest.label.replace("Day ", ""));
              if (Number.isFinite(day)) onSelectFutureDay(day);
            }
          }}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHoverPoint(null)}
        >
          {[0, 1, 2, 3].map((item) => (
            <line key={item} x1="48" x2="882" y1={32 + item * 68} y2={32 + item * 68} stroke="rgb(39 39 42)" strokeWidth="1" />
          ))}
          {yTicks.map((tick, index) => (
            <text key={tick} x="10" y={chartPadding.top + index * 138 + 4} fill="rgb(161 161 170)" fontSize="11">
              {formatCurrency(tick)}
            </text>
          ))}
          {chart.volumes.map((bar, index) => (
            <rect key={`${bar.x}-${index}`} x={bar.x} y={292 - bar.h} width="5" height={bar.h} fill="rgb(63 63 70)" />
          ))}
          {chart.forecastPoints.map((point, index) => (
            <line key={index} x1={point.x} x2={point.x} y1={point.low} y2={point.high} stroke="rgb(113 113 122)" strokeWidth="1.5" />
          ))}
          <path d={chart.sma50Path} fill="none" stroke="rgb(252 211 77)" strokeWidth="1.6" />
          <path d={chart.sma20Path} fill="none" stroke="rgb(103 232 249)" strokeWidth="1.6" />
          <path d={chart.pricePath} fill="none" stroke="rgb(110 231 183)" strokeWidth="2.2" />
          <path d={chart.forecastPath} fill="none" stroke="rgb(212 212 216)" strokeDasharray="5 5" strokeWidth="2" />
          {chart.todayPoint ? (
            <g>
              <line x1={chart.todayPoint.x} x2={chart.todayPoint.x} y1="16" y2="292" stroke="rgb(110 231 183)" strokeDasharray="3 5" strokeWidth="1" />
              <circle cx={chart.todayPoint.x} cy={chart.todayPoint.y} r="5" fill="rgb(110 231 183)" stroke="rgb(8 10 13)" strokeWidth="2" />
              <text x={chart.todayPoint.x - 30} y="28" fill="rgb(110 231 183)" fontSize="11">Today</text>
            </g>
          ) : null}
          {chart.selectedForecastPoint ? (
            <g>
              <line x1={chart.selectedForecastPoint.x} x2={chart.selectedForecastPoint.x} y1={chart.selectedForecastPoint.low} y2={chart.selectedForecastPoint.high} stroke="rgb(34 211 238)" strokeWidth="2.5" />
              <circle cx={chart.selectedForecastPoint.x} cy={chart.selectedForecastPoint.y} r="5" fill="rgb(34 211 238)" stroke="rgb(8 10 13)" strokeWidth="2" />
            </g>
          ) : null}
          {activePoint ? (
            <g pointerEvents="none">
              <line x1={activePoint.x} x2={activePoint.x} y1="16" y2="292" stroke="rgb(161 161 170)" strokeDasharray="2 4" strokeWidth="1" />
              <circle cx={activePoint.x} cy={activePoint.y} r="4" fill={activePoint.kind === "forecast" ? "rgb(34 211 238)" : "rgb(110 231 183)"} />
              <rect x={Math.min(activePoint.x + 10, 702)} y={Math.max(activePoint.y - 44, 18)} width="188" height="52" rx="4" fill="rgb(24 24 27)" stroke="rgb(63 63 70)" />
              <text x={Math.min(activePoint.x + 20, 712)} y={Math.max(activePoint.y - 22, 40)} fill="rgb(244 244 245)" fontSize="12">{activePoint.label}</text>
              <text x={Math.min(activePoint.x + 20, 712)} y={Math.max(activePoint.y - 5, 57)} fill="rgb(110 231 183)" fontSize="12">{formatCurrency(activePoint.price)}</text>
              <text x={Math.min(activePoint.x + 20, 712)} y={Math.max(activePoint.y + 12, 74)} fill="rgb(161 161 170)" fontSize="11">{activePoint.detail}</text>
            </g>
          ) : null}
        </svg>
      </div>
    </section>
  );
}

function MetricCard({
  icon,
  label,
  value,
  detail,
  tone = "text-emerald-300",
}: {
  icon: ReactNode;
  label: string;
  value: string;
  detail: string;
  tone?: string;
}) {
  return (
    <section className="rounded border border-white/10 bg-zinc-950 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-[0.16em] text-zinc-500">{label}</p>
          <p className={`mt-3 text-2xl font-semibold ${tone}`}>{value}</p>
        </div>
        <div className="grid size-9 place-items-center rounded border border-white/10 bg-zinc-900 text-zinc-200">
          {icon}
        </div>
      </div>
      <p className="mt-3 text-sm text-zinc-400">{detail}</p>
    </section>
  );
}

function DataRows({ rows }: { rows: Array<[string, string, string?]> }) {
  return (
    <dl className="mt-4 space-y-3 text-sm">
      {rows.map(([label, value, tone]) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-zinc-500">{label}</dt>
          <dd className={`text-right font-mono ${tone ?? "text-zinc-200"}`}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function Home() {
  const [ticker, setTicker] = useState("AAPL");
  const [period, setPeriod] = useState("1y");
  const [horizonDays, setHorizonDays] = useState(20);
  const [futureDay, setFutureDay] = useState(20);
  const [investmentAmount, setInvestmentAmount] = useState(10000);
  const [risk, setRisk] = useState("balanced");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [autoAnalyze, setAutoAnalyze] = useState(true);
  const firstAutoRun = useRef(true);

  const symbolSuggestions = useMemo(() => {
    const query = ticker.trim().toUpperCase();
    if (!query) return defaultTickers.slice(0, 6);

    return symbolIdeas
      .filter((item) => item.symbol.includes(query) || item.name.toUpperCase().includes(query))
      .slice(0, 6);
  }, [ticker]);

  const selectedForecast = useMemo(() => {
    if (!analysis) return null;
    return (
      analysis.forecast.path.find((item) => item.day === futureDay) ??
      analysis.forecast.path[analysis.forecast.path.length - 1] ??
      null
    );
  }, [analysis, futureDay]);

  const investmentProjection = useMemo(() => {
    if (!selectedForecast || !analysis) return null;
    const shares = investmentAmount / analysis.lastClose;
    const projectedValue = shares * selectedForecast.base;
    const projectedLow = shares * selectedForecast.low;
    const projectedHigh = shares * selectedForecast.high;

    return {
      shares,
      projectedValue,
      projectedLow,
      projectedHigh,
      projectedReturn: projectedValue - investmentAmount,
      projectedLowReturn: projectedLow - investmentAmount,
      projectedHighReturn: projectedHigh - investmentAmount,
    };
  }, [analysis, investmentAmount, selectedForecast]);

  const runAnalysis = useCallback(async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const cleanTicker = ticker.trim().toUpperCase();
    if (!cleanTicker) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticker: cleanTicker, period, horizonDays, risk }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error ?? "Analysis failed.");
      }

      setAnalysis(payload);
      setFutureDay((current) => Math.min(current, payload.horizonDays ?? horizonDays));
    } catch (caught) {
      setAnalysis(null);
      setError(caught instanceof Error ? caught.message : "Analysis failed.");
    } finally {
      setLoading(false);
    }
  }, [horizonDays, period, risk, ticker]);

  useEffect(() => {
    if (!autoAnalyze) return;
    if (ticker.trim().length < 1) return;

    const delay = firstAutoRun.current ? 120 : 700;
    firstAutoRun.current = false;
    const timer = window.setTimeout(() => {
      void runAnalysis();
    }, delay);

    return () => window.clearTimeout(timer);
  }, [autoAnalyze, runAnalysis, ticker]);

  return (
    <main className="min-h-screen bg-[#090b0f] text-zinc-100">
      <div className="border-b border-white/10 bg-zinc-950">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between lg:px-8">
          <div>
            <p className="text-xs uppercase tracking-[0.28em] text-emerald-300">
              Wall Street research desk
            </p>
            <h1 className="mt-2 text-2xl font-semibold text-white sm:text-3xl">
              Simple market probability terminal
            </h1>
          </div>
          <div className="grid grid-cols-3 gap-2 text-sm text-zinc-400 sm:w-[420px]">
            <div className="rounded border border-white/10 bg-zinc-900 px-3 py-2">
              <span className="block text-zinc-500">Engine</span>
              Python
            </div>
            <div className="rounded border border-white/10 bg-zinc-900 px-3 py-2">
              <span className="block text-zinc-500">Data</span>
              yfinance
            </div>
            <div className="rounded border border-white/10 bg-zinc-900 px-3 py-2">
              <span className="block text-zinc-500">Mode</span>
              Auto analyze
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto grid max-w-7xl gap-6 px-5 py-6 lg:grid-cols-[360px_1fr] lg:px-8">
        <aside className="space-y-4">
          <form onSubmit={runAnalysis} className="rounded border border-white/10 bg-zinc-950 p-4">
            <div className="flex items-center justify-between gap-3">
              <label className="text-sm font-medium text-zinc-200" htmlFor="ticker">
                Symbol search
              </label>
              <button
                type="button"
                onClick={() => setAutoAnalyze((value) => !value)}
                className={`rounded border px-2.5 py-1 text-xs font-medium ${
                  autoAnalyze
                    ? "border-emerald-300 bg-emerald-300 text-zinc-950"
                    : "border-white/10 bg-zinc-900 text-zinc-300"
                }`}
              >
                {autoAnalyze ? "Auto on" : "Auto off"}
              </button>
            </div>
            <div className="mt-2 flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="ticker"
                  list="symbol-suggestions"
                  value={ticker}
                  onChange={(event) => setTicker(event.target.value.toUpperCase())}
                  className="h-11 w-full rounded border border-white/10 bg-zinc-900 pl-10 pr-3 text-sm outline-none ring-emerald-400/40 placeholder:text-zinc-600 focus:ring-2"
                  placeholder="Search AAPL, Nvidia, ETF..."
                />
                <datalist id="symbol-suggestions">
                  {symbolIdeas.map((item) => (
                    <option key={item.symbol} value={item.symbol}>
                      {item.name}
                    </option>
                  ))}
                </datalist>
              </div>
              <button
                className="inline-flex h-11 items-center gap-2 rounded border border-emerald-300 bg-emerald-300 px-4 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-200 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={loading}
                type="submit"
              >
                {loading ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />}
                Refresh
              </button>
            </div>

            <div className="mt-3 space-y-2">
              {symbolSuggestions.map((item) => (
                <button
                  key={item.symbol}
                  type="button"
                  onClick={() => setTicker(item.symbol)}
                  className="flex w-full items-center justify-between gap-3 rounded border border-white/10 bg-zinc-900 px-3 py-2 text-left transition hover:border-emerald-400/50"
                >
                  <span>
                    <span className="font-mono text-sm font-semibold text-white">{item.symbol}</span>
                    <span className="ml-2 text-sm text-zinc-400">{item.name}</span>
                  </span>
                  <span className="text-xs text-zinc-500">{item.group}</span>
                </button>
              ))}
            </div>

            <div className="mt-4">
              <p className="text-xs uppercase tracking-[0.16em] text-zinc-500">Market board</p>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {defaultTickers.map((item) => (
                  <button
                    key={item.symbol}
                    type="button"
                    onClick={() => setTicker(item.symbol)}
                    className="rounded border border-white/10 bg-zinc-900 px-3 py-2 text-sm text-zinc-300 transition hover:border-emerald-400/50 hover:text-white"
                  >
                    {item.symbol}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5">
              <p className="text-sm font-medium text-zinc-200">Lookback</p>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {periods.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setPeriod(item.value)}
                    className={`rounded border px-3 py-2 text-sm transition ${
                      period === item.value
                        ? "border-emerald-300 bg-emerald-300 text-zinc-950"
                        : "border-white/10 bg-zinc-900 text-zinc-300 hover:border-emerald-400/50"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5">
              <p className="text-sm font-medium text-zinc-200">Forecast horizon</p>
              <div className="mt-2 grid grid-cols-4 gap-2">
                {horizons.map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => {
                      setHorizonDays(days);
                      setFutureDay(days);
                    }}
                    className={`rounded border px-3 py-2 text-sm transition ${
                      horizonDays === days
                        ? "border-cyan-300 bg-cyan-300 text-zinc-950"
                        : "border-white/10 bg-zinc-900 text-zinc-300 hover:border-cyan-300/50"
                    }`}
                  >
                    {days}D
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
              <div>
                <label className="text-sm font-medium text-zinc-200" htmlFor="futureDay">
                  Future day
                </label>
                <div className="mt-2 flex items-center gap-2">
                  <input
                    id="futureDay"
                    type="number"
                    min={1}
                    max={252}
                    value={futureDay}
                    onChange={(event) => {
                      const value = Math.min(Math.max(Number(event.target.value) || 1, 1), 252);
                      setFutureDay(value);
                      setHorizonDays(Math.max(horizonDays, value));
                    }}
                    className="h-11 w-full rounded border border-white/10 bg-zinc-900 px-3 text-sm outline-none ring-cyan-300/40 focus:ring-2"
                  />
                  <span className="text-sm text-zinc-500">D</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={Math.max(horizonDays, 5)}
                  value={Math.min(futureDay, Math.max(horizonDays, 5))}
                  onChange={(event) => setFutureDay(Number(event.target.value))}
                  className="mt-3 w-full accent-cyan-300"
                  aria-label="Select future trading day"
                />
              </div>

              <div>
                <label className="text-sm font-medium text-zinc-200" htmlFor="investmentAmount">
                  Investment amount
                </label>
                <div className="relative mt-2">
                  <DollarSign className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    id="investmentAmount"
                    type="number"
                    min={100}
                    step={100}
                    value={investmentAmount}
                    onChange={(event) => setInvestmentAmount(Math.max(Number(event.target.value) || 0, 0))}
                    className="h-11 w-full rounded border border-white/10 bg-zinc-900 pl-10 pr-3 text-sm outline-none ring-emerald-400/40 focus:ring-2"
                  />
                </div>
              </div>
            </div>

            <div className="mt-5">
              <label className="text-sm font-medium text-zinc-200" htmlFor="risk">
                Risk profile
              </label>
              <select
                id="risk"
                value={risk}
                onChange={(event) => setRisk(event.target.value)}
                className="mt-2 h-11 w-full rounded border border-white/10 bg-zinc-900 px-3 text-sm text-zinc-200 outline-none ring-emerald-400/40 focus:ring-2"
              >
                <option value="defensive">Defensive</option>
                <option value="balanced">Balanced</option>
                <option value="aggressive">Aggressive</option>
              </select>
            </div>
          </form>

          <section className="rounded border border-white/10 bg-zinc-950 p-4">
            <div className="flex items-center gap-2 text-zinc-200">
              <Shield className="size-4 text-cyan-300" />
              <h2 className="font-medium">Research discipline</h2>
            </div>
            <p className="mt-3 text-sm leading-6 text-zinc-400">
              Output combines yfinance history, technical factors, volatility, drawdown, VaR-style
              downside estimates, and a simple moving-average backtest. It is research, not financial advice.
            </p>
          </section>
        </aside>

        <section className="space-y-6">
          {error ? (
            <div className="rounded border border-rose-400/30 bg-rose-950/30 p-4 text-sm text-rose-100">
              {error}
            </div>
          ) : null}

          {!analysis ? (
            <div className="grid min-h-[560px] place-items-center rounded border border-white/10 bg-zinc-950 p-8 text-center">
              <div className="max-w-xl">
                {loading ? (
                  <Loader2 className="mx-auto size-14 animate-spin text-emerald-300" />
                ) : (
                  <CandlestickChart className="mx-auto size-14 text-emerald-300" />
                )}
                <h2 className="mt-5 text-3xl font-semibold text-white">
                  {loading ? "Building market view" : "Search any liquid symbol"}
                </h2>
                <p className="mt-3 text-zinc-400">
                  {loading
                    ? "Pulling yfinance data, calculating risk, probability, return scenarios, and chart levels."
                    : "Type or pick a symbol. The terminal auto-refreshes the analysis, probability view, forecast chart, and investor return math."}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded border border-white/10 bg-zinc-950 p-5">
                <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="text-sm uppercase tracking-[0.2em] text-zinc-500">
                      {analysis.market.quoteType || "Security"} / {analysis.sector || "Listed equity"}
                    </p>
                    <h2 className="mt-2 text-3xl font-semibold text-white">
                      {analysis.ticker} <span className="text-zinc-500">{analysis.companyName}</span>
                    </h2>
                    <p className="mt-2 text-sm text-zinc-500">
                      Generated {new Date(analysis.generatedAt).toLocaleString()} from{" "}
                      {analysis.dataSource}
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2 text-xs text-zinc-300">
                      <span className="rounded border border-white/10 bg-zinc-900 px-2.5 py-1">
                        {analysis.market.exchange || "Exchange N/A"}
                      </span>
                      <span className="rounded border border-white/10 bg-zinc-900 px-2.5 py-1">
                        {analysis.market.currency}
                      </span>
                      <span className="rounded border border-white/10 bg-zinc-900 px-2.5 py-1">
                        Market cap {analysis.market.marketCap}
                      </span>
                      {analysis.market.industry ? (
                        <span className="rounded border border-white/10 bg-zinc-900 px-2.5 py-1">
                          {analysis.market.industry}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="rounded border border-white/10 bg-zinc-900 px-4 py-3 text-right">
                    <p className="text-sm text-zinc-500">{loading ? "Updating" : "Signal"}</p>
                    <p className="mt-1 text-2xl font-semibold text-emerald-300">
                      {loading ? "Live" : analysis.recommendation}
                    </p>
                    <p className="text-sm text-zinc-400">
                      {loading ? "Refreshing data" : `Confidence ${analysis.confidence}`}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                <MetricCard
                  icon={<TrendingUp className="size-4" />}
                  label="Last close"
                  value={formatCurrency(analysis.lastClose)}
                  detail={`Base forecast ${formatCurrency(analysis.forecastPrice)}`}
                />
                <MetricCard
                  icon={<Brain className="size-4" />}
                  label="Expected return"
                  value={formatPct(analysis.expectedReturnPct)}
                  detail={`${analysis.horizonDays} trading day model`}
                  tone={metricTone(analysis.expectedReturnPct)}
                />
                <MetricCard
                  icon={<Gauge className="size-4" />}
                  label="Signal score"
                  value={analysis.signalScore.toFixed(1)}
                  detail="Trend, momentum, risk composite"
                  tone={metricTone(analysis.signalScore)}
                />
                <MetricCard
                  icon={<Activity className="size-4" />}
                  label="Volatility"
                  value={`${analysis.risk.annualVolatilityPct.toFixed(1)}%`}
                  detail={`95% daily VaR ${analysis.risk.var95Pct.toFixed(2)}%`}
                  tone="text-cyan-300"
                />
              </div>

              {selectedForecast && investmentProjection ? (
                <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <MetricCard
                    icon={<CalendarDays className="size-4" />}
                    label={`Day ${selectedForecast.day} forecast`}
                    value={formatCurrency(selectedForecast.base)}
                    detail={`${formatCurrency(selectedForecast.low)} to ${formatCurrency(selectedForecast.high)} model range`}
                    tone={metricTone(selectedForecast.returnPct)}
                  />
                  <MetricCard
                    icon={<Target className="size-4" />}
                    label="Probability up"
                    value={`${selectedForecast.probabilityUpPct.toFixed(1)}%`}
                    detail={`${selectedForecast.probabilityDownPct.toFixed(1)}% downside probability`}
                    tone={selectedForecast.probabilityUpPct >= 50 ? "text-emerald-300" : "text-rose-300"}
                  />
                  <MetricCard
                    icon={<DollarSign className="size-4" />}
                    label="Projected value"
                    value={formatCurrency(investmentProjection.projectedValue)}
                    detail={`${investmentProjection.shares.toFixed(3)} shares at today's price`}
                    tone={metricTone(investmentProjection.projectedReturn)}
                  />
                  <MetricCard
                    icon={<Crosshair className="size-4" />}
                    label="Total return"
                    value={formatCurrency(investmentProjection.projectedReturn)}
                    detail={`${formatCurrency(investmentProjection.projectedLowReturn)} to ${formatCurrency(investmentProjection.projectedHighReturn)} range`}
                    tone={metricTone(investmentProjection.projectedReturn)}
                  />
                </div>
              ) : null}

              <PriceChart
                analysis={analysis}
                selectedFutureDay={selectedForecast?.day ?? futureDay}
                onSelectFutureDay={setFutureDay}
              />

              {selectedForecast && investmentProjection ? (
                <div className="grid gap-6 lg:grid-cols-2">
                  <section className="rounded border border-white/10 bg-zinc-950 p-4">
                    <h3 className="font-medium text-white">Selected-day probability</h3>
                    <DataRows
                      rows={[
                        ["Trading day", `${selectedForecast.day}`],
                        ["Expected return", formatPct(selectedForecast.returnPct), metricTone(selectedForecast.returnPct)],
                        ["Expected move", `${selectedForecast.expectedMovePct.toFixed(2)}%`],
                        ["Upside probability", `${selectedForecast.probabilityUpPct.toFixed(1)}%`, selectedForecast.probabilityUpPct >= 50 ? "text-emerald-300" : "text-rose-300"],
                        ["Downside probability", `${selectedForecast.probabilityDownPct.toFixed(1)}%`, selectedForecast.probabilityDownPct > 50 ? "text-rose-300" : "text-zinc-200"],
                        ["Position range", `${formatCurrency(investmentProjection.projectedLow)} - ${formatCurrency(investmentProjection.projectedHigh)}`],
                      ]}
                    />
                  </section>

                  <section className="rounded border border-white/10 bg-zinc-950 p-4">
                    <h3 className="font-medium text-white">Market overview</h3>
                    <DataRows
                      rows={[
                        ["Name", analysis.market.name || analysis.companyName],
                        ["Today date", analysis.market.todayDate],
                        ["Today price", formatCurrency(analysis.market.todayPrice), "text-emerald-300"],
                        ["Exchange", analysis.market.exchange || "N/A"],
                        ["Market cap", analysis.market.marketCap],
                        ["Country", analysis.market.country || "N/A"],
                      ]}
                    />
                  </section>
                </div>
              ) : null}

              <div className="grid gap-6 xl:grid-cols-[0.95fr_1.05fr]">
                <section className="rounded border border-white/10 bg-zinc-950 p-4">
                  <div className="mb-4 flex items-center gap-2">
                    <Layers3 className="size-4 text-emerald-300" />
                    <h3 className="font-medium text-white">Forward scenarios</h3>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {analysis.forecast.scenarios.map((scenario) => (
                      <div key={scenario.label} className="rounded border border-white/10 bg-zinc-900 p-3">
                        <p className="text-xs uppercase tracking-[0.16em] text-zinc-500">{scenario.label}</p>
                        <p className="mt-2 text-xl font-semibold text-white">{formatCurrency(scenario.price)}</p>
                        <p className={`mt-1 text-sm font-mono ${metricTone(scenario.returnPct)}`}>
                          {formatPct(scenario.returnPct)}
                        </p>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="rounded border border-white/10 bg-zinc-950 p-4">
                  <div className="mb-4 flex items-center gap-2">
                    <Sigma className="size-4 text-cyan-300" />
                    <h3 className="font-medium text-white">Model thesis</h3>
                  </div>
                  <ul className="space-y-3 text-sm text-zinc-300">
                    {analysis.thesis.map((item) => (
                      <li key={item} className="border-l border-white/10 pl-3 leading-6">
                        {item}
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              <div className="grid gap-6 lg:grid-cols-3">
                <section className="rounded border border-white/10 bg-zinc-950 p-4">
                  <h3 className="font-medium text-white">Risk analytics</h3>
                  <DataRows
                    rows={[
                      ["Sharpe", analysis.risk.sharpe.toFixed(2), metricTone(analysis.risk.sharpe)],
                      ["Max drawdown", formatPct(analysis.risk.maxDrawdownPct), "text-rose-300"],
                      ["Downside deviation", `${analysis.risk.downsideDeviationPct.toFixed(2)}%`],
                      ["CVaR 95", `${analysis.risk.cvar95Pct.toFixed(2)}%`, "text-rose-300"],
                      ["Best day", formatPct(analysis.risk.bestDayPct), "text-emerald-300"],
                      ["Worst day", formatPct(analysis.risk.worstDayPct), "text-rose-300"],
                    ]}
                  />
                </section>

                <section className="rounded border border-white/10 bg-zinc-950 p-4">
                  <h3 className="font-medium text-white">Return profile</h3>
                  <DataRows
                    rows={[
                      ["Lookback return", formatPct(analysis.performance.lookbackReturnPct), metricTone(analysis.performance.lookbackReturnPct)],
                      ["Annualized return", formatPct(analysis.performance.annualizedReturnPct), metricTone(analysis.performance.annualizedReturnPct)],
                      ["Avg daily return", formatPct(analysis.performance.averageDailyReturnPct), metricTone(analysis.performance.averageDailyReturnPct)],
                      ["Positive days", `${analysis.performance.positiveDaysPct.toFixed(1)}%`],
                      ["Avg volume", formatCompact(analysis.performance.averageVolume)],
                    ]}
                  />
                </section>

                <section className="rounded border border-white/10 bg-zinc-950 p-4">
                  <h3 className="font-medium text-white">Backtest</h3>
                  <DataRows
                    rows={[
                      ["Strategy return", formatPct(analysis.backtest.strategyReturnPct), metricTone(analysis.backtest.strategyReturnPct)],
                      ["Buy and hold", formatPct(analysis.backtest.buyHoldReturnPct), metricTone(analysis.backtest.buyHoldReturnPct)],
                      ["Win rate", `${analysis.backtest.winRatePct.toFixed(1)}%`],
                      ["Trades", String(analysis.backtest.trades)],
                    ]}
                  />
                </section>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <section className="rounded border border-white/10 bg-zinc-950 p-4">
                  <h3 className="font-medium text-white">Indicators</h3>
                  <DataRows
                    rows={Object.entries(analysis.indicators).map(([key, value]) => [
                      key.toUpperCase(),
                      value.toFixed(2),
                    ])}
                  />
                </section>

                <section className="rounded border border-white/10 bg-zinc-950 p-4">
                  <h3 className="font-medium text-white">Fundamentals</h3>
                  <DataRows rows={analysis.fundamentals.map((item) => [item.label, item.value])} />
                </section>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
