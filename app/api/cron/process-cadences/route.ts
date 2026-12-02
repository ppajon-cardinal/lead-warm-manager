import { NextRequest, NextResponse } from "next/server";
import { runOutreachBatch } from "@/lib/cadence-runner";
import { isImapConfigured, syncHostingerInbox } from "@/lib/imap-sync";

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
 * 1. Sincroniza primero la casilla IMAP (Hostinger) si está configurada para pausar
 *    respuestas reales o posponer Out-of-Office ANTES de enviar la tanda.
 * 2. Ejecuta los envíos que correspondan según ventana horaria ART por base y cuota.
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
    let imapSync = null;
    if (!dryRun && isImapConfigured()) {
      imapSync = await syncHostingerInbox();
    }

    const summary = await runOutreachBatch({
      batchSize,
      dryRun,
      skipDelay,
      force,
    });

    return NextResponse.json({
      ...summary,
      imapSync,
    });
  } catch (err: any) {
    console.error("[Cron process-cadences] Error:", err);
    return NextResponse.json(
      { ok: false, error: err?.message || "Error interno en cron." },
      { status: 500 }
    );
  }
}
