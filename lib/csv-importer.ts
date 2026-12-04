import Papa from "papaparse";
import { z } from "zod";
import {
  type EmailValidationStatus,
  type LeadMetadata,
  type RelevanceTier,
} from "@/types/database";

// Direcciones técnicas/no-contacto que NUNCA deben recibir outreach
// NOTA: En turismo B2B, info@, hello@, sales@, reservations@ SÍ son correos reales de agencias y NO se bloquean.
const BLOCKED_LOCAL_PARTS = new Set([
  "noreply",
  "no-reply",
  "no_reply",
  "donotreply",
  "do-not-reply",
  "mailer-daemon",
  "postmaster",
  "hostmaster",
  "webmaster",
  "abuse",
  "bounce",
  "bounces",
  "unsubscribe",
  "privacy",
  "gdpr",
  "dpo",
  "legal",
  "security",
  "spam",
  "null",
  "test",
]);

const DISPOSABLE_DOMAINS = new Set([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "guerrillamail.com",
  "10minutemail.com",
  "yopmail.com",
  "sharklasers.com",
  "throwaway.email",
  "trashmail.com",
  "fakeinbox.com",
  "getnada.com",
]);

const FREE_EMAIL_DOMAINS = new Set([
  "gmail.com",
  "yahoo.com",
  "yahoo.co.uk",
  "hotmail.com",
  "outlook.com",
  "live.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "protonmail.com",
  "proton.me",
  "gmx.com",
  "mail.com",
]);

// Mapa de prefijos telefónicos internacionales -> país e idioma sugerido
const PHONE_PREFIX_MAP: Record<
  string,
  { country: string; language: "en" | "es" | "pt" | "de" | "fr" }
> = {
  "1": { country: "United States / Canada", language: "en" },
  "31": { country: "Netherlands", language: "en" },
  "32": { country: "Belgium", language: "fr" },
  "33": { country: "France", language: "fr" },
  "34": { country: "Spain", language: "es" },
  "39": { country: "Italy", language: "en" },
  "41": { country: "Switzerland", language: "de" },
  "43": { country: "Austria", language: "de" },
  "44": { country: "United Kingdom", language: "en" },
  "45": { country: "Denmark", language: "en" },
  "46": { country: "Sweden", language: "en" },
  "47": { country: "Norway", language: "en" },
  "49": { country: "Germany", language: "de" },
  "51": { country: "Peru", language: "es" },
  "52": { country: "Mexico", language: "es" },
  "54": { country: "Argentina", language: "es" },
  "55": { country: "Brazil", language: "pt" },
  "56": { country: "Chile", language: "es" },
  "57": { country: "Colombia", language: "es" },
  "58": { country: "Venezuela", language: "es" },
  "593": { country: "Ecuador", language: "es" },
  "598": { country: "Uruguay", language: "es" },
  "61": { country: "Australia", language: "en" },
  "64": { country: "New Zealand", language: "en" },
  "91": { country: "India", language: "en" },
  "351": { country: "Portugal", language: "pt" },
  "353": { country: "Ireland", language: "en" },
};

const TLD_COUNTRY_MAP: Record<
  string,
  { country: string; language: "en" | "es" | "pt" | "de" | "fr" }
> = {
  ".co.uk": { country: "United Kingdom", language: "en" },
  ".uk": { country: "United Kingdom", language: "en" },
  ".fr": { country: "France", language: "fr" },
  ".de": { country: "Germany", language: "de" },
  ".ch": { country: "Switzerland", language: "de" },
  ".at": { country: "Austria", language: "de" },
  ".es": { country: "Spain", language: "es" },
  ".com.br": { country: "Brazil", language: "pt" },
  ".br": { country: "Brazil", language: "pt" },
  ".pt": { country: "Portugal", language: "pt" },
  ".com.ar": { country: "Argentina", language: "es" },
  ".cl": { country: "Chile", language: "es" },
  ".pe": { country: "Peru", language: "es" },
  ".com.mx": { country: "Mexico", language: "es" },
  ".mx": { country: "Mexico", language: "es" },
  ".com.au": { country: "Australia", language: "en" },
  ".ca": { country: "Canada", language: "en" },
  ".nl": { country: "Netherlands", language: "en" },
  ".it": { country: "Italy", language: "en" },
};

