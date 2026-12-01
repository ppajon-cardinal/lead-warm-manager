"use client";

import React, { useState, useMemo } from "react";
import { parseAndValidateLeadCSV, type CSVImportResult } from "@/lib/csv-importer";
import { importLeadsBatch } from "@/app/actions/leads";
import { type LeadSource, type RelevanceTier } from "@/types/database";
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Database,
  Loader2,
  ShieldCheck,
  Sparkles,
  Filter,
} from "lucide-react";

interface CsvUploaderProps {
  sources: LeadSource[];
  onImportComplete: () => void;
}

const RELEVANCE_BADGE: Record<RelevanceTier, { label: string; className: string }> = {
  high: {
    label: "Alta (Latam)",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  medium: {
    label: "Media",
    className: "bg-blue-50 text-blue-700 border-blue-200",
  },
  low: {
    label: "Baja (Otra región)",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
  competitor: {
    label: "Posible DMC",
    className: "bg-rose-50 text-rose-700 border-rose-200",
  },
  unscored: {
    label: "Sin evaluar",
    className: "bg-slate-50 text-slate-500 border-slate-200",
  },
};

export function CsvUploader({ sources, onImportComplete }: CsvUploaderProps) {
  const [csvResult, setCsvResult] = useState<CSVImportResult | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);

  // Trazabilidad multi-origen
  const [selectedSourceId, setSelectedSourceId] = useState<string>("");
  const [batchName, setBatchName] = useState<string>("");

  // Opciones de depuración
  const [verifyMx, setVerifyMx] = useState(true);
  const [skipInvalidMx, setSkipInvalidMx] = useState(true);
  const [skipCompetitors, setSkipCompetitors] = useState(true);
  const [onlyHighAndMedium, setOnlyHighAndMedium] = useState(false);

  const [dbSuccessMessage, setDbSuccessMessage] = useState<string | null>(null);
  const [dbErrorMessage, setDbErrorMessage] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setBatchName(file.name.replace(/\.csv$/i, ""));
    setIsParsing(true);
    setDbSuccessMessage(null);
    setDbErrorMessage(null);

    try {
      const text = await file.text();
      const result = await parseAndValidateLeadCSV(text);
      setCsvResult(result);

      // Auto-seleccionar fuente si detecta Mailerfind
      if (result.detectedFormat === "mailerfind" && sources.length > 0) {
        const mf = sources.find((s) => s.slug === "mailerfind");
        if (mf) setSelectedSourceId(mf.id);
      } else if (!selectedSourceId && sources.length > 0) {
        setSelectedSourceId(sources[0].id);
      }
    } catch (err) {
      console.error("Error al procesar archivo CSV:", err);
      setDbErrorMessage("Error al leer el archivo CSV.");
    } finally {
      setIsParsing(false);
    }
  };

  // Leads filtrados según preferencias del usuario antes de enviar al servidor
  const leadsToImport = useMemo(() => {
    if (!csvResult) return [];
    return csvResult.validLeads.filter((l) => {
      if (skipCompetitors && l.relevance_tier === "competitor") return false;
      if (onlyHighAndMedium && l.relevance_tier !== "high" && l.relevance_tier !== "medium") {
        return false;
      }
      return true;
    });
  }, [csvResult, skipCompetitors, onlyHighAndMedium]);

  const handleSaveToDatabase = async () => {
    if (!csvResult || leadsToImport.length === 0) return;

    setIsSubmitting(true);
    setDbSuccessMessage(null);
    setDbErrorMessage(null);

    try {
      const res = await importLeadsBatch(leadsToImport, {
        sourceId: selectedSourceId || undefined,
        batchName: batchName.trim() || fileName || undefined,
        filename: fileName || undefined,
        totalRawRows: csvResult.summary.totalRows,
        duplicateRows: csvResult.summary.duplicateCount,
        verifyMx,
        skipInvalidMx,
        skipCompetitors,
      });

      if (res.success) {
        setDbSuccessMessage(
          `Importación completada: ${res.insertedCount} leads guardados (${res.mxValidCount} MX válidos, ${res.mxInvalidCount} MX inválidos descartados, ${res.suppressedCount} bloqueados por blacklist) y ${res.createdCompaniesCount} nuevas empresas creadas.`
        );
        onImportComplete();
      } else {
        setDbErrorMessage(res.error || "Ocurrió un error al guardar en la base de datos.");
      }
    } catch (err: any) {
      setDbErrorMessage(err?.message || "Error al conectar con el servidor.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto space-y-4 pb-6 pr-1">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-indigo-600" />
              Importación Masiva y Depuración Multi-Origen (CSV)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Compatible con exportaciones de <strong>Mailerfind (Instagram)</strong> y cualquier CSV de ferias, CRM o LinkedIn. Valida formato, infiere país/idioma, puntúa afinidad por biografía y verifica registros DNS/MX antes de guardar.
            </p>
          </div>
          {csvResult && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
              <Sparkles className="h-3.5 w-3.5" />
              Formato detectado:{" "}
              {csvResult.detectedFormat === "mailerfind" ? "Mailerfind (Instagram)" : "CSV Genérico"}
            </span>
          )}
        </div>

        {/* Selector de Fuente y Nombre de Lote */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Origen / Fuente de los contactos (Trazabilidad ROI)
            </label>
            <select
              value={selectedSourceId}
              onChange={(e) => setSelectedSourceId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 cursor-pointer"
            >
              <option value="">Sin especificar</option>
              {sources.map((src) => (
                <option key={src.id} value={src.id}>
                  {src.name}
                  {src.annual_cost_usd > 0 ? ` (USD ${src.annual_cost_usd}/año)` : ""}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nombre del Lote / Campaña (ej. &quot;LATA - Test 1&quot;)
            </label>
            <input
              type="text"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="Se completa automáticamente con el nombre del archivo..."
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        {/* Dropzone */}
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 p-7 text-center hover:border-indigo-500 transition-colors bg-slate-50/60">
          <div className="space-y-2.5">
            <UploadCloud className="mx-auto h-10 w-10 text-slate-400" />
            <div>
              <label
                htmlFor="csv-uploader-input"
                className="cursor-pointer font-semibold text-sm text-indigo-600 hover:text-indigo-500"
              >
                <span>Seleccionar archivo CSV desde tu equipo</span>
                <input
                  id="csv-uploader-input"
                  name="csv-uploader-input"
                  type="file"
                  accept=".csv"
                  className="sr-only"
                  onChange={handleFileUpload}
                />
              </label>
              <p className="text-xs text-slate-500 mt-1">
                Soporta Mailerfind (<code>username, email, biography, phone_number, phone_extension, followers</code>) y CSV estándar.
              </p>
            </div>
            {fileName && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-medium border border-indigo-200">
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {fileName}
              </span>
            )}
          </div>
        </div>

        {isParsing && (
          <div className="flex items-center justify-center gap-2 py-6 text-indigo-600 text-sm font-medium">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Analizando registros, infiriendo países y puntuando afinidad...</span>
          </div>
        )}

        {/* Feedback Messages */}
        {dbSuccessMessage && (
          <div className="mt-4 rounded-lg bg-emerald-50 border border-emerald-200 p-4 flex items-center gap-3 text-emerald-800 text-xs font-medium">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{dbSuccessMessage}</span>
          </div>
        )}

        {dbErrorMessage && (
          <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 p-4 flex items-center gap-3 text-rose-800 text-xs font-medium">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0" />
            <span>{dbErrorMessage}</span>
          </div>
        )}

        {/* Parsed Results Overview */}
        {csvResult && (
          <div className="mt-6 space-y-5 border-t border-slate-100 pt-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <span className="text-[11px] text-slate-500">Filas Totales</span>
                <p className="text-xl font-bold text-slate-900 mt-0.5">
                  {csvResult.summary.totalRows}
                </p>
              </div>
              <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                <span className="text-[11px] text-emerald-700 font-medium">Leads Válidos</span>
                <p className="text-xl font-bold text-emerald-800 mt-0.5">
                  {csvResult.summary.validCount}
                </p>
              </div>
              <div className="bg-teal-50 p-3 rounded-xl border border-teal-200">
                <span className="text-[11px] text-teal-700 font-medium">Afinidad Alta (Latam)</span>
                <p className="text-xl font-bold text-teal-900 mt-0.5">
                  {csvResult.summary.highRelevanceCount}
                </p>
              </div>
              <div className="bg-blue-50 p-3 rounded-xl border border-blue-200">
                <span className="text-[11px] text-blue-700 font-medium">Afinidad Media</span>
                <p className="text-xl font-bold text-blue-900 mt-0.5">
                  {csvResult.summary.mediumRelevanceCount}
                </p>
              </div>
              <div className="bg-rose-50 p-3 rounded-xl border border-rose-200">
                <span className="text-[11px] text-rose-700 font-medium">Posibles DMC</span>
                <p className="text-xl font-bold text-rose-800 mt-0.5">
                  {csvResult.summary.competitorCount}
                </p>
              </div>
              <div className="bg-amber-50 p-3 rounded-xl border border-amber-200">
                <span className="text-[11px] text-amber-700 font-medium">Duplicados / Inválidos</span>
                <p className="text-xl font-bold text-amber-800 mt-0.5">
                  {csvResult.summary.errorCount}
                </p>
              </div>
            </div>

            {/* Opciones de Depuración Pre-Guardado */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                <span>Filtros de Depuración y Protección de Dominio</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-slate-700">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifyMx}
                    onChange={(e) => setVerifyMx(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Verificar registros DNS/MX en servidor (recomendado)</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipInvalidMx}
                    disabled={!verifyMx}
                    onChange={(e) => setSkipInvalidMx(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 disabled:opacity-40"
                  />
                  <span>Descartar automáticamente dominios sin MX válido</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={skipCompetitors}
                    onChange={(e) => setSkipCompetitors(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Omitir posibles DMC / competidores ({csvResult.summary.competitorCount})
                  </span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyHighAndMedium}
                    onChange={(e) => setOnlyHighAndMedium(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Importar solo Afinidad Alta y Media (omitir {csvResult.summary.lowRelevanceCount} de otras regiones)
                  </span>
                </label>
              </div>
            </div>

            {/* Action Button */}
            {leadsToImport.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-indigo-50 border border-indigo-200 p-4 rounded-xl">
                <div>
                  <h4 className="text-xs font-bold text-indigo-900">
                    Listos para depurar y guardar: {leadsToImport.length} contactos
                  </h4>
                  <p className="text-xs text-indigo-700 mt-0.5">
                    {verifyMx
                      ? "Se validarán registros MX por dominio único, se cruzará contra la blacklist y se guardará por lotes."
                      : "Se cruzará contra la blacklist y se guardará por lotes en PostgreSQL."}
                  </p>
                </div>
                <button
                  onClick={handleSaveToDatabase}
                  disabled={isSubmitting}
                  className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs px-5 py-2.5 rounded-lg transition-all shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>Verificando MX y guardando...</span>
                    </>
                  ) : (
                    <>
                      <Database className="h-4 w-4" />
                      <span>Depurar y Guardar en Base de Datos</span>
                      <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Preview Table */}
            {leadsToImport.length > 0 && (
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <Filter className="h-3.5 w-3.5 text-slate-500" />
                  Vista previa (primeros 12 de {leadsToImport.length} contactos seleccionados)
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-medium text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5">Agencia / IG</th>
                        <th className="px-3 py-2.5">Email</th>
                        <th className="px-3 py-2.5">País / Idioma</th>
                        <th className="px-3 py-2.5">Afinidad</th>
                        <th className="px-3 py-2.5">Intereses detectados</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white text-slate-700">
                      {leadsToImport.slice(0, 12).map((lead, idx) => {
                        const badge = RELEVANCE_BADGE[lead.relevance_tier || "unscored"];
                        return (
                          <tr key={idx} className="hover:bg-slate-50">
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900">
                                {lead.company_name || lead.first_name || "—"}
                              </div>
                              {lead.instagram_handle && (
                                <div className="text-[10px] text-slate-500">
                                  @{lead.instagram_handle}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                              {lead.email}
                            </td>
                            <td className="px-3 py-2">
                              <span>{lead.company_country || "—"}</span>
                              <span className="ml-1.5 font-bold text-[10px] text-indigo-600 uppercase bg-indigo-50 px-1 py-0.5 rounded">
                                {lead.preferred_language}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-semibold ${badge.className}`}
                                title={lead.relevance_reason || ""}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-3 py-2">
                              <div className="flex flex-wrap gap-1">
                                {lead.interests.slice(0, 3).map((tag, tIdx) => (
                                  <span
                                    key={tIdx}
                                    className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600"
                                  >
                                    {tag}
                                  </span>
                                ))}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
