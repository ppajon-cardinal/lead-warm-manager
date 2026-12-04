"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Check,
  Download,
  FileText,
  Loader2,
  Search,
  Upload,
  X,
  AlertTriangle,
} from "lucide-react";
import {
  parseAndValidateLeadCSV,
  LeadImportSchema,
  type CSVImportResult,
  type ValidatedLead,
} from "@/lib/csv-importer";
import {
  importLeadsBatch,
  previewImportEmailsValidation,
  bulkEnrollLeadsInSequence,
  type PreImportValidationSummary,
} from "@/app/actions/leads";
import { ARGENTINA_TIMEZONE } from "@/lib/schedule";
import {
  type Cadence,
  type ImportBatchResult,
  type LeadSource,
} from "@/types/database";
import { type NavTab } from "@/app/components/Navbar";
import {
  Badge,
  Button,
  Card,
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow,
  Field,
  GlassPanel,
  SegmentedControl,
  Select,
} from "@/app/components/ui";

type RowBucket =
  | "ready"
  | "invalid_email"
  | "existing_db"
  | "duplicate_csv"
  | "generic_role"
  | "competitor"
  | "manual_excluded"
  | "suppressed";

type FilterTab = "all" | "ready" | "excluded";

interface UnifiedImportRow {
  id: string;
  rowNumber: number;
  firstName: string;
  lastName: string;
  email: string;
  companyName: string;
  country: string;
  origin: "valid" | "error";
  errorCategory?: "empty_email" | "duplicate_csv" | "blocked_role" | "invalid_syntax";
  errorMessage?: string;
  lead?: ValidatedLead;
}

export interface CsvUploaderInitialReview {
  fileName: string;
  uploadedTimeLabel?: string;
  csvResult: CSVImportResult;
  preValidation?: PreImportValidationSummary;
  selectedSourceId?: string;
  selectedCadenceId?: string;
}

export interface CsvUploaderProps {
  sources: LeadSource[];
  cadences?: Cadence[];
  onImportComplete: () => void;
  onNavigate?: (tab: NavTab) => void;
  initialReview?: CsvUploaderInitialReview;
}

const INITIAL_PREVIEW_LIMIT = 6;

function formatInt(value: number): string {
  return Math.round(value).toLocaleString("es-AR");
}