// Esquema de validación flexible (multi-origen: Mailerfind, ferias, CRM, LinkedIn, etc.)
export const LeadImportSchema = z.object({
  first_name: z.string().optional().default("").transform((v) => v.trim()),
  last_name: z.string().optional().default("").transform((v) => v.trim()),
  email: z
    .string()
    .email("Email con formato inválido")
    .transform((val) => val.toLowerCase().trim()),
  phone: z.string().optional().default("").transform((v) => v.trim()),
  instagram_handle: z.string().optional().default("").transform((v) => v.trim()),
  company_name: z.string().optional().default("").transform((v) => v.trim()),
  company_website: z.string().optional().default("").transform((v) => v.trim()),
  company_country: z.string().optional().default("").transform((v) => v.trim()),
  linkedin_url: z
    .string()
    .optional()
    .transform((val) => (val && val.trim() ? val.trim() : undefined)),
  preferred_language: z
    .enum(["en", "es", "pt", "de", "fr"])
    .catch("en")
    .default("en"),
  interests: z.array(z.string()).default([]),
  status: z
    .enum([
      "new",
      "in_sequence",
      "replied",
      "assigned_to_sales",
      "added_to_master",
      "unresponsive",
      "bounced",
      "unsubscribed",
    ])
    .catch("new")
    .default("new"),
  validation_status: z
    .enum(["pending", "valid_mx", "invalid_mx", "role_blocked", "suppressed"])
    .default("pending"),
  relevance_tier: z
    .enum(["high", "medium", "low", "competitor", "unscored"])
    .default("unscored"),
  relevance_reason: z.string().optional(),
  notes: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional().default({}),
});

export type ValidatedLead = z.infer<typeof LeadImportSchema>;

export type ImportErrorCategory =
  | "empty_email"
  | "duplicate_csv"
  | "blocked_role"
  | "invalid_syntax";

export interface ImportError {
  row: number;
  email?: string;
  field?: string;
  message: string;
  category?: ImportErrorCategory;
  first_name?: string;
  last_name?: string;
  company_name?: string;
  company_country?: string;
}

export interface CSVImportResult {
  validLeads: ValidatedLead[];
  errors: ImportError[];
  detectedFormat: "mailerfind" | "generic";
  summary: {
    totalRows: number;
    validCount: number;
    errorCount: number;
    duplicateCount: number;
    blockedRoleCount: number;
    highRelevanceCount: number;
    mediumRelevanceCount: number;
    lowRelevanceCount: number;
    competitorCount: number;
  };
}

/**
 * Normaliza nombres de columnas en inglés, español y formato nativo de Mailerfind
 */
function normalizeHeader(header: string): string {
  const h = header.toLowerCase().trim().replace(/[\s_-]+/g, "");
  if (["firstname", "nombre", "fname", "nombredelcontacto"].includes(h)) return "first_name";
  if (["lastname", "apellido", "apellidos", "lname"].includes(h)) return "last_name";
  if (["email", "correo", "correoelectronico", "mail"].includes(h)) return "email";
  if (["username", "instagram", "instagramhandle", "handle", "ig", "usuario"].includes(h)) return "instagram_handle";
  if (["biography", "bio", "descripcion", "description"].includes(h)) return "biography";
  if (["phonenumber", "phone", "telefono", "whatsapp", "tel", "mobile"].includes(h)) return "phone";
  if (["phoneextension", "countrycode", "prefijo", "ext"].includes(h)) return "phone_extension";
  if (["followers", "seguidores"].includes(h)) return "followers";
  if (["company", "companyname", "empresa", "agencia", "touroperator", "agency"].includes(h)) return "company_name";
  if (["website", "web", "sitioweb", "url", "dominio"].includes(h)) return "company_website";
  if (["country", "pais", "nacion", "mercado"].includes(h)) return "company_country";
  if (["linkedin", "linkedinurl", "perfillinkedin"].includes(h)) return "linkedin_url";
  if (["interests", "intereses", "tags", "etiquetas", "temas", "categoria", "category"].includes(h)) return "interests";
  if (["language", "idioma", "lenguaje", "preferredlanguage"].includes(h)) return "preferred_language";
  if (["notes", "notas", "comentarios"].includes(h)) return "notes";
  return header.trim();
}

