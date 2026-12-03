"use client";

import React, { useState } from "react";
import {
  createMarketingInvestment,
  deleteMarketingInvestment,
} from "@/app/actions/marketing-roi";
import {
  type InvestmentCategory,
  type LeadSource,
  type MarketingInvestment,
} from "@/types/database";
import { DollarSign, Plus, Trash2, Loader2, Wallet } from "lucide-react";

interface MarketingInvestmentsPanelProps {
  investments: MarketingInvestment[];
  sources: LeadSource[];
  onRefresh: () => Promise<void> | void;
}

const CATEGORY_LABELS: Record<InvestmentCategory, string> = {
  herramienta: "Herramienta / Software",
  pauta_ads: "Pauta / Ads",
  feria_evento: "Feria / Evento",
  contenido_agencia: "Contenido / Agencia",
  infraestructura: "Infraestructura / Dominio",
  otro: "Otro gasto",
};

export function MarketingInvestmentsPanel({
  investments,
  sources,
  onRefresh,
}: MarketingInvestmentsPanelProps) {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [sourceId, setSourceId] = useState("");
  const [category, setCategory] = useState<InvestmentCategory>("herramienta");
  const [concept, setConcept] = useState("");
  const [amountUsd, setAmountUsd] = useState("");
  const [notes, setNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalUsd = investments.reduce((sum, i) => sum + (Number(i.amount_usd) || 0), 0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSaving(true);

    const res = await createMarketingInvestment({
      incurred_date: date,
      source_id: sourceId || null,
      category,
      concept,
      amount_usd: Number(amountUsd),
      notes,
    });

    setIsSaving(false);
    if (!res.success) {
      setError(res.error || "No se pudo guardar la inversión.");
      return;
    }

    setConcept("");
    setAmountUsd("");
    setNotes("");
    await onRefresh();
  };

  const handleDelete = async (inv: MarketingInvestment) => {
    if (!confirm(`¿Eliminar la inversión "${inv.concept}" (USD ${inv.amount_usd})?`)) {
      return;
    }
    await deleteMarketingInvestment(inv.id);
    await onRefresh();
  };

  return (
    <div className="space-y-4">
      {/* Formulario de alta de inversión */}
      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Wallet className="h-4 w-4 text-emerald-600" />
              Registrar Inversión de Marketing (USD)
            </h3>
            <p className="text-[11px] text-slate-500">
              Cargá herramientas (Mailerfind, Resend, Brevo), pauta o ferias para contrastar contra Leads y Ventas Cerradas.
            </p>
          </div>
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs">
            <span className="text-emerald-700 font-medium">Total en período: </span>
            <strong className="font-mono text-emerald-900">
              USD {totalUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-600 mb-1">Fecha</label>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-600 mb-1">Categoría</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as InvestmentCategory)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 bg-white"
            >
              {(Object.keys(CATEGORY_LABELS) as InvestmentCategory[]).map((cat) => (
                <option key={cat} value={cat}>
                  {CATEGORY_LABELS[cat]}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-600 mb-1">Fuente vinculada</label>
            <select
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-2 bg-white"
            >
              <option value="">General / Todas</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3">
            <label className="block font-semibold text-slate-600 mb-1">Concepto *</label>
            <input
              required
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Ej. Mailerfind Pro / Stand FITUR"
              className="w-full rounded-lg border border-slate-200 px-3 py-2"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-semibold text-slate-600 mb-1">Monto (USD) *</label>
            <div className="relative">
              <DollarSign className="h-3.5 w-3.5 text-slate-400 absolute left-2 top-2.5" />
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={amountUsd}
                onChange={(e) => setAmountUsd(e.target.value)}
                placeholder="140.00"
                className="w-full pl-6 pr-2.5 py-2 rounded-lg border border-slate-200 font-mono"
              />
            </div>
          </div>

          <div className="sm:col-span-1 flex items-end">
            <button
              type="submit"
              disabled={isSaving}
              className="w-full flex items-center justify-center gap-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 py-2 px-3 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              {isSaving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Agregar</span>
            </button>
          </div>
        </div>
      </form>

      {/* Lista de inversiones */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
            <thead className="bg-slate-50 font-semibold text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Fecha</th>
                <th className="px-4 py-2.5">Concepto</th>
                <th className="px-4 py-2.5">Categoría</th>
                <th className="px-4 py-2.5">Fuente asociada</th>
                <th className="px-4 py-2.5 text-right">Monto USD</th>
                <th className="px-4 py-2.5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {investments.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    No hay inversiones registradas en este período.
                  </td>
                </tr>
              ) : (
                investments.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-mono text-slate-600">
                      {String(inv.incurred_date).slice(0, 10)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900">{inv.concept}</div>
                      {inv.notes && (
                        <div className="text-[11px] text-slate-400">{inv.notes}</div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="rounded-full bg-slate-100 border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {CATEGORY_LABELS[inv.category] || inv.category}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">
                      {inv.source_name || "General Marketing"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900">
                      USD {Number(inv.amount_usd).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => handleDelete(inv)}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                        title="Eliminar gasto"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
