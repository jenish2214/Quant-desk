import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";

const runFile = promisify(execFile);

type AnalyzeRequest = {
  ticker?: string;
  period?: string;
  horizonDays?: number;
  risk?: string;
};

const allowedPeriods = new Set(["6mo", "1y", "2y", "5y"]);
const allowedRisk = new Set(["defensive", "balanced", "aggressive"]);

type ExecFileError = Error & {
  stdout?: string;
};

function cleanTicker(value: string) {
  return value.trim().toUpperCase().replace(/[^A-Z0-9.-]/g, "").slice(0, 12);
}

export async function POST(request: Request) {
  const body = (await request.json()) as AnalyzeRequest;
  const ticker = cleanTicker(body.ticker ?? "");
  const period = allowedPeriods.has(body.period ?? "") ? body.period ?? "1y" : "1y";
  const risk = allowedRisk.has(body.risk ?? "") ? body.risk ?? "balanced" : "balanced";
  const horizonDays = Math.min(Math.max(Number(body.horizonDays ?? 20), 5), 252);

  if (!ticker) {
    return NextResponse.json({ error: "Enter a ticker symbol." }, { status: 400 });
  }

  const scriptPath = path.join(process.cwd(), "python", "analyze_stock.py");

  try {
    const { stdout } = await runFile(
      "python3",
      [scriptPath, "--ticker", ticker, "--period", period, "--horizon", String(horizonDays), "--risk", risk],
      {
        timeout: 45_000,
        maxBuffer: 1024 * 1024 * 8,
        env: { ...process.env, PYTHONUNBUFFERED: "1" },
      },
    );

    return NextResponse.json(JSON.parse(stdout));
  } catch (error) {
    const execError = error as ExecFileError;
    let pythonMessage = "";

    if (execError.stdout) {
      try {
        const parsed = JSON.parse(execError.stdout) as { error?: string };
        pythonMessage = parsed.error ?? "";
      } catch {
        pythonMessage = "";
      }
    }

    const message = error instanceof Error ? error.message : "Python analytics process failed.";

    return NextResponse.json(
      {
        error:
          pythonMessage ||
          "Python analytics failed. Install requirements with `python3 -m pip install -r requirements.txt`, then try again.",
        detail: message,
      },
      { status: 500 },
    );
  }
}