function parseInterests(raw: unknown): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
  }
  if (typeof raw === "string") {
    return raw
      .split(/[,;|/]/)
      .map((tag) => tag.trim().toLowerCase())
      .filter((tag) => tag.length > 0);
  }
  return [];
}

function parseLanguage(raw: unknown): "en" | "es" | "pt" | "de" | "fr" | null {
  if (!raw || typeof raw !== "string") return null;
  const lang = raw.trim().toLowerCase();
  if (!lang) return null;
  if (["es", "spa", "spanish", "español"].includes(lang)) return "es";
  if (["pt", "por", "portuguese", "portugués", "portugues"].includes(lang)) return "pt";
  if (["de", "ger", "german", "alemán", "aleman"].includes(lang)) return "de";
  if (["fr", "fre", "french", "francés", "frances"].includes(lang)) return "fr";
  if (["en", "eng", "english", "inglés", "ingles"].includes(lang)) return "en";
  return null;
}

/**
 * Revisa si un email es técnico/descartable (sin bloquear info@/hello@/sales@)
 */
export function checkEmailSyntaxAndRole(email: string): {
  blocked: boolean;
  reason?: string;
} {
  const [localPart, domain] = email.toLowerCase().trim().split("@");
  if (!localPart || !domain) {
    return { blocked: true, reason: "Formato de email incompleto" };
  }
  if (BLOCKED_LOCAL_PARTS.has(localPart)) {
    return { blocked: true, reason: `Dirección técnica bloqueada (${localPart}@)` };
  }
  if (DISPOSABLE_DOMAINS.has(domain)) {
    return { blocked: true, reason: `Dominio descartable (${domain})` };
  }
  return { blocked: false };
}

/**
 * Infiere país e idioma desde phone_extension o TLD del correo
 */
function inferGeoFromSignals(
  phoneExt?: string,
  email?: string
): { country?: string; language?: "en" | "es" | "pt" | "de" | "fr" } {
  if (phoneExt) {
    const cleanExt = phoneExt.replace(/[^\d]/g, "");
    if (PHONE_PREFIX_MAP[cleanExt]) {
      return PHONE_PREFIX_MAP[cleanExt];
    }
  }
  if (email && email.includes("@")) {
    const domain = email.split("@")[1].toLowerCase();
    for (const [tld, geo] of Object.entries(TLD_COUNTRY_MAP)) {
      if (domain.endsWith(tld)) {
        return geo;
      }
    }
  }
  return {};
}

/**
 * Deriva un nombre limpio de empresa cuando el CSV (ej. Mailerfind) no trae columna company
 */
