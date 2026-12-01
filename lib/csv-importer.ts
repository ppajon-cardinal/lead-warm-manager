import Papa from "papaparse";
import { z } from "zod";

// Esquema de validación para cada registro de Lead transformado
export const LeadImportSchema = z.object({
  first_name: z.string().min(1, "El nombre es obligatorio").trim(),
  last_name: z.string().optional().default(""),
  email: z
    .string()
    .email("Email con formato inválido")
    .transform((val) => val.toLowerCase().trim()),
  company_name: z.string().optional().default(""),
  company_website: z.string().optional().default(""),
  company_country: z.string().optional().default(""),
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
    .enum(["new", "contacted", "in_cadence", "qualified", "won", "lost", "bounced"])
    .catch("new")
    .default("new"),
  notes: z.string().optional(),
});

export type ValidatedLead = z.infer<typeof LeadImportSchema>;

export interface ImportError {
  row: number;
  email?: string;
  field?: string;
  message: string;
}

export interface CSVImportResult {
  validLeads: ValidatedLead[];
  errors: ImportError[];
  summary: {
    totalRows: number;
    validCount: number;
    errorCount: number;
    duplicateCount: number;
  };
}

/**
 * Normaliza nombres de columnas en inglés y español
 */
function normalizeHeader(header: string): string {
  const h = header.toLowerCase().trim().replace(/[\s_-]+/g, "");
  if (["firstname", "nombre", "fname", "nombredelcontacto"].includes(h)) return "first_name";
  if (["lastname", "apellido", "apellidos", "lname"].includes(h)) return "last_name";
  if (["email", "correo", "correoelectronico", "mail"].includes(h)) return "email";
  if (["company", "companyname", "empresa", "agencia", "touroperator", "agency"].includes(h)) return "company_name";
  if (["website", "web", "sitioweb", "url", "dominio"].includes(h)) return "company_website";
  if (["country", "pais", "nacion", "mercado"].includes(h)) return "company_country";
  if (["linkedin", "linkedinurl", "perfillinkedin"].includes(h)) return "linkedin_url";
  if (["interests", "intereses", "tags", "etiquetas", "temas", "categoria"].includes(h)) return "interests";
  if (["language", "idioma", "lenguaje", "preferredlanguage"].includes(h)) return "preferred_language";
  if (["notes", "notas", "comentarios"].includes(h)) return "notes";
  return header.trim();
}

/**
 * Normaliza una cadena de intereses separados por comas, barras o punto y coma
 */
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

/**
 * Normaliza el código de idioma
 */
function parseLanguage(raw: unknown): "en" | "es" | "pt" | "de" | "fr" {
  if (!raw || typeof raw !== "string") return "en";
  const lang = raw.trim().toLowerCase();
  if (["es", "spa", "spanish", "español"].includes(lang)) return "es";
  if (["pt", "por", "portuguese", "portugués", "portugues"].includes(lang)) return "pt";
  if (["de", "ger", "german", "alemán", "aleman"].includes(lang)) return "de";
  if (["fr", "fre", "french", "francés", "frances"].includes(lang)) return "fr";
  return "en";
}

/**
 * Parsea y valida el contenido de texto de un CSV
 */
export function parseAndValidateLeadCSV(csvContent: string): Promise<CSVImportResult> {
  return new Promise((resolve) => {
    Papa.parse<Record<string, unknown>>(csvContent, {
      header: true,
      skipEmptyLines: "greedy",
      transformHeader: normalizeHeader,
      complete: (results) => {
        const rows = results.data;
        const validLeads: ValidatedLead[] = [];
        const errors: ImportError[] = [];
        const seenEmails = new Set<string>();
        let duplicateCount = 0;

        rows.forEach((row, index) => {
          const rowNumber = index + 2; // +1 por 1-indexado, +1 por cabecera
          const rawEmail = String(row.email || "").trim().toLowerCase();

          if (!rawEmail) {
            errors.push({
              row: rowNumber,
              field: "email",
              message: "Fila omitida: el campo de correo electrónico está vacío.",
            });
            return;
          }

          if (seenEmails.has(rawEmail)) {
            duplicateCount++;
            errors.push({
              row: rowNumber,
              email: rawEmail,
              field: "email",
              message: `Fila omitida: correo duplicado dentro del mismo archivo (${rawEmail}).`,
            });
            return;
          }

          const rawLead = {
            first_name: row.first_name || (row.name ? String(row.name).split(" ")[0] : ""),
            last_name: row.last_name || (row.name ? String(row.name).split(" ").slice(1).join(" ") : ""),
            email: rawEmail,
            company_name: row.company_name ? String(row.company_name).trim() : "",
            company_website: row.company_website ? String(row.company_website).trim() : "",
            company_country: row.company_country ? String(row.company_country).trim() : "",
            linkedin_url: row.linkedin_url ? String(row.linkedin_url).trim() : undefined,
            preferred_language: parseLanguage(row.preferred_language),
            interests: parseInterests(row.interests),
            notes: row.notes ? String(row.notes).trim() : undefined,
            status: "new",
          };

          const parseResult = LeadImportSchema.safeParse(rawLead);

          if (!parseResult.success) {
            parseResult.error.issues.forEach((issue) => {
              errors.push({
                row: rowNumber,
                email: rawEmail,
                field: issue.path.join("."),
                message: issue.message,
              });
            });
            return;
          }

          seenEmails.add(rawEmail);
          validLeads.push(parseResult.data);
        });

        resolve({
          validLeads,
          errors,
          summary: {
            totalRows: rows.length,
            validCount: validLeads.length,
            errorCount: errors.length,
            duplicateCount,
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
          summary: {
            totalRows: 0,
            validCount: 0,
            errorCount: 1,
            duplicateCount: 0,
          },
        });
      },
    });
  });
}
