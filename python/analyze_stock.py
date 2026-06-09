#!/usr/bin/env python3
import argparse
import json
import math
import sys
from datetime import datetime, timezone


def fail(message, code=1):
    print(json.dumps({"error": message}))
    sys.exit(code)


try:
    import numpy as np
    import pandas as pd
    import yfinance as yf
except ImportError as exc:
    fail(f"Missing Python dependency: {exc.name}. Run `python3 -m pip install -r requirements.txt`.")


RISK_MULTIPLIER = {
    "defensive": 0.7,
    "balanced": 1.0,
    "aggressive": 1.35,
}


def as_float(value, fallback=0.0):
    try:
        if value is None or pd.isna(value):
            return fallback
        number = float(value)
        if math.isfinite(number):
            return number
    except (TypeError, ValueError):
        pass
    return fallback


def fmt_large(value):
    value = as_float(value, None)
    if value is None:
        return "N/A"

    units = [(1_000_000_000_000, "T"), (1_000_000_000, "B"), (1_000_000, "M")]
    for divisor, suffix in units:
        if abs(value) >= divisor:
            return f"{value / divisor:.2f}{suffix}"
    return f"{value:,.0f}"


def fmt_number(value):
    value = as_float(value, None)
    if value is None:
        return "N/A"
    return f"{value:.2f}"


def pct(value):
    return round(as_float(value) * 100, 2)


def rsi(series, window=14):
    delta = series.diff()
    gain = delta.clip(lower=0).rolling(window).mean()
    loss = -delta.clip(upper=0).rolling(window).mean()
    rs = gain / loss.replace(0, np.nan)
    return 100 - (100 / (1 + rs))


def max_drawdown(close):
    cumulative_max = close.cummax()
    drawdown = close / cumulative_max - 1
    return as_float(drawdown.min() * 100)


def backtest_ma_cross(data):
    frame = data.copy()
    frame["signal"] = (frame["sma20"] > frame["sma50"]).astype(int)
    frame["position"] = frame["signal"].shift(1).fillna(0)
    frame["strategy_return"] = frame["returns"] * frame["position"]
    strategy_return = ((1 + frame["strategy_return"].dropna()).prod() - 1) * 100
    buy_hold_return = ((frame["close"].iloc[-1] / frame["close"].iloc[0]) - 1) * 100
    active_days = frame[frame["position"] > 0]
    win_rate = (active_days["strategy_return"] > 0).mean() * 100 if len(active_days) else 0
    trades = int((frame["signal"].diff().abs() > 0).sum())

    return {
        "strategyReturnPct": round(as_float(strategy_return), 2),
        "buyHoldReturnPct": round(as_float(buy_hold_return), 2),
        "winRatePct": round(as_float(win_rate), 2),
        "trades": trades,
    }


def annualized_return(returns):
    clean = returns.dropna()
    if len(clean) == 0:
        return 0.0
    return ((1 + clean.mean()) ** 252 - 1) * 100


def forecast_scenarios(last_close, daily_returns, signal, horizon):
    clean = daily_returns.dropna()
    mean_return = as_float(clean.mean())
    daily_vol = as_float(clean.std())
    signal_tilt = (signal / 100) * 0.0018
    base_daily = mean_return * 0.35 + signal_tilt
    horizon_vol = daily_vol * math.sqrt(horizon)

    scenarios = [
        ("Bear", base_daily * horizon - 1.28 * horizon_vol),
        ("Base", base_daily * horizon),
        ("Bull", base_daily * horizon + 1.28 * horizon_vol),
    ]

    return [
        {
            "label": label,
            "price": round(last_close * (1 + move), 2),
            "returnPct": round(move * 100, 2),
        }
        for label, move in scenarios
    ]


def normal_cdf(value):
    return 0.5 * (1 + math.erf(value / math.sqrt(2)))


def forecast_path(last_close, daily_returns, signal, horizon):
    clean = daily_returns.dropna()
    mean_return = as_float(clean.mean())
    daily_vol = as_float(clean.std())
    signal_tilt = (signal / 100) * 0.0018
    base_daily = mean_return * 0.35 + signal_tilt
    steps = range(1, horizon + 1)

    path = []
    for day in steps:
        move = base_daily * day
        band = daily_vol * math.sqrt(day) * 1.28
        sigma = daily_vol * math.sqrt(day)
        z_up = (0 - move) / sigma if sigma else 0
        probability_up = (1 - normal_cdf(z_up)) * 100
        probability_down = 100 - probability_up
        path.append(
            {
                "day": day,
                "base": round(last_close * (1 + move), 2),
                "low": round(last_close * (1 + move - band), 2),
                "high": round(last_close * (1 + move + band), 2),
                "returnPct": round(move * 100, 2),
                "probabilityUpPct": round(as_float(probability_up), 2),
                "probabilityDownPct": round(as_float(probability_down), 2),
                "expectedMovePct": round(abs(move) * 100, 2),
            }
        )
    return path