function deriveCompanyName(instagramHandle: string, email: string): string {
  const domain = email.split("@")[1]?.toLowerCase() || "";
  if (domain && !FREE_EMAIL_DOMAINS.has(domain)) {
    const root = domain.split(".")[0];
    if (root && root.length >= 2) {
      return root
        .replace(/[-_]+/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }
  if (instagramHandle) {
    return instagramHandle
      .replace(/^@+/, "")
      .replace(/^_+|_+$/g, "")
      .replace(/[._-]+/g, " ")
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return "";
}

/**
 * Evalúa relevancia B2B para turismo receptivo en Latinoamérica usando biografía/notas
 */
export function scoreLeadRelevance(
  biography: string,
  companyName: string,
  existingInterests: string[]
): {
  tier: RelevanceTier;
  reason: string;
  extractedInterests: string[];
} {
  const text = `${biography} ${companyName} ${existingInterests.join(" ")}`.toLowerCase();
  if (!text.trim()) {
    return { tier: "unscored", reason: "Sin biografía ni contexto", extractedInterests: existingInterests };
  }

  // 1. Detección de posible competidor / DMC receptivo en destino
  const competitorSignals = [
    /\bdmc\b/,
    /receptiv[oa]/,
    /incoming\s+(agency|operator|dmc)/,
    /ground\s+handler/,
    /operador\s+receptivo/,
  ];
  if (competitorSignals.some((re) => re.test(text))) {
    return {
      tier: "competitor",
      reason: "Posible DMC / operador receptivo (revisar antes de contactar)",
      extractedInterests: Array.from(new Set([...existingInterests, "dmc"])),
    };
  }

  // Extraer intereses automáticos de la biografía
  const tagRules: [RegExp, string][] = [
    [/latin\s*america|south\s*america|sudam[eé]rica|latinoam[eé]rica|cone\s*sul/, "latin-america"],
    [/patagonia|ushuaia|bariloche|el\s*calafate/, "patagonia"],
    [/argentina|mendoza|buenos\s*aires/, "argentina"],
    [/chile|atacama/, "chile"],
    [/peru|per[uú]|machu\s*picchu|galapagos|ecuador|bolivia|colombia/, "andes"],
    [/luxury|lujo|high[- ]end|bespoke|vip|exclusiv/, "luxury"],
    [/tailor[- ]?made|a\s*medida|custom\s*travel|fit\b/, "tailor-made"],
    [/adventure|aventura|trekking|hiking|expedition|off\s*the\s*beaten/, "adventure"],
    [/wine|vino|enoturismo|gastronom|culinary/, "wine-gastronomy"],
    [/small\s*group|cultural|wildlife|nature|naturaleza|responsible|sustainab/, "nature-culture"],
    [/mice|corporate|incentive|corporativo/, "mice"],
    [/hotel|resort|lodge|villa/, "hospitality"],
  ];

  const extracted = new Set(existingInterests);
  for (const [regex, tag] of tagRules) {
    if (regex.test(text)) extracted.add(tag);
  }

  const hasLatam =
    /latin\s*america|south\s*america|sudam[eé]rica|latinoam[eé]rica|patagonia|argentina|chile|mendoza|atacama|andes|peru|per[uú]|galapagos|lata\b|cone\s*sul/.test(
      text
    );
  const hasOutboundTravel =
    /tour\s*operator|travel\s*agenc|holidays|tailor[- ]?made|bespoke|tours|voyages|reisen|viagens|itinerar|travel\s*specialist|small\s*group|expedition/.test(
      text
    );
  const hasOtherRegionOnly =
    /africa|india|indian\s*ocean|sri\s*lanka|asia|japan|europe|middle\s*east|safari/.test(text);

  if (hasLatam) {
    return {
      tier: "high",
      reason: hasOutboundTravel
        ? "Agencia/operador con mención directa a Sudamérica/Latam"
        : "Menciona destinos de Latinoamérica",
      extractedInterests: Array.from(extracted),
    };
  }

  if (hasOutboundTravel && !hasOtherRegionOnly) {
    return {
      tier: "medium",
      reason: "Operador/agencia emisiva (sin región exclusiva declarada)",
      extractedInterests: Array.from(extracted),
    };
  }

  if (hasOtherRegionOnly && !hasLatam) {
    return {
      tier: "low",
      reason: "Especializado en otras regiones (África/Asia/India)",
      extractedInterests: Array.from(extracted),
    };
  }

  return {
    tier: "medium",
    reason: "Perfil de viajes general — revisar afinidad",
    extractedInterests: Array.from(extracted),
  };
}

/**
 * Parsea, normaliza y evalúa el contenido de un CSV (Mailerfind o cualquier otra fuente)
 */
export function parseAndValidateLeadCSV(csvContent: string): Promise<CSVImportResult> {
  return new Promise((resolve) => {
    Papa.parse<Record<string, unknown>>(csvContent, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: normalizeHeader,
      complete: (results) => {
        const rows = results.data;
        const fields = results.meta.fields || [];
        const detectedFormat: "mailerfind" | "generic" =
          fields.includes("instagram_handle") && fields.includes("biography")
            ? "mailerfind"
            : "generic";

        const validLeads: ValidatedLead[] = [];
        const errors: ImportError[] = [];
        const seenEmails = new Set<string>();

        let duplicateCount = 0;
        let blockedRoleCount = 0;
        let highRelevanceCount = 0;
        let mediumRelevanceCount = 0;
        let lowRelevanceCount = 0;
        let competitorCount = 0;

        rows.forEach((row, index) => {
          const rowNumber = index + 2;
          const rawEmail = String(row.email || "").trim().toLowerCase();
          const rowFirstName = row.first_name
            ? String(row.first_name).trim()
            : row.name
              ? String(row.name).trim().split(" ")[0]
              : "";
          const rowLastName = row.last_name
            ? String(row.last_name).trim()
            : row.name
              ? String(row.name).trim().split(" ").slice(1).join(" ")
              : "";
          const rowIg = row.instagram_handle
            ? String(row.instagram_handle).trim().replace(/^@+/, "")
            : "";
          const rowPhoneExt = row.phone_extension
            ? String(row.phone_extension).trim()
            : "";
          const rowInferredGeo = inferGeoFromSignals(rowPhoneExt, rawEmail);
          const rowCompanyName = row.company_name
            ? String(row.company_name).trim()
            : deriveCompanyName(rowIg, rawEmail);
          const rowCountry = row.company_country
            ? String(row.company_country).trim()
            : rowInferredGeo.country || "";

          if (!rawEmail) {
            errors.push({
              row: rowNumber,
              field: "email",
              message: "Fila omitida: el campo de correo electrónico está vacío.",
              category: "empty_email",
              first_name: rowFirstName,
              last_name: rowLastName,
              company_name: rowCompanyName,
              company_country: rowCountry,
            });
            return;
          }

          if (seenEmails.has(rawEmail)) {
            duplicateCount++;
            errors.push({
              row: rowNumber,
              email: rawEmail,
              field: "email",
              message: `Correo duplicado dentro del archivo (${rawEmail}).`,
              category: "duplicate_csv",
              first_name: rowFirstName,
              last_name: rowLastName,
              company_name: rowCompanyName,
              company_country: rowCountry,
            });
            return;
          }

          const roleCheck = checkEmailSyntaxAndRole(rawEmail);
          if (roleCheck.blocked) {
            blockedRoleCount++;
            const isIncompleteFormat =
              roleCheck.reason === "Formato de email incompleto";
            errors.push({
              row: rowNumber,
              email: rawEmail,
              field: "email",
              message: `Descartado por higiene: ${roleCheck.reason}`,
              category: isIncompleteFormat ? "invalid_syntax" : "blocked_role",
              first_name: rowFirstName,
              last_name: rowLastName,
              company_name: rowCompanyName,
              company_country: rowCountry,
            });
            return;
          }

          const instagramHandle = row.instagram_handle
            ? String(row.instagram_handle).trim().replace(/^@+/, "")
            : "";
          const biography = row.biography ? String(row.biography).trim() : "";
          const phone = row.phone ? String(row.phone).trim() : "";
          const phoneExt = row.phone_extension ? String(row.phone_extension).trim() : "";
          const followersNum = row.followers ? Number(String(row.followers).replace(/[^\d]/g, "")) : undefined;

          const inferredGeo = inferGeoFromSignals(phoneExt, rawEmail);
          const explicitCountry = row.company_country ? String(row.company_country).trim() : "";
          const explicitLang = parseLanguage(row.preferred_language);

          const rawCompanyName = row.company_name
            ? String(row.company_name).trim()
            : deriveCompanyName(instagramHandle, rawEmail);

          const rawWebsite = row.company_website
            ? String(row.company_website).trim()
            : (() => {
                const dom = rawEmail.split("@")[1]?.toLowerCase();
                return dom && !FREE_EMAIL_DOMAINS.has(dom) ? `https://${dom}` : "";
              })();

          const baseInterests = parseInterests(row.interests);
          const relevance = scoreLeadRelevance(biography, rawCompanyName, baseInterests);

          const metadata: LeadMetadata = { csv_row: rowNumber };
          if (biography) metadata.biography = biography;
          if (followersNum && !Number.isNaN(followersNum)) metadata.followers = followersNum;
          if (phoneExt) metadata.phone_extension = phoneExt;

          const rawFirstName = row.first_name
            ? String(row.first_name).trim()
            : row.name
              ? String(row.name).trim().split(" ")[0]
              : "";
          const rawLastName = row.last_name
            ? String(row.last_name).trim()
            : row.name
              ? String(row.name).trim().split(" ").slice(1).join(" ")
              : "";

          const rawLead = {
            first_name: rawFirstName,
            last_name: rawLastName,
            email: rawEmail,
            phone,
            instagram_handle: instagramHandle,
            company_name: rawCompanyName,
            company_website: rawWebsite,
            company_country: explicitCountry || inferredGeo.country || "",
            linkedin_url: row.linkedin_url ? String(row.linkedin_url).trim() : undefined,
            preferred_language: explicitLang || inferredGeo.language || "en",
            interests: relevance.extractedInterests,
            notes: row.notes ? String(row.notes).trim() : biography ? biography.slice(0, 280) : undefined,
            status: "new" as const,
            validation_status: "pending" as EmailValidationStatus,
            relevance_tier: relevance.tier,
            relevance_reason: relevance.reason,
            metadata,
          };

          const parseResult = LeadImportSchema.safeParse(rawLead);
          if (!parseResult.success) {
            parseResult.error.issues.forEach((issue) => {
              errors.push({
                row: rowNumber,
                email: rawEmail,
                field: issue.path.join("."),
                message: issue.message,
                category: "invalid_syntax",
                first_name: rawFirstName,
                last_name: rawLastName,
                company_name: rawCompanyName,
                company_country: rawLead.company_country,
              });
            });
            return;
          }

          seenEmails.add(rawEmail);
          validLeads.push(parseResult.data);

          if (relevance.tier === "high") highRelevanceCount++;
          else if (relevance.tier === "medium") mediumRelevanceCount++;
          else if (relevance.tier === "low") lowRelevanceCount++;
          else if (relevance.tier === "competitor") competitorCount++;
        });

        resolve({
          validLeads,
          errors,
          detectedFormat,
          summary: {
            totalRows: rows.length,
            validCount: validLeads.length,
            errorCount: errors.length,
            duplicateCount,
            blockedRoleCount,
            highRelevanceCount,
            mediumRelevanceCount,
            lowRelevanceCount,
            competitorCount,
          },
        });
      },
      error: (error: Error) => {
        resolve({
          validLeads: [],
          errors: [
            {
              row: 0,
              message: `Error al parsear el archivo CSV: ${error.message}`,
            },
          ],
          detectedFormat: "generic",
          summary: {
            totalRows: 0,
            validCount: 0,
            errorCount: 1,
            duplicateCount: 0,
            blockedRoleCount: 0,
            highRelevanceCount: 0,
            mediumRelevanceCount: 0,
            lowRelevanceCount: 0,
            competitorCount: 0,
          },
        });
      },
    });
  });
}
