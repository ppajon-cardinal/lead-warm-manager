const BREVO_API_BASE = "https://api.brevo.com/v3";

export interface BrevoList {
  id: number;
  name: string;
  totalSubscribers: number;
  uniqueSubscribers: number;
}

export interface BrevoContactInput {
  email: string;
  listIds: number[];
  attributes?: Record<string, string | number | boolean | null>;
}

function getBrevoApiKey(): string | null {
  const key = process.env.BREVO_API_KEY?.trim();
  if (!key || key.startsWith("xkeysib-placeholder")) return null;
  return key;
}

export function isBrevoConfigured(): boolean {
  return Boolean(getBrevoApiKey());
}

/**
 * Obtiene las listas disponibles en la cuenta de Brevo para seleccionar destino
 */
export async function fetchBrevoLists(): Promise<{
  ok: boolean;
  lists: BrevoList[];
  error?: string;
}> {
  const apiKey = getBrevoApiKey();
  if (!apiKey) {
    return {
      ok: false,
      lists: [],
      error: "BREVO_API_KEY no está configurada en las variables de entorno.",
    };
  }

  try {
    const res = await fetch(`${BREVO_API_BASE}/contacts/lists?limit=50&offset=0`, {
      method: "GET",
      headers: {
        "api-key": apiKey,
        Accept: "application/json",
      },
      cache: "no-store",
    });

    if (!res.ok) {
      const errText = await res.text();
      return {
        ok: false,
        lists: [],
        error: `Brevo API (${res.status}): ${errText}`,
      };
    }

    const data = await res.json();
    const lists: BrevoList[] = (data?.lists || []).map((l: any) => ({
      id: Number(l.id),
      name: String(l.name),
      totalSubscribers: Number(l.totalSubscribers || 0),
      uniqueSubscribers: Number(l.uniqueSubscribers || 0),
    }));

    return { ok: true, lists };
  } catch (err: any) {
    return {
      ok: false,
      lists: [],
      error: err?.message || "Error al conectar con Brevo API.",
    };
  }
}

/**
 * Crea o actualiza (upsert) un contacto en Brevo y lo asigna a la(s) lista(s) destino
 */
export async function upsertBrevoContact(
  input: BrevoContactInput
): Promise<{ ok: boolean; contactId?: string; error?: string }> {
  const apiKey = getBrevoApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: "BREVO_API_KEY no está configurada.",
    };
  }

  try {
    // Limpiar atributos nulos o vacíos para evitar rechazos de esquema en Brevo
    const cleanAttributes: Record<string, string | number | boolean> = {};
    if (input.attributes) {
      for (const [k, v] of Object.entries(input.attributes)) {
        if (v !== null && v !== undefined && v !== "") {
          cleanAttributes[k] = v;
        }
      }
    }

    const res = await fetch(`${BREVO_API_BASE}/contacts`, {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        email: input.email.toLowerCase().trim(),
        listIds: input.listIds,
        attributes: cleanAttributes,
        updateEnabled: true,
      }),
    });

    // Brevo devuelve 201 (creado con { id }) o 204 (actualizado sin body)
    if (res.status === 204) {
      return { ok: true, contactId: "updated" };
    }

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return {
        ok: true,
        contactId: data?.id ? String(data.id) : "synced",
      };
    }

    const errBody = await res.json().catch(() => ({}));
    return {
      ok: false,
      error: errBody?.message || `Error HTTP ${res.status} al sincronizar con Brevo`,
    };
  } catch (err: any) {
    return {
      ok: false,
      error: err?.message || "Error de red al enviar contacto a Brevo.",
    };
  }
}