function formatPct(value: number): string {
  return value.toLocaleString("es-AR", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

function formatCurrentHHMM(): string {
  return new Intl.DateTimeFormat("es-AR", {
    timeZone: ARGENTINA_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

function escapeCsvCell(value: string): string {
  const safe = value ?? "";
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function buildUnifiedRows(csvResult: CSVImportResult | null): UnifiedImportRow[] {
  if (!csvResult) return [];

  const validItems: UnifiedImportRow[] = csvResult.validLeads.map((lead, idx) => ({
    id: `v-${idx}-${lead.email}`,
    rowNumber:
      typeof lead.metadata?.csv_row === "number" ? lead.metadata.csv_row : idx + 2,
    firstName: lead.first_name || "",
    lastName: lead.last_name || "",
    email: lead.email,
    companyName: lead.company_name || "",
    country: lead.company_country || "",
    origin: "valid",
    lead,
  }));

  const errorItems: UnifiedImportRow[] = csvResult.errors.map((err, idx) => ({
    id: `e-${err.row}-${idx}`,
    rowNumber: err.row || idx + 2,
    firstName: err.first_name || "",
    lastName: err.last_name || "",
    email: err.email || "",
    companyName: err.company_name || "",
    country: err.company_country || "",
    origin: "error",
    errorCategory: err.category || "invalid_syntax",
    errorMessage: err.message,
  }));

  return [...validItems, ...errorItems].sort((a, b) => a.rowNumber - b.rowNumber);
}

export function CsvUploader({
  sources,
  cadences = [],
  onImportComplete,
  onNavigate,
  initialReview,
}: CsvUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [csvResult, setCsvResult] = useState<CSVImportResult | null>(
    initialReview?.csvResult ?? null
  );
  const [rows, setRows] = useState<UnifiedImportRow[]>(() =>
    buildUnifiedRows(initialReview?.csvResult ?? null)
  );
  const [preValidation, setPreValidation] = useState<PreImportValidationSummary>(
    initialReview?.preValidation ?? {
      suppressedEmails: [],
      existingEmails: {},
      invalidMxEmails: [],
    }
  );

  const [fileName, setFileName] = useState<string | null>(
    initialReview?.fileName ?? null
  );
  const [uploadedTimeLabel, setUploadedTimeLabel] = useState<string>(
    initialReview?.uploadedTimeLabel ?? ""
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Controles de «Qué va a pasar»
  const [selectedSourceId, setSelectedSourceId] = useState<string>(
    initialReview?.selectedSourceId ?? (sources[0]?.id || "")
  );
  const [selectedCadenceId, setSelectedCadenceId] = useState<string>(
    initialReview?.selectedCadenceId ?? ""
  );
  const [autoScoreRelevance, setAutoScoreRelevance] = useState(true);

  // Overrides del usuario sobre filas individuales en la revisión
  const [forcedIncludeIds, setForcedIncludeIds] = useState<Set<string>>(new Set());
  const [manualExcludedIds, setManualExcludedIds] = useState<Set<string>>(new Set());

  // Edición inline de correos con error («Corregir correo»)
  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editingEmailValue, setEditingEmailValue] = useState("");
  const [editingEmailError, setEditingEmailError] = useState<string | null>(null);
  const [isCheckingEditedEmail, setIsCheckingEditedEmail] = useState(false);

  // Tabla: filtro segmentado, búsqueda y límite de vista previa
  const [filterTab, setFilterTab] = useState<FilterTab>("excluded");
  const [searchQuery, setSearchQuery] = useState("");
  const [showAllRows, setShowAllRows] = useState(false);

  // Paso 3: resultado confirmado
  const [completedImport, setCompletedImport] = useState<{
    result: ImportBatchResult;
    enrolledCount: number;
    cadenceName: string | null;
  } | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const activeCadences = useMemo(
    () => cadences.filter((c) => c.is_active),
    [cadences]
  );

  const suppressedSet = useMemo(
    () => new Set(preValidation.suppressedEmails.map((e) => e.toLowerCase())),
    [preValidation.suppressedEmails]
  );

  const invalidMxSet = useMemo(
    () => new Set(preValidation.invalidMxEmails.map((e) => e.toLowerCase())),
    [preValidation.invalidMxEmails]
  );

  // Clasifica cada fila en su categoría exacta
  const classifiedRows = useMemo(() => {
    return rows.map((row) => {
      const emailLower = (row.email || "").toLowerCase().trim();
      let bucket: RowBucket = "ready";

      if (emailLower && suppressedSet.has(emailLower)) {
        bucket = "suppressed";
      } else if (row.origin === "error") {
        if (row.errorCategory === "duplicate_csv") {
          bucket = "duplicate_csv";
        } else if (row.errorCategory === "blocked_role") {
          bucket = forcedIncludeIds.has(row.id) ? "ready" : "generic_role";
        } else {
          bucket = "invalid_email";
        }
      } else if (emailLower && preValidation.existingEmails[emailLower]) {
        bucket = "existing_db";
      } else if (emailLower && invalidMxSet.has(emailLower)) {
        bucket = "invalid_email";
      } else if (manualExcludedIds.has(row.id)) {
        bucket = "manual_excluded";
      } else if (
        autoScoreRelevance &&
        row.lead?.relevance_tier === "competitor" &&
        !forcedIncludeIds.has(row.id)
      ) {
        bucket = "competitor";
      } else {
        bucket = "ready";
      }

      return { ...row, bucket };
    });
  }, [
    rows,
    suppressedSet,
    invalidMxSet,
    preValidation.existingEmails,
    forcedIncludeIds,
    manualExcludedIds,
    autoScoreRelevance,
  ]);

  // Conteos para la barra segmentada, leyenda y filtros
  const counts = useMemo(() => {
    let ready = 0;
    let invalidEmail = 0;
    let existing = 0;
    let genericOrExcluded = 0;
    let suppressed = 0;

    for (const r of classifiedRows) {
      if (r.bucket === "ready") ready++;
      else if (r.bucket === "invalid_email") invalidEmail++;
      else if (r.bucket === "existing_db" || r.bucket === "duplicate_csv") existing++;
      else if (r.bucket === "suppressed") suppressed++;
      else genericOrExcluded++;
    }

    const total = classifiedRows.length;
    const excluded = total - ready;
    const readyPct = total > 0 ? (ready / total) * 100 : 0;

    return {
      total,
      ready,
      excluded,
      readyPct,
      invalidEmail,
      existing,
      genericOrExcluded,
      suppressed,
    };
  }, [classifiedRows]);

  const filteredTableRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return classifiedRows.filter((row) => {
      if (filterTab === "ready" && row.bucket !== "ready") return false;
      if (filterTab === "excluded" && row.bucket === "ready") return false;

      if (q) {
        const fullName = `${row.firstName} ${row.lastName}`.toLowerCase();
        const match =
          fullName.includes(q) ||
          row.email.toLowerCase().includes(q) ||
          row.companyName.toLowerCase().includes(q) ||
          row.country.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [classifiedRows, filterTab, searchQuery]);

  const visibleTableRows = useMemo(() => {
    if (showAllRows) return filteredTableRows.slice(0, 200);
    return filteredTableRows.slice(0, INITIAL_PREVIEW_LIMIT);
  }, [filteredTableRows, showAllRows]);

  const selectedSource = useMemo(
    () => sources.find((s) => s.id === selectedSourceId) || null,
    [sources, selectedSourceId]
  );

  const selectedCadence = useMemo(
    () => activeCadences.find((c) => c.id === selectedCadenceId) || null,
    [activeCadences, selectedCadenceId]
  );

  const processCsvFile = async (file: File) => {
    setFileName(file.name);
    setUploadedTimeLabel(formatCurrentHHMM());
    setIsParsing(true);
    setErrorBanner(null);
    setCompletedImport(null);
    setForcedIncludeIds(new Set());
    setManualExcludedIds(new Set());
    setEditingRowId(null);
    setSearchQuery("");
    setShowAllRows(false);

    try {
      const text = await file.text();
      const parsed = await parseAndValidateLeadCSV(text);
      const unified = buildUnifiedRows(parsed);

      const candidateEmails = unified
        .map((r) => r.email)
        .filter((e) => Boolean(e && e.includes("@")));

      const preCheck = await previewImportEmailsValidation(candidateEmails, {
        verifyMx: true,
      });

      setCsvResult(parsed);
      setRows(unified);
      setPreValidation(preCheck);

      if (parsed.detectedFormat === "mailerfind" && sources.length > 0) {
        const mf = sources.find((s) => s.slug === "mailerfind");
        if (mf) setSelectedSourceId(mf.id);
      } else if (!selectedSourceId && sources.length > 0) {
        setSelectedSourceId(sources[0].id);
      }

      const hasAnyExcluded =
        parsed.errors.length > 0 ||
        preCheck.suppressedEmails.length > 0 ||
        Object.keys(preCheck.existingEmails).length > 0 ||
        preCheck.invalidMxEmails.length > 0;

      setFilterTab(hasAnyExcluded ? "excluded" : "ready");
    } catch (err) {
      console.error("Error al procesar archivo CSV:", err);
      setErrorBanner("No pudimos leer ese archivo CSV. Revisá que esté en UTF-8.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await processCsvFile(file);
    e.target.value = "";
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    await processCsvFile(file);
  };

  const handleResetToUpload = () => {
    setCsvResult(null);
    setRows([]);
    setFileName(null);
    setCompletedImport(null);
    setErrorBanner(null);
    setEditingRowId(null);
  };

  const handleForceInclude = (row: UnifiedImportRow) => {
    // Si venía de blocked_role (sin lead construido), construimos el ValidatedLead si el email es sintácticamente válido
    if (!row.lead && row.email) {
      const parsed = LeadImportSchema.safeParse({
        first_name: row.firstName,
        last_name: row.lastName,
        email: row.email,
        company_name: row.companyName,
        company_country: row.country,
        status: "new",
        validation_status: "pending",
        relevance_tier: "unscored",
      });
      if (!parsed.success) {
        setErrorBanner("Ese correo no tiene un formato válido para importar.");
        return;
      }
      setRows((prev) =>
        prev.map((item) =>
          item.id === row.id
            ? { ...item, origin: "valid", lead: parsed.data, errorCategory: undefined }
            : item
        )
      );
    }

    setManualExcludedIds((prev) => {
      const next = new Set(prev);
      next.delete(row.id);
      return next;
    });
    setForcedIncludeIds((prev) => new Set(prev).add(row.id));
  };

  const handleManualExclude = (rowId: string) => {
    setManualExcludedIds((prev) => new Set(prev).add(rowId));
  };

  const handleStartEditEmail = (row: UnifiedImportRow) => {
    setEditingRowId(row.id);
    setEditingEmailValue(row.email || "");
    setEditingEmailError(null);
  };

  const handleSaveEditedEmail = async (row: UnifiedImportRow) => {
    const clean = editingEmailValue.trim().toLowerCase();
    const parsedLead = LeadImportSchema.safeParse({
      ...(row.lead || {}),
      first_name: row.firstName,
      last_name: row.lastName,
      email: clean,
      company_name: row.companyName,
      company_country: row.country,
    });

    if (!parsedLead.success) {
      setEditingEmailError("Ingresá un correo con formato válido.");
      return;
    }

    setIsCheckingEditedEmail(true);
    setEditingEmailError(null);
    const check = await previewImportEmailsValidation([clean], { verifyMx: true });
    setIsCheckingEditedEmail(false);

    if (check.suppressedEmails.includes(clean)) {
      setEditingEmailError("Ese correo está en la lista de bajas.");
      return;
    }
    if (check.invalidMxEmails.includes(clean)) {
      setEditingEmailError("El dominio sigue sin registros MX válidos.");
      return;
    }

    setPreValidation((prev) => ({
      suppressedEmails: prev.suppressedEmails,
      existingEmails: { ...prev.existingEmails, ...check.existingEmails },
      invalidMxEmails: prev.invalidMxEmails.filter(
        (e) => e !== row.email.toLowerCase() && e !== clean
      ),
    }));

    setRows((prev) =>
      prev.map((item) =>
        item.id === row.id
          ? {
              ...item,
              email: clean,
              origin: "valid",
              errorCategory: undefined,
              lead: parsedLead.data,
            }
          : item
      )
    );
    setEditingRowId(null);
  };

  const handleDownloadExcludedCsv = () => {
    const excludedRows = classifiedRows.filter((r) => r.bucket !== "ready");
    if (excludedRows.length === 0) return;

    const reasonLabel: Record<Exclude<RowBucket, "ready">, string> = {
      invalid_email: "Correo inexistente",
      existing_db: "Ya existe en Pipeline",
      duplicate_csv: "Duplicado en archivo",
      generic_role: "Correo genérico",
      competitor: "Posible competidor",
      manual_excluded: "Excluida manualmente",
      suppressed: "Se dio de baja",
    };

    const header = ["fila", "nombre", "apellido", "correo", "agencia", "pais", "resultado"];
    const csvLines = [
      header.join(","),
      ...excludedRows.map((r) =>
        [
          String(r.rowNumber),
          escapeCsvCell(r.firstName),
          escapeCsvCell(r.lastName),
          escapeCsvCell(r.email),
          escapeCsvCell(r.companyName),
          escapeCsvCell(r.country),
          escapeCsvCell(reasonLabel[r.bucket as Exclude<RowBucket, "ready">]),
        ].join(",")
      ),
    ];

    const blob = new Blob([`\uFEFF${csvLines.join("\r\n")}`], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const base = (fileName || "contactos").replace(/\.csv$/i, "");
    link.href = url;
    link.download = `${base}-excluidas.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleConfirmImport = async () => {
    const readyRows = classifiedRows.filter(
      (r): r is typeof r & { lead: ValidatedLead } =>
        r.bucket === "ready" && Boolean(r.lead)
    );
    if (readyRows.length === 0) return;

    setIsSubmitting(true);
    setErrorBanner(null);

    try {
      const leadsPayload: ValidatedLead[] = readyRows.map((r) =>
        autoScoreRelevance
          ? r.lead
          : { ...r.lead, relevance_tier: "unscored", relevance_reason: undefined }
      );

      const batchTitle = fileName ? fileName.replace(/\.csv$/i, "") : undefined;
      const res = await importLeadsBatch(leadsPayload, {
        sourceId: selectedSourceId || undefined,
        batchName: batchTitle,
        filename: fileName || undefined,
        totalRawRows: counts.total,
        duplicateRows: counts.existing,
        verifyMx: true,
        skipInvalidMx: true,
        skipCompetitors: false,
      });

      if (!res.success) {
        setErrorBanner(res.error || "No se pudo completar la importación.");
        return;
      }

      let enrolledCount = 0;
      if (selectedCadenceId && res.leadIds && res.leadIds.length > 0) {
        const enrollRes = await bulkEnrollLeadsInSequence(
          res.leadIds,
          selectedCadenceId
        );
        if (enrollRes.success) {
          enrolledCount = enrollRes.enrolledCount;
        }
      }

      setCompletedImport({
        result: res,
        enrolledCount,
        cadenceName: selectedCadence?.name ?? null,
      });
      onImportComplete();
    } catch (err: any) {
      setErrorBanner(err?.message || "Error al conectar con el servidor.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const currentStep: 1 | 2 | 3 = completedImport ? 3 : csvResult ? 2 : 1;

  const renderStepper = () => (
    <ol
      aria-label="Pasos de la importación"
      className="flex flex-wrap items-center gap-3 list-none m-0 py-2 pr-4 pl-2 text-[13px] leading-[18px] rounded-full bg-surface border border-border shadow-sm"
    >
      {/* Paso 1 */}
      <li
        aria-current={currentStep === 1 ? "step" : undefined}
        className={`flex items-center gap-2 font-semibold ${
          currentStep > 1 ? "text-success-fg" : "text-ink"
        }`}
      >
        {currentStep > 1 ? (
          <span className="w-7 h-7 rounded-full bg-success-bg text-success-fg flex items-center justify-center shrink-0">
            <Check className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          </span>
        ) : (
          <span className="w-7 h-7 rounded-full bg-brand text-on-brand text-[13px] font-bold flex items-center justify-center shrink-0">
            1
          </span>
        )}
        <span>Subir archivo</span>
      </li>

      <li aria-hidden="true" className="w-6 h-px bg-border-strong" />

      {/* Paso 2 */}
      <li
        aria-current={currentStep === 2 ? "step" : undefined}
        className={`flex items-center gap-2 ${
          currentStep > 2
            ? "font-semibold text-success-fg"
            : currentStep === 2
              ? "font-semibold text-ink"
              : "font-medium text-ink-muted"
        }`}
      >
        {currentStep > 2 ? (
          <span className="w-7 h-7 rounded-full bg-success-bg text-success-fg flex items-center justify-center shrink-0">
            <Check className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
          </span>
        ) : currentStep === 2 ? (
          <span className="w-7 h-7 rounded-full bg-brand text-on-brand text-[13px] font-bold flex items-center justify-center shrink-0">
            2
          </span>
        ) : (
          <span className="w-7 h-7 rounded-full bg-neutral-bg text-neutral-fg text-[13px] font-bold flex items-center justify-center shrink-0">
            2
          </span>
        )}
        <span>Revisar</span>
      </li>

      <li aria-hidden="true" className="w-6 h-px bg-border-strong" />

      {/* Paso 3 */}
      <li
        aria-current={currentStep === 3 ? "step" : undefined}
        className={`flex items-center gap-2 ${
          currentStep === 3
            ? "font-semibold text-ink"
            : "font-medium text-ink-muted"
        }`}
      >
        <span
          className={`w-7 h-7 rounded-full text-[13px] font-bold flex items-center justify-center shrink-0 ${
            currentStep === 3
              ? "bg-brand text-on-brand"
              : "bg-neutral-bg text-neutral-fg"
          }`}
        >
          3
        </span>
        <span>Confirmar</span>
      </li>
    </ol>
  );

  // =========================================================================
  // PASO 1: SUBIR ARCHIVO
  // =========================================================================
  if (currentStep === 1) {
    return (
      <div className="max-w-[var(--content-max)] mx-auto flex flex-col gap-6">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv"
          className="sr-only"
          onChange={handleFileInputChange}
        />

        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="type-overline text-ink-subtle">Importar leads</div>
            <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
              Subí tu archivo de contactos
            </h1>
            <p className="text-[14px] leading-[20px] text-ink-muted">
              Acepta exportaciones CSV de ferias, directorios, LinkedIn o Mailerfind.
              Revisamos cada fila antes de guardar nada.
            </p>
          </div>
          {renderStepper()}
        </header>

        {errorBanner && (
          <div className="px-4 py-3 rounded-md bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
        )}

        <Card
          as="section"
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`p-8 sm:p-12 flex flex-col items-center text-center gap-5 transition-colors duration-150 ${
            isDragging ? "bg-brand-soft border-olive" : ""
          }`}
        >
          <div className="w-12 h-12 rounded-md bg-brand text-on-brand flex items-center justify-center">
            {isParsing ? (
              <Loader2 className="w-5 h-5 animate-spin" strokeWidth={1.9} aria-hidden="true" />
            ) : (
              <Upload className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
            )}
          </div>

          <div className="flex flex-col gap-1.5 max-w-lg">
            <h2 className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-ink">
              {isParsing
                ? "Validando correos, dominios MX y lista de bajas…"
                : "Arrastrá tu archivo CSV acá o elegilo desde tu equipo"}
            </h2>
            <p className="text-[13px] leading-[18px] text-ink-muted">
              Detectamos automáticamente columnas como correo, nombre, agencia, país,
              sitio web, teléfono y biografía.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button
              variant="primary"
              size="lg"
              disabled={isParsing}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="w-4 h-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
              {isParsing ? "Analizando archivo…" : "Seleccionar archivo CSV"}
            </Button>
          </div>

          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Badge tone="neutral">Correo obligatorio</Badge>
            <Badge tone="neutral">Detección de duplicados</Badge>
            <Badge tone="neutral">Verificación DNS/MX</Badge>
            <Badge tone="neutral">Cruce con lista de bajas</Badge>
          </div>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // PASO 3: CONFIRMACIÓN POST-IMPORTACIÓN
  // =========================================================================
  if (currentStep === 3 && completedImport) {
    const { result, enrolledCount, cadenceName } = completedImport;
    return (
      <div className="max-w-[var(--content-max)] mx-auto flex flex-col gap-6">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="type-overline text-ink-subtle">Importar leads</div>
            <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
              Importación completada
            </h1>
            <p className="text-[14px] leading-[20px] text-ink-muted">
              Los contactos válidos ya están guardados en el Pipeline y el lote quedó
              registrado.
            </p>
          </div>
          {renderStepper()}
        </header>

        <Card className="p-6 sm:p-8 flex flex-col gap-5">
          <div className="flex items-start gap-4">
            <span className="w-10 h-10 rounded-full bg-success-bg text-success-fg flex items-center justify-center shrink-0">
              <Check className="w-5 h-5" strokeWidth={2} aria-hidden="true" />
            </span>
            <div className="flex flex-col gap-1">
              <h2 className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-ink">
                Se importaron{" "}
                <span className="tabular-nums">
                  {formatInt(result.insertedCount)}
                </span>{" "}
                {result.insertedCount === 1 ? "lead" : "leads"}
              </h2>
              <p className="text-[14px] leading-[20px] text-ink-muted">
                {cadenceName && enrolledCount > 0
                  ? `${formatInt(enrolledCount)} quedaron inscriptos en «${cadenceName}» respetando tu ventana horaria y cupo diario.`
                  : "Ingresaron al Pipeline con estado «Sin iniciar»."}
                {result.createdCompaniesCount > 0
                  ? ` También se crearon ${formatInt(result.createdCompaniesCount)} agencias nuevas.`
                  : ""}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            {onNavigate && (
              <Button
                variant="primary"
                size="lg"
                onClick={() => onNavigate("kanban")}
              >
                Abrir pipeline
              </Button>
            )}
            <Button
              variant="secondary"
              size="lg"
              onClick={handleResetToUpload}
            >
              Importar otro archivo
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // =========================================================================
  // PASO 2: REVISIÓN PREVIA (replica exacta de screens/importar.html)
  // =========================================================================
  const segmentedLegend = [
    {
      label: "Listas",
      count: counts.ready,
      dotClass: "bg-olive",
      barClass: "bg-olive",
    },
    {
      label: "Correo inexistente",
      count: counts.invalidEmail,
      dotClass: "bg-danger-fg",
      barClass: "bg-danger-fg",
    },
    {
      label: "Ya existen",
      count: counts.existing,
      dotClass: "bg-chart-2",
      barClass: "bg-chart-2",
    },
    {
      label: "Correo genérico",
      count: counts.genericOrExcluded,
      dotClass: "bg-ink",
      barClass: "bg-ink",
    },
    {
      label: "Dadas de baja",
      count: counts.suppressed,
      dotClass: "bg-ink-subtle",
      barClass: "bg-ink-subtle",
    },
  ];

  const segmentedAriaLabel = `${formatInt(counts.ready)} listas, ${formatInt(
    counts.invalidEmail
  )} con correo inexistente, ${formatInt(counts.existing)} que ya existen, ${formatInt(
    counts.genericOrExcluded
  )} con correo genérico, ${formatInt(counts.suppressed)} dadas de baja`;

  const footerScopeWord =
    filterTab === "excluded"
      ? "filas excluidas"
      : filterTab === "ready"
        ? "filas listas"
        : "filas";

  return (
    <div className="max-w-[var(--content-max)] mx-auto flex flex-col gap-6">
      <input
        ref={fileInputRef}
        type="file"
        accept=".csv"
        className="sr-only"
        onChange={handleFileInputChange}
      />

      {/* Encabezado + Stepper + Barra de archivo */}
      <header className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <div className="type-overline text-ink-subtle">Importar leads</div>
            <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
              Revisá antes de importar
            </h1>
            <p className="text-[14px] leading-[20px] text-ink-muted">
              Validamos el correo, buscamos duplicados y cruzamos con la lista de bajas.
              Todavía no se guardó nada.
            </p>
          </div>
          {renderStepper()}
        </div>

        <Card
          as="div"
          className="flex flex-wrap items-center gap-4 px-4 py-3"
        >
          <span className="w-10 h-10 rounded-md bg-brand text-on-brand flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
          </span>
          <div className="flex-[1_1_240px] min-w-0">
            <div className="font-semibold text-ink truncate">
              {fileName || "archivo.csv"}
            </div>
            <div className="text-[12px] leading-[16px] text-ink-subtle tabular-nums truncate">
              {formatInt(counts.total)} filas
              {uploadedTimeLabel ? ` · subido hoy a las ${uploadedTimeLabel}` : ""}
              {selectedSource ? ` · fuente ${selectedSource.name}` : ""}
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
          >
            Cambiar archivo
          </Button>
        </Card>
      </header>

      {errorBanner && (
        <div className="px-4 py-3 rounded-md bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={1.9} aria-hidden="true" />
            <span>{errorBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Cerrar aviso"
            className="w-7 h-7 rounded-sm flex items-center justify-center cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Resumen segmentado */}
      <Card aria-labelledby="t-res" className="p-6 flex flex-col gap-5">
        <div className="flex flex-wrap justify-between items-baseline gap-2">
          <h2
            id="t-res"
            className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-ink"
          >
            <span className="tabular-nums">{formatInt(counts.ready)}</span> de{" "}
            <span className="tabular-nums">{formatInt(counts.total)}</span> filas
            están listas para importar
          </h2>
          <span className="text-[13px] leading-[18px] text-ink-muted tabular-nums">
            {formatPct(counts.readyPct)} % del archivo
          </span>
        </div>

        <div
          role="img"
          aria-label={segmentedAriaLabel}
          className="flex h-[14px] rounded-full overflow-hidden gap-[2px] progress-track"
        >
          {segmentedLegend
            .filter((seg) => seg.count > 0)
            .map((seg) => (
              <div
                key={seg.label}
                className={seg.barClass}
                style={{ flex: seg.count }}
              />
            ))}
        </div>

        <div className="flex flex-wrap gap-y-3 gap-x-8 text-[13px] leading-[18px]">
          {segmentedLegend.map((seg) => (
            <div
              key={seg.label}
              className="flex flex-col gap-0.5 min-w-[140px]"
            >
              <span className="flex items-center gap-2 text-ink-muted">
                <span
                  className={`w-[10px] h-[10px] rounded-full shrink-0 ${seg.dotClass}`}
                />
                {seg.label}
              </span>
              <span className="font-display tabular-nums text-[18px] leading-[26px] font-semibold text-ink">
                {formatInt(seg.count)}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {/* Grilla inferior: Tabla de vista previa + Panel lateral de vidrio */}
      <div className="flex flex-wrap gap-6 items-start">
        {/* Vista previa de filas (superficie sólida) */}
        <Card
          aria-labelledby="t-tab"
          className="flex-[2_1_560px] min-w-0 overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 p-5">
            <h2
              id="t-tab"
              className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-ink"
            >
              Vista previa de filas
            </h2>

            <div className="flex flex-wrap items-center gap-3">
              <SegmentedControl<FilterTab>
                ariaLabel="Filtrar filas"
                value={filterTab}
                onChange={(next) => {
                  setFilterTab(next);
                  setShowAllRows(false);
                }}
                options={[
                  { value: "all", label: "Todas", count: counts.total },
                  { value: "ready", label: "Listas", count: counts.ready },
                  { value: "excluded", label: "Excluidas", count: counts.excluded },
                ]}
              />

              <label className="relative block">
                <span className="sr-only">Buscar en el archivo</span>
                <Search
                  className="w-4 h-4 text-ink-subtle absolute left-[10px] top-2 pointer-events-none"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <Field
                  type="search"
                  controlSize="sm"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar agencia o correo"
                  className="pl-8 w-[220px]"
                />
              </label>
            </div>
          </div>

          <DataTable>
            <DataTableHead>
              <tr>
                <DataTableHeaderCell>Contacto</DataTableHeaderCell>
                <DataTableHeaderCell>Agencia</DataTableHeaderCell>
                <DataTableHeaderCell>País</DataTableHeaderCell>
                <DataTableHeaderCell>Resultado</DataTableHeaderCell>
                <DataTableHeaderCell className="text-right">
                  Acción
                </DataTableHeaderCell>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {visibleTableRows.length === 0 ? (
                <DataTableRow>
                  <DataTableCell
                    colSpan={5}
                    className="py-10 text-center text-[13px] leading-[18px] text-ink-muted"
                  >
                    {searchQuery.trim()
                      ? "Ninguna fila coincide con tu búsqueda."
                      : filterTab === "excluded"
                        ? "No hay filas excluidas en este archivo."
                        : "No hay filas para mostrar en esta vista."}
                  </DataTableCell>
                </DataTableRow>
              ) : (
                visibleTableRows.map((row) => {
                  const fullName =
                    [row.firstName, row.lastName].filter(Boolean).join(" ").trim() ||
                    "—";
                  const isEditingThis = editingRowId === row.id;

                  return (
                    <DataTableRow key={row.id}>
                      {/* Contacto */}
                      <DataTableCell>
                        <div className="font-semibold text-ink">{fullName}</div>
                        {isEditingThis ? (
                          <div className="mt-1.5 flex flex-col gap-1 max-w-[260px]">
                            <Field
                              type="email"
                              controlSize="sm"
                              value={editingEmailValue}
                              onChange={(e) => setEditingEmailValue(e.target.value)}
                              placeholder="correo@agencia.com"
                              autoFocus
                            />
                            {editingEmailError && (
                              <span className="text-[12px] leading-[16px] text-danger-fg">
                                {editingEmailError}
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="text-[12px] leading-[16px] text-ink-subtle">
                            {row.email || "Sin correo"}
                          </div>
                        )}
                      </DataTableCell>

                      {/* Agencia */}
                      <DataTableCell>{row.companyName || "—"}</DataTableCell>

                      {/* País */}
                      <DataTableCell>{row.country || "—"}</DataTableCell>

                      {/* Resultado */}
                      <DataTableCell>
                        {row.bucket === "ready" && (
                          <Badge tone="success">
                            <Check
                              className="w-3 h-3 shrink-0"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                            Lista
                          </Badge>
                        )}
                        {row.bucket === "invalid_email" && (
                          <Badge tone="danger">Correo inexistente</Badge>
                        )}
                        {row.bucket === "existing_db" && (
                          <Badge tone="warning">Ya existe en Pipeline</Badge>
                        )}
                        {row.bucket === "duplicate_csv" && (
                          <Badge tone="warning">Duplicado en archivo</Badge>
                        )}
                        {row.bucket === "generic_role" && (
                          <Badge tone="neutral">Correo genérico</Badge>
                        )}
                        {row.bucket === "competitor" && (
                          <Badge tone="neutral">Posible competidor</Badge>
                        )}
                        {row.bucket === "manual_excluded" && (
                          <Badge tone="neutral">Excluida</Badge>
                        )}
                        {row.bucket === "suppressed" && (
                          <Badge tone="info">Se dio de baja</Badge>
                        )}
                      </DataTableCell>

                      {/* Acción */}
                      <DataTableCell className="text-right">
                        {isEditingThis ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              variant="secondary"
                              size="sm"
                              disabled={isCheckingEditedEmail}
                              onClick={() => setEditingRowId(null)}
                            >
                              Cancelar
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              disabled={isCheckingEditedEmail}
                              onClick={() => handleSaveEditedEmail(row)}
                            >
                              {isCheckingEditedEmail ? "Validando…" : "Guardar"}
                            </Button>
                          </div>
                        ) : row.bucket === "invalid_email" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleStartEditEmail(row)}
                          >
                            Corregir correo
                          </Button>
                        ) : row.bucket === "existing_db" ? (
                          onNavigate ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onNavigate("kanban")}
                            >
                              Ver lead
                            </Button>
                          ) : (
                            <span className="text-[12px] leading-[16px] text-ink-subtle">
                              Ya registrado
                            </span>
                          )
                        ) : row.bucket === "duplicate_csv" ? (
                          <span className="text-[12px] leading-[16px] text-ink-subtle">
                            Duplicado en archivo
                          </span>
                        ) : row.bucket === "generic_role" ||
                          row.bucket === "competitor" ||
                          row.bucket === "manual_excluded" ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleForceInclude(row)}
                          >
                            Importar igual
                          </Button>
                        ) : row.bucket === "suppressed" ? (
                          <span className="text-[12px] leading-[16px] text-ink-subtle">
                            No se puede importar
                          </span>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleManualExclude(row.id)}
                          >
                            Excluir fila
                          </Button>
                        )}
                      </DataTableCell>
                    </DataTableRow>
                  );
                })
              )}
            </DataTableBody>
          </DataTable>

          {/* Pie de tabla */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-t border-border bg-surface-muted text-[13px] leading-[18px] text-ink-muted">
            <div className="flex flex-wrap items-center gap-3 tabular-nums">
              <span>
                Mostrando {formatInt(visibleTableRows.length)} de{" "}
                {formatInt(filteredTableRows.length)} {footerScopeWord}
              </span>
              {!showAllRows && filteredTableRows.length > INITIAL_PREVIEW_LIMIT && (
                <button
                  type="button"
                  onClick={() => setShowAllRows(true)}
                  className="font-semibold text-brand-ink hover:underline cursor-pointer rounded-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                  Ver más filas
                </button>
              )}
            </div>

            {counts.excluded > 0 && (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDownloadExcludedCsv}
              >
                <Download
                  className="w-4 h-4 shrink-0"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                Descargar excluidas (CSV)
              </Button>
            )}
          </div>
        </Card>

        {/* Panel lateral sticky de vidrio: «Qué va a pasar» */}
        <aside className="flex-[1_1_340px] min-w-0 flex flex-col gap-4 lg:sticky lg:top-4">
          <GlassPanel
            as="section"
            variant="light"
            radius="xl"
            aria-labelledby="t-conf"
            className="p-6 flex flex-col gap-5"
          >
            <h2
              id="t-conf"
              className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-ink"
            >
              Qué va a pasar
            </h2>

            <div className="flex flex-col gap-3">
              <div className="flex gap-3 items-start">
                <span className="w-7 h-7 rounded-full bg-success-bg text-success-fg flex items-center justify-center shrink-0">
                  <Check className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                </span>
                <p className="text-[13px] leading-[18px] text-ink pt-[5px]">
                  <strong className="tabular-nums font-bold">
                    {formatInt(counts.ready)}{" "}
                    {counts.ready === 1 ? "lead" : "leads"}
                  </strong>{" "}
                  {selectedCadence
                    ? `se importan e inician “${selectedCadence.name}”.`
                    : "se importan al Pipeline como “Sin iniciar”."}
                </p>
              </div>

              <div className="flex gap-3 items-start">
                <span className="w-7 h-7 rounded-full bg-neutral-bg text-neutral-fg flex items-center justify-center shrink-0">
                  <X className="w-4 h-4" strokeWidth={2} aria-hidden="true" />
                </span>
                <p className="text-[13px] leading-[18px] text-ink pt-[5px]">
                  <strong className="tabular-nums font-bold">
                    {formatInt(counts.excluded)}{" "}
                    {counts.excluded === 1 ? "fila" : "filas"}
                  </strong>{" "}
                  {counts.excluded === 1 ? "queda afuera." : "quedan afuera."} Podés
                  corregir las que tengan arreglo.
                </p>
              </div>
            </div>

            <div className="glass-divider" />

            <div className="flex flex-col gap-1.5">
              <label htmlFor="cad" className="font-semibold text-ink">
                Secuencia de calentamiento
              </label>
              <Select
                id="cad"
                value={selectedCadenceId}
                onChange={(e) => setSelectedCadenceId(e.target.value)}
              >
                <option value="">No iniciar todavía</option>
                {activeCadences.map((cad) => (
                  <option key={cad.id} value={cad.id}>
                    {cad.name}
                  </option>
                ))}
              </Select>
              <span className="text-[12px] leading-[16px] text-ink-muted">
                El primer envío respeta tu ventana horaria y el cupo diario.
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="fte" className="font-semibold text-ink">
                Fuente
              </label>
              <Select
                id="fte"
                value={selectedSourceId}
                onChange={(e) => setSelectedSourceId(e.target.value)}
              >
                <option value="">Sin fuente asignada</option>
                {sources.map((src) => (
                  <option key={src.id} value={src.id}>
                    {src.name}
                  </option>
                ))}
              </Select>
            </div>

            <label className="flex gap-3 items-start cursor-pointer">
              <input
                type="checkbox"
                checked={autoScoreRelevance}
                onChange={(e) => setAutoScoreRelevance(e.target.checked)}
                className="manual-step-checkbox shrink-0 mt-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              />
              <span className="text-[13px] leading-[18px]">
                <strong className="font-semibold block text-ink">
                  Calificar relevancia automáticamente
                </strong>
                <span className="text-ink-muted">
                  Marca a los competidores y prioriza agencias emisivas.
                </span>
              </span>
            </label>

            <div className="flex flex-col gap-2 pt-1">
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                disabled={counts.ready === 0 || isSubmitting}
                onClick={handleConfirmImport}
              >
                {isSubmitting
                  ? "Importando leads…"
                  : `Importar ${formatInt(counts.ready)} ${
                      counts.ready === 1 ? "lead" : "leads"
                    }`}
              </Button>
              <Button
                variant="secondary"
                className="w-full"
                disabled={isSubmitting}
                onClick={() =>
                  onNavigate ? onNavigate("today") : handleResetToUpload()
                }
              >
                Cancelar
              </Button>
            </div>
          </GlassPanel>

          <p className="text-[12px] leading-[16px] text-ink-muted px-2">
            Cada importación se guarda identificada por lote para seguir su origen y
            filtrar contactos en el Pipeline.
          </p>
        </aside>
      </div>
    </div>
  );
}
