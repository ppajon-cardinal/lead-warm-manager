import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import { query } from "@/lib/db";
import { extractEmailAddress } from "@/lib/reply-classifier";
import { processInboundMessage } from "@/lib/inbound-processor";

export interface ImapConfig {
  host: string;
  port: number;
  user: string;
  password: string;
}

export function getImapConfig(): ImapConfig | null {
  const host = process.env.IMAP_HOST?.trim();
  const user = process.env.IMAP_USER?.trim();
  const password = process.env.IMAP_PASSWORD;
  if (!host || !user || !password) return null;

  return {
    host,
    port: parseInt(process.env.IMAP_PORT || "993", 10) || 993,
    user,
    password,
  };
}

export function isImapConfigured(): boolean {
  return Boolean(getImapConfig());
}

export interface ImapSyncSummary {
  ok: boolean;
  configured: boolean;
  checkedCount: number;
  humanReplies: number;
  oooReplies: number;
  bounces: number;
  error?: string;
}

const globalForImap = globalThis as unknown as {
  __imapSyncPromise?: Promise<ImapSyncSummary>;
};

function flattenHeaders(
  headerMap: Map<string, any> | undefined
): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  if (!headerMap) return out;
  for (const [k, v] of headerMap.entries()) {
    if (typeof v === "string") {
      out[k] = v;
    } else if (Array.isArray(v)) {
      out[k] = v.map((item) => String(item));
    } else if (v && typeof v === "object" && "text" in v) {
      out[k] = String(v.text);
    } else if (v !== undefined && v !== null) {
      out[k] = String(v);
    }
  }
  return out;
}

/**
 * Sincroniza la bandeja de entrada vía IMAP (Hostinger) usando BODY.PEEK[]
 * para no alterar el estado de leído/no-leído del usuario en Webmail.
 */
export async function syncHostingerInbox(): Promise<ImapSyncSummary> {
  const cfg = getImapConfig();
  if (!cfg) {
    return {
      ok: true,
      configured: false,
      checkedCount: 0,
      humanReplies: 0,
      oooReplies: 0,
      bounces: 0,
    };
  }

  if (globalForImap.__imapSyncPromise) {
    return globalForImap.__imapSyncPromise;
  }

  globalForImap.__imapSyncPromise = (async () => {
    const client = new ImapFlow({
      host: cfg.host,
      port: cfg.port,
      secure: cfg.port === 993,
      auth: {
        user: cfg.user,
        pass: cfg.password,
      },
      logger: false,
    });

    let checkedCount = 0;
    let humanReplies = 0;
    let oooReplies = 0;
    let bounces = 0;

    try {
      await query(
        `INSERT INTO imap_sync_state (account_email)
         VALUES ($1)
         ON CONFLICT (account_email) DO NOTHING`,
        [cfg.user.toLowerCase()]
      );

      const { rows: stateRows } = await query<{
        uid_validity: string;
        last_uid: string;
      }>(
        "SELECT uid_validity::text, last_uid::text FROM imap_sync_state WHERE account_email = $1 LIMIT 1",
        [cfg.user.toLowerCase()]
      );

      let storedUidValidity = Number(stateRows[0]?.uid_validity || 0);
      let lastUid = Number(stateRows[0]?.last_uid || 0);

      await client.connect();
      const lock = await client.getMailboxLock("INBOX");

      try {
        const mailbox = client.mailbox;
        const currentUidValidity = Number((mailbox && typeof mailbox === "object" ? mailbox.uidValidity : 0) || 0);

        if (storedUidValidity !== 0 && currentUidValidity !== 0 && storedUidValidity !== currentUidValidity) {
          lastUid = 0;
        }

        let targetUids: number[] = [];

        if (lastUid === 0) {
          // Primer arranque: revisar solo mensajes de las últimas 24 horas para no importar historial antiguo
          const sinceDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
          const found = await client.search({ since: sinceDate }, { uid: true });
          targetUids = Array.isArray(found) ? found : [];
        } else {
          // Buscar UIDs estrictamente mayores a lastUid
          const found = await client.search({ uid: `${lastUid + 1}:*` }, { uid: true });
          targetUids = (Array.isArray(found) ? found : []).filter((u) => u > lastUid);
        }

        let highestUid = lastUid;
        const ownAddresses = [
          cfg.user.toLowerCase(),
          extractEmailAddress(process.env.RESEND_FROM_EMAIL || ""),
        ].filter(Boolean);

        if (targetUids.length > 0) {
          // Procesar en bloques de hasta 50 para mantener rapidez
          const batchUids = targetUids.slice(0, 50);
          for await (const msg of client.fetch(
            batchUids,
            { uid: true, source: true },
            { uid: true }
          )) {
            if (msg.uid > highestUid) highestUid = msg.uid;
            if (!msg.source) continue;

            checkedCount++;
            const parsed = await simpleParser(msg.source);
            const fromEmail = extractEmailAddress(
              parsed.from?.value?.[0]?.address || parsed.from?.text || ""
            );
            if (!fromEmail || ownAddresses.includes(fromEmail)) {
              continue;
            }

            const subject = parsed.subject || "";
            const bodyText =
              parsed.text ||
              (typeof parsed.html === "string"
                ? parsed.html.replace(/<[^>]+>/g, " ")
                : "");

            const res = await processInboundMessage({
              fromEmail,
              subject,
              text: bodyText,
              provider: "imap_hostinger",
              headers: flattenHeaders(parsed.headers),
              imapUid: msg.uid,
              ownAddresses,
            });

            if (res.matched && res.actionTaken !== "duplicate_ignored") {
              if (res.actionTaken === "paused_as_replied") humanReplies++;
              if (res.actionTaken === "postponed_ooo") oooReplies++;
              if (res.actionTaken === "suppressed_bounced") bounces++;
            }
          }
        } else if (lastUid === 0 && mailbox && typeof mailbox === "object" && mailbox.uidNext) {
          highestUid = Math.max(0, Number(mailbox.uidNext) - 1);
        }

        await query(
          `UPDATE imap_sync_state
           SET uid_validity = $1,
               last_uid = GREATEST(last_uid, $2),
               last_checked_at = now(),
               last_status = 'ok',
               last_error = NULL,
               processed_count = processed_count + $3,
               ooo_count = ooo_count + $4,
               bounced_count = bounced_count + $5,
               updated_at = now()
           WHERE account_email = $6`,
          [
            currentUidValidity || storedUidValidity,
            highestUid,
            humanReplies,
            oooReplies,
            bounces,
            cfg.user.toLowerCase(),
          ]
        );
      } finally {
        lock.release();
      }

      await client.logout();

      return {
        ok: true,
        configured: true,
        checkedCount,
        humanReplies,
        oooReplies,
        bounces,
      };
    } catch (err: any) {
      const msg = err?.message || "Error al conectar por IMAP.";
      console.error("[IMAP Sync] Error:", msg);
      try {
        await query(
          `UPDATE imap_sync_state
           SET last_checked_at = now(),
               last_status = 'error',
               last_error = $1,
               updated_at = now()
           WHERE account_email = $2`,
          [msg.slice(0, 500), cfg.user.toLowerCase()]
        );
      } catch {
        // Ignorar error secundario
      }
      try {
        await client.close();
      } catch {
        // Ignorar
      }
      return {
        ok: false,
        configured: true,
        checkedCount,
        humanReplies,
        oooReplies,
        bounces,
        error: msg,
      };
    } finally {
      globalForImap.__imapSyncPromise = undefined;
    }
  })();

  return globalForImap.__imapSyncPromise;
}