def score_signal(close, sma20, sma50, rsi14, macd, macd_signal, annual_vol, sharpe, risk):
    trend_score = np.tanh(((sma20 / sma50) - 1) * 18) * 35 if sma50 else 0
    price_trend_score = np.tanh(((close / sma20) - 1) * 16) * 20 if sma20 else 0
    momentum_score = np.clip((rsi14 - 50) * 0.9, -22, 22)
    macd_score = np.tanh((macd - macd_signal) * 4) * 12
    risk_score = np.clip(sharpe * 8 - annual_vol * 0.12, -18, 18)
    raw = trend_score + price_trend_score + momentum_score + macd_score + risk_score
    return float(np.clip(raw * RISK_MULTIPLIER.get(risk, 1.0), -100, 100))


def recommendation(score):
    if score >= 35:
        return "Long bias"
    if score >= 12:
        return "Constructive"
    if score <= -35:
        return "Short bias"
    if score <= -12:
        return "Defensive"
    return "Neutral"


def confidence(score, annual_vol, sample_size):
    base = min(88, 45 + abs(score) * 0.35 + min(sample_size, 500) * 0.04)
    penalty = max(0, annual_vol - 30) * 0.45
    result = max(25, base - penalty)
    if result >= 72:
        return "High"
    if result >= 52:
        return "Medium"
    return "Low"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--ticker", required=True)
    parser.add_argument("--period", default="1y")
    parser.add_argument("--horizon", type=int, default=20)
    parser.add_argument("--risk", default="balanced")
    args = parser.parse_args()

    ticker = args.ticker.upper()
    yf_ticker = yf.Ticker(ticker)
    try:
        history = yf_ticker.history(period=args.period, interval="1d", auto_adjust=True)
    except Exception as exc:
        fail(f"Could not download market data for {ticker}: {exc}")

    if history.empty or len(history) < 60:
        fail(f"Not enough market data returned for {ticker}. Try a liquid US ticker and a longer lookback.")

    frame = pd.DataFrame(index=history.index)
    frame["close"] = history["Close"].astype(float)
    frame["volume"] = history["Volume"].fillna(0).astype(float)
    frame["sma20"] = frame["close"].rolling(20).mean()
    frame["sma50"] = frame["close"].rolling(50).mean()
    frame["returns"] = frame["close"].pct_change()
    frame["rsi14"] = rsi(frame["close"], 14)
    frame["volume20"] = frame["volume"].rolling(20).mean()

    ema12 = frame["close"].ewm(span=12, adjust=False).mean()
    ema26 = frame["close"].ewm(span=26, adjust=False).mean()
    frame["macd"] = ema12 - ema26
    frame["macd_signal"] = frame["macd"].ewm(span=9, adjust=False).mean()
    frame = frame.dropna()

    if len(frame) < 20:
        fail(f"Not enough clean indicator data returned for {ticker}.")

    last = frame.iloc[-1]
    last_close = as_float(last["close"])
    sma20 = as_float(last["sma20"])
    sma50 = as_float(last["sma50"])
    rsi14 = as_float(last["rsi14"])
    macd = as_float(last["macd"])
    macd_signal = as_float(last["macd_signal"])

    daily_returns = frame["returns"].dropna()
    annual_vol = as_float(daily_returns.std() * np.sqrt(252) * 100)
    sharpe = as_float((daily_returns.mean() / daily_returns.std()) * np.sqrt(252))
    downside = daily_returns[daily_returns < 0]
    downside_deviation = as_float(downside.std() * np.sqrt(252) * 100)
    drawdown = max_drawdown(frame["close"])
    var95 = pct(daily_returns.quantile(0.05))
    cvar95 = pct(daily_returns[daily_returns <= daily_returns.quantile(0.05)].mean())
    best_day = pct(daily_returns.max())
    worst_day = pct(daily_returns.min())
    realized_return = ((last_close / as_float(frame["close"].iloc[0])) - 1) * 100

    signal = score_signal(last_close, sma20, sma50, rsi14, macd, macd_signal, annual_vol, sharpe, args.risk)
    scenarios = forecast_scenarios(last_close, daily_returns, signal, args.horizon)
    base_scenario = next((item for item in scenarios if item["label"] == "Base"), scenarios[1])
    expected_return_pct = base_scenario["returnPct"]
    forecast_price = base_scenario["price"]

    info = {}
    try:
        info = yf_ticker.get_info() or {}
    except Exception:
        info = {}

    thesis = [
        f"Trend: 20-day average is {format((sma20 / sma50 - 1) * 100, '.2f')}% versus the 50-day average.",
        f"Momentum: RSI is {rsi14:.1f}, with MACD spread at {(macd - macd_signal):.2f}.",
        f"Risk: annualized volatility is {annual_vol:.1f}%, one-day 95% VaR is {var95:.2f}%, and max drawdown is {drawdown:.1f}% over the lookback.",
        f"Backtest: simple SMA crossover returned {backtest_ma_cross(frame)['strategyReturnPct']:.2f}% over the selected sample.",
    ]

    prices = []
    for index, row in frame.tail(180).iterrows():
        prices.append(
            {
                "date": index.strftime("%Y-%m-%d"),
                "close": round(as_float(row["close"]), 2),
                "sma20": round(as_float(row["sma20"]), 2),
                "sma50": round(as_float(row["sma50"]), 2),
                "volume": int(as_float(row["volume"])),
            }
        )

    result = {
        "ticker": ticker,
        "companyName": info.get("shortName") or info.get("longName") or ticker,
        "sector": info.get("sector") or "",
        "market": {
            "name": info.get("shortName") or info.get("longName") or ticker,
            "exchange": info.get("exchange") or info.get("fullExchangeName") or "",
            "currency": info.get("currency") or "USD",
            "marketCap": fmt_large(info.get("marketCap")),
            "marketCapRaw": int(as_float(info.get("marketCap"))),
            "industry": info.get("industry") or "",
            "country": info.get("country") or "",
            "quoteType": info.get("quoteType") or "",
            "todayDate": frame.index[-1].strftime("%Y-%m-%d"),
            "todayPrice": round(last_close, 2),
        },
        "period": args.period,
        "horizonDays": args.horizon,
        "lastClose": round(last_close, 2),
        "forecastPrice": round(forecast_price, 2),
        "expectedReturnPct": round(expected_return_pct, 2),
        "confidence": confidence(signal, annual_vol, len(frame)),
        "signalScore": round(signal, 1),
        "recommendation": recommendation(signal),
        "thesis": thesis,
        "risk": {
            "annualVolatilityPct": round(annual_vol, 2),
            "maxDrawdownPct": round(drawdown, 2),
            "sharpe": round(sharpe, 2),
            "downsideDeviationPct": round(downside_deviation, 2),
            "var95Pct": round(var95, 2),
            "cvar95Pct": round(cvar95, 2),
            "bestDayPct": round(best_day, 2),
            "worstDayPct": round(worst_day, 2),
        },
        "forecast": {
            "scenarios": scenarios,
            "path": forecast_path(last_close, daily_returns, signal, args.horizon),
        },
        "performance": {
            "lookbackReturnPct": round(as_float(realized_return), 2),
            "annualizedReturnPct": round(as_float(annualized_return(daily_returns)), 2),
            "averageDailyReturnPct": round(pct(daily_returns.mean()), 2),
            "positiveDaysPct": round(as_float((daily_returns > 0).mean() * 100), 2),
            "averageVolume": int(as_float(frame["volume"].tail(20).mean())),
        },
        "backtest": backtest_ma_cross(frame),
        "indicators": {
            "rsi14": round(rsi14, 2),
            "sma20": round(sma20, 2),
            "sma50": round(sma50, 2),
            "macd": round(macd, 2),
            "macdSignal": round(macd_signal, 2),
        },
        "fundamentals": [
            {"label": "Market cap", "value": fmt_large(info.get("marketCap"))},
            {"label": "P/E", "value": fmt_number(info.get("trailingPE"))},
            {"label": "Forward P/E", "value": fmt_number(info.get("forwardPE"))},
            {"label": "Beta", "value": fmt_number(info.get("beta"))},
            {"label": "EPS", "value": fmt_number(info.get("trailingEps"))},
            {"label": "Revenue", "value": fmt_large(info.get("totalRevenue"))},
        ],
        "prices": prices,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "dataSource": "Yahoo Finance via yfinance",
    }

    print(json.dumps(result))


if __name__ == "__main__":
    main()
