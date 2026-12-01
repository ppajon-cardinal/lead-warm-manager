import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase";
import { verifyUnsubscribeToken } from "@/lib/template-engine";

export const dynamic = "force-dynamic";

async function processUnsubscribe(token: string | null) {
  if (!token) {
    return { ok: false, message: "Enlace de baja inválido o incompleto." };
  }

  const verified = verifyUnsubscribeToken(token);
  if (!verified) {
    return { ok: false, message: "El enlace de baja expiró o no es válido." };
  }

  const nowIso = new Date().toISOString();

  await supabaseAdmin
    .from("suppression_list")
    .upsert(
      [
        {
          email: verified.email,
          reason: "unsubscribed",
          source_note: "Baja voluntaria vía enlace en email",
        },
      ],
      { onConflict: "email" }
    );

  await supabaseAdmin
    .from("leads")
    .update({
      status: "unsubscribed",
      validation_status: "suppressed",
      unsubscribed_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", verified.leadId);

  await supabaseAdmin
    .from("cadence_enrollments")
    .update({
      status: "paused",
      updated_at: nowIso,
    })
    .eq("lead_id", verified.leadId)
    .eq("status", "active");

  return {
    ok: true,
    email: verified.email,
    message: "Tu correo fue dado de baja correctamente. No recibirás más mensajes de nuestra parte.",
  };
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const result = await processUnsubscribe(token);

  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Preferencias de Correo</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 16px; }
      .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 32px; max-width: 440px; text-align: center; box-shadow: 0 4px 16px rgba(15,23,42,0.06); }
      h1 { font-size: 18px; margin: 0 0 12px; }
      p { font-size: 14px; color: #475569; line-height: 1.5; margin: 0; }
      .badge { display: inline-block; margin-top: 16px; padding: 4px 10px; border-radius: 999px; font-size: 12px; font-family: monospace; background: #f1f5f9; color: #334155; }
    </style>
  </head>
  <body>
    <div class="card">
      <h1>${result.ok ? "Baja confirmada" : "Enlace no válido"}</h1>
      <p>${result.message}</p>
      ${result.ok && result.email ? `<div class="badge">${result.email}</div>` : ""}
    </div>
  </body>
</html>`;

  return new NextResponse(html, {
    status: result.ok ? 200 : 400,
    headers: { "Content-Type": "text/html; charset=utf-8" },
  });
}

// Soporte RFC 8058 One-Click List-Unsubscribe (Gmail / Yahoo)
export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  const result = await processUnsubscribe(token);
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
