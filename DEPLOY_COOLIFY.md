# Guía de Deploy en Coolify + PostgreSQL

Esta guía deja **Lead Warm Manager** corriendo en producción en tu servidor **Coolify** con:
- Base de datos **PostgreSQL** dedicada con **auto-migración** al arrancar (`db/migrations/`).
- Envíos por tandas controladas (≤ 30 emails/día) y delays aleatorios.
- Tracking de entregas, aperturas, clics y rebotes con **circuit breaker** automático (3%).
- Detección automática de respuestas entrantes (pausa secuencia + reenvía a tu casilla real).
- Subida de contactos ya pulidos a **Brevo**.

---

## 1. Base de Datos PostgreSQL en Coolify

1. En Coolify → **New Resource** → **Database** → **PostgreSQL** (recomendado PostgreSQL 16).
2. Copiá la URL de conexión interna (o externa si corre en otro proyecto) con formato:
   `postgresql://usuario:password@host:5432/nombre_bd`
3. **No hace falta correr SQL manualmente**: al recibir la primera consulta, la aplicación ejecuta automáticamente las migraciones en orden desde `db/migrations/`:
   - `001_initial_schema.sql`
   - `002_multisource_depuration_roi.sql`
   - `003_outreach_tracking_and_replies.sql`
   - `004_auth_and_access_control.sql`
   - `005_sending_schedules_per_base.sql`
   - `006_deliverability_plain_text_mode.sql`
   - `007_imap_sync_and_ooo.sql`
   - `008_reply_handoffs.sql`
   - `009_marketing_leads_investments_roi.sql`

---

## 2. Despliegue de la App en Coolify

1. En Coolify → **New Resource** → **Private/Public Git Repository** → `https://github.com/ppajon-cardinal/lead-warm-manager.git` (rama `main`).
2. **Build Pack:** `Dockerfile` (detectará automáticamente el `Dockerfile` de la raíz).
3. **Port:** `3000`.
4. **Environment Variables** (cargar todas como Runtime; `NEXT_PUBLIC_APP_URL` también como Build Variable):

```env
NEXT_PUBLIC_APP_URL=https://warm.tu-dominio.com
DATABASE_URL=postgresql://postgres:tu-password@tu-servicio-postgres:5432/lead_manager
# DATABASE_SSL=true  # Descomentar solo si tu Postgres externo requiere SSL

# Resend (usar DOMINIO SECUNDARIO de calentamiento, nunca el corporativo principal)
RESEND_API_KEY=re_...
RESEND_FROM_EMAIL="Santiago de Latincoming <santiago@tu-dominio-secundario.com>"
RESEND_REPLY_TO="santiago@tu-dominio-secundario.com"
RESEND_WEBHOOK_SECRET=whsec_...

# Secretos internos (generar cadenas aleatorias largas)
CRON_SECRET=tu-secreto-cron-largo
INBOUND_WEBHOOK_SECRET=tu-secreto-respuestas-largo
UNSUBSCRIBE_SECRET=tu-secreto-bajas-largo
AUTH_SECRET=tu-secreto-sesion-largo
# Opcional: firma de enlaces 1-clic para Comercial y webhook automático de Odoo
# HANDOFF_SECRET=tu-secreto-handoff-largo
# ODOO_WEBHOOK_SECRET=tu-secreto-webhook-odoo

# Opcional: admin inicial automático (si no se define, se crea desde /login la primera vez)
# ADMIN_EMAIL=admin@tu-dominio.com
# ADMIN_PASSWORD=clave-inicial-segura

# Warmup conservador (≤ 30 emails/día)
MAX_DAILY_EMAILS=30
MIN_SECONDS_BETWEEN_EMAILS=45
MAX_SECONDS_BETWEEN_EMAILS=120

# Brevo (SOLO para subir contactos ya pulidos/calentados a tu Base Maestra)
BREVO_API_KEY=xkeysib-...
BREVO_DEFAULT_LIST_ID=2

# Lectura IMAP de respuestas en Hostinger (opcional recomendado, sin marcar como leídos)
IMAP_HOST=imap.hostinger.com
IMAP_PORT=993
IMAP_USER=vbravo@tripssouthamerica.com
IMAP_PASSWORD=tu-password-de-casilla-hostinger
```

---

## 3. Scheduled Task (Cron) en Coolify para Envíos por Tandas

Dentro del recurso en Coolify → pestaña **Scheduled Tasks** → **Add Scheduled Task**:

- **Name:** `Process Outreach Cadences`
- **Frequency:** `*/30 * * * *` *(Latido cada 30 min; los días, ventanas horarias en hora Argentina por base, intervalos y tamaños de tanda se configuran directo desde **Métricas & ROI → Agenda de Envíos & Bases (ART)** en la app)*
- **Timeout:** `600` segundos *(cada tanda con delays aleatorios de 45–120s puede tardar hasta ~8 minutos)*
- **Command:**
```sh
wget -qO- --header="Authorization: Bearer $CRON_SECRET" "http://127.0.0.1:3000/api/cron/process-cadences"
```
*(Para probar sin enviar emails reales, agregá `&dryRun=true` al final de la URL).*

---

## 4. Webhook de Resend (Entregas, Aperturas, Clics y Rebotes)

En tu panel de **Resend** → **Webhooks** → **Add Webhook**:
- **Endpoint URL:** `https://warm.tu-dominio.com/api/webhooks/resend`
- **Events:** marcar `email.delivered`, `email.opened`, `email.clicked`, `email.bounced`, `email.complained`.
- Copiar el **Signing Secret** (`whsec_...`) y pegarlo en `RESEND_WEBHOOK_SECRET` en Coolify.

---

## 5. Detección Automática de Respuestas (Cloudflare Email Routing — Gratis)

Para que cuando alguien conteste a `santiago@tu-dominio-secundario.com`:
1. El correo **te llegue a tu casilla real** para responder 1 a 1.
2. Nuestra app **detecte la respuesta al instante, pause la secuencia y la muestre en "Métricas & ROI"**.

En **Cloudflare** (donde gestionás el DNS del dominio secundario) → **Email Routing** → **Email Workers** → crear un worker con este código y asignarlo a `santiago@tu-dominio-secundario.com`:

```js
export default {
  async email(message, env, ctx) {
    // 1. Reenviar el correo intacto a tu bandeja real para responder 1 a 1
    await message.forward("tu-casilla-real@latincoming.com");

    // 2. Leer un extracto del texto y avisar a Lead Warm Manager
    const rawText = await new Response(message.raw).text();
    const snippet = rawText.slice(0, 3000);

    await fetch("https://warm.tu-dominio.com/api/webhooks/inbound-reply", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer TU_INBOUND_WEBHOOK_SECRET",
      },
      body: JSON.stringify({
        from: message.from,
        subject: message.headers.get("subject") || "",
        text: snippet,
        provider: "cloudflare_email_worker",
      }),
    });
  },
};
```
