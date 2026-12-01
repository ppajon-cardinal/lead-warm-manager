"use client";

import React, { useState } from "react";
import { parseAndValidateLeadCSV, type CSVImportResult } from "@/lib/csv-importer";
import { importLeadsBatch } from "@/app/actions/leads";
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Database,
  Loader2,
  Sparkles,
} from "lucide-react";

interface CsvUploaderProps {
  onImportComplete: () => void;
}

export function CsvUploader({ onImportComplete }: CsvUploaderProps) {
  const [csvResult, setCsvResult] = useState<CSVImportResult | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [dbSuccessMessage, setDbSuccessMessage] = useState<string | null>(null);
  const [dbErrorMessage, setDbErrorMessage] = useState<string | null>(null);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setIsParsing(true);
    setDbSuccessMessage(null);
    setDbErrorMessage(null);

    try {
      const text = await file.text();
      const result = await parseAndValidateLeadCSV(text);
      setCsvResult(result);
    } catch (err) {
      console.error("Error al procesar archivo CSV:", err);
      setDbErrorMessage("Error al leer el archivo CSV.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleSaveToDatabase = async () => {
    if (!csvResult || csvResult.validLeads.length === 0) return;

    setIsSubmitting(true);
    setDbSuccessMessage(null);
    setDbErrorMessage(null);

    try {
      const res = await importLeadsBatch(csvResult.validLeads);

      if (res.success) {
        setDbSuccessMessage(
          `¡Éxito! Se insertaron/actualizaron ${res.insertedCount} leads y se vincularon ${res.createdCompaniesCount} agencias en Supabase.`
        );
        onImportComplete();
      } else {
        setDbErrorMessage(res.error || "Ocurrió un error al guardar en Supabase.");
      }
    } catch (err: any) {
      setDbErrorMessage(err?.message || "Error al conectar con el servidor.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between pb-4 mb-6 border-b border-slate-100">
          <div>
            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-indigo-600" />
              Importación Masiva de Bases de Datos (CSV)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Carga tus listas de agencias y tour operators emisivos. El sistema valida los datos, detecta duplicados y normaliza los idiomas e intereses.
            </p>
          </div>
        </div>

        {/* Dropzone */}
        <div className="flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 p-8 text-center hover:border-indigo-500 transition-colors bg-slate-50/60">
          <div className="space-y-3">
            <UploadCloud className="mx-auto h-12 w-12 text-slate-400" />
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
                Columnas admitidas: Nombre, Email, Empresa, Web, País, Idioma, Intereses, Notas.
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
            <span>Validando sintaxis y analizando registros...</span>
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
          <div className="mt-6 space-y-6 border-t border-slate-100 pt-6">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500">Filas Totales</span>
                <p className="text-2xl font-bold text-slate-900 mt-1">
                  {csvResult.summary.totalRows}
                </p>
              </div>
              <div className="bg-emerald-50 p-4 rounded-xl border border-emerald-200">
                <span className="text-xs text-emerald-700 font-medium">Leads Válidos</span>
                <p className="text-2xl font-bold text-emerald-800 mt-1">
                  {csvResult.summary.validCount}
                </p>
              </div>
              <div className="bg-amber-50 p-4 rounded-xl border border-amber-200">
                <span className="text-xs text-amber-700 font-medium">Duplicados Omitidos</span>
                <p className="text-2xl font-bold text-amber-800 mt-1">
                  {csvResult.summary.duplicateCount}
                </p>
              </div>
              <div className="bg-rose-50 p-4 rounded-xl border border-rose-200">
                <span className="text-xs text-rose-700 font-medium">Errores de Formato</span>
                <p className="text-2xl font-bold text-rose-800 mt-1">
                  {csvResult.summary.errorCount}
                </p>
              </div>
            </div>

            {/* Action Button */}
            {csvResult.validLeads.length > 0 && (
              <div className="flex items-center justify-between bg-indigo-50 border border-indigo-200 p-4 rounded-xl">
                <div>
                  <h4 className="text-xs font-bold text-indigo-900">
                    ¿Listo para sincronizar con Supabase?
                  </h4>
                  <p className="text-xs text-indigo-700 mt-0.5">
                    Se insertarán {csvResult.validLeads.length} contactos vinculando sus empresas y preferencias de idioma.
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
                      <span>Sincronizando con Supabase...</span>
                    </>
                  ) : (
                    <>
                      <Database className="h-4 w-4" />
                      <span>Guardar en Supabase</span>
                      <ArrowRight className="h-3.5 w-3.5 ml-1" />
                    </>
                  )}
                </button>
              </div>
            )}

            {/* Preview Table */}
            {csvResult.validLeads.length > 0 && (
              <div className="space-y-3">
                <h4 className="text-xs font-semibold text-slate-800">
                  Vista previa de leads listos para ingresar ({csvResult.validLeads.length})
                </h4>
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-medium text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Nombre</th>
                        <th className="px-4 py-3">Email</th>
                        <th className="px-4 py-3">Empresa</th>
                        <th className="px-4 py-3">País</th>
                        <th className="px-4 py-3">Idioma</th>
                        <th className="px-4 py-3">Intereses</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white text-slate-700">
                      {csvResult.validLeads.slice(0, 8).map((lead, idx) => (
                        <tr key={idx} className="hover:bg-slate-50">
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {lead.first_name} {lead.last_name}
                          </td>
                          <td className="px-4 py-2.5 font-mono text-slate-600">
                            {lead.email}
                          </td>
                          <td className="px-4 py-2.5">{lead.company_name || "—"}</td>
                          <td className="px-4 py-2.5">{lead.company_country || "—"}</td>
                          <td className="px-4 py-2.5 font-semibold text-indigo-600 uppercase">
                            {lead.preferred_language}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex flex-wrap gap-1">
                              {lead.interests.map((tag, tIdx) => (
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
                      ))}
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
