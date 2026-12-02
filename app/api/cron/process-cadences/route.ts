import { NextRequest, NextResponse } from "next/server";
import { runOutreachBatch } from "@/lib/cadence-runner";

export const dynamic = "force-dynamic";

function isAuthorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // En desarrollo local sin CRON_SECRET configurado
  const authHeader = req.headers.get("authorization");
  const tokenQuery = req.nextUrl.searchParams.get("secret");
  return authHeader === `Bearer ${secret}` || tokenQuery === secret;
}

/**
 * Motor de ejecución de cadencias (diseñado para Coolify Scheduled Tasks).
 * Con la agenda parametrizada en BD, podés dejar en Coolify un latido fijo (ej. cada 30 min):
 *   wget -qO- --header="Authorization: Bearer $CRON_SECRET" "http://127.0.0.1:3000/api/cron/process-cadences"
 */
export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const batchSizeParam = req.nextUrl.searchParams.get("batchSize");
  const batchSize = batchSizeParam
    ? Math.min(15, Math.max(1, parseInt(batchSizeParam, 10)))
    : undefined;
  const dryRun = req.nextUrl.searchParams.get("dryRun") === "true";
  const skipDelay = req.nextUrl.searchParams.get("skipDelay") === "true" || dryRun;
  const force = req.nextUrl.searchParams.get("force") === "true";

  try {
    const summary = await runOutreachBatch({
      batchSize,
      dryRun,
      skipDelay,
      force,
    });
    return NextResponse.json(summary);
  } catch (err: any) {
    console.error("[Cron process-cadences] Error:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Error interno en cron." },
      { status: 500 }
    );
  }
}
