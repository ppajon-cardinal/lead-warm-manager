import dns from "dns/promises";

export interface DomainMxResult {
  domain: string;
  valid: boolean;
  mxHost?: string;
  error?: string;
}

const MX_TIMEOUT_MS = 3500;

async function resolveMxWithTimeout(domain: string): Promise<DomainMxResult> {
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("DNS timeout")), MX_TIMEOUT_MS)
      ),
    ]);

    if (Array.isArray(records) && records.length > 0) {
      const sorted = [...records].sort((a, b) => a.priority - b.priority);
      const topHost = sorted[0]?.exchange;
      if (topHost && topHost !== ".") {
        return { domain, valid: true, mxHost: topHost };
      }
    }

    return { domain, valid: false, error: "Sin registros MX" };
  } catch (err: any) {
    const code = err?.code || err?.message || "DNS_ERROR";
    // En timeout temporal de red, no marcamos falsamente como inválido definitivo
    if (code === "DNS timeout" || code === "ETIMEOUT" || code === "SERVFAIL") {
      return { domain, valid: true, error: `Timeout DNS (${code}) - permitido para reintento` };
    }
    return { domain, valid: false, error: String(code) };
  }
}

/**
 * Verifica registros DNS/MX para una lista de correos agrupando por dominio único
 * y ejecutando con concurrencia controlada para no saturar DNS.
 */
export async function verifyEmailsBatchMx(
  emails: string[],
  concurrency = 25
): Promise<Map<string, DomainMxResult>> {
  const uniqueDomains = Array.from(
    new Set(
      emails
        .map((e) => e.toLowerCase().trim().split("@")[1])
        .filter((d): d is string => Boolean(d && d.includes(".")))
    )
  );

  const results = new Map<string, DomainMxResult>();
  let cursor = 0;

  async function worker() {
    while (cursor < uniqueDomains.length) {
      const domain = uniqueDomains[cursor++];
      const res = await resolveMxWithTimeout(domain);
      results.set(domain, res);
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, uniqueDomains.length) },
    () => worker()
  );

  await Promise.all(workers);
  return results;
}
