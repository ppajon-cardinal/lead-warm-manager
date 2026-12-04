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
import {
  Button,
  Card,
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableHead,
  DataTableHeaderCell,
  DataTableRow,
  Field,
  Select,
} from "@/app/components/ui";
import { AlertTriangle, Loader2, Plus, Trash2, X } from "lucide-react";

export interface MarketingInvestmentsPanelProps {
  investments: MarketingInvestment[];
  sources: LeadSource[];
  onRefresh: () => Promise<void> | void;
}

const CATEGORY_LABELS: Record<InvestmentCategory, string> = {
  herramienta: "Herramientas",
  feria_evento: "Eventos",
  pauta_ads: "Publicidad",
  contenido_agencia: "Contenido y agencia",
  infraestructura: "Infraestructura",
  otro: "Otro",
};

function fmtUsdAr(val: number): string {
  const num = Number(val) || 0;
  const formatted = Number.isInteger(num)
    ? num.toLocaleString("es-AR", { maximumFractionDigits: 0 })
    : num.toLocaleString("es-AR", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });
  return `USD ${formatted}`;
}

function formatShortDateAr(dateStr: string): string {
  const clean = String(dateStr || "").slice(0, 10);
  const parts = clean.split("-");
  if (parts.length !== 3) return clean;
  const dt = new Date(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2])
  );
  if (Number.isNaN(dt.getTime())) return clean;

  const currentYear = new Date().getFullYear();
  const day = dt.getDate().toString().padStart(2, "0");
  const month = dt
    .toLocaleDateString("es-AR", { month: "short" })
    .replace(".", "");

  return dt.getFullYear() === currentYear
    ? `${day} ${month}`
    : `${day} ${month} ${dt.getFullYear()}`;
}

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
  const [investmentToDelete, setInvestmentToDelete] =
    useState<MarketingInvestment | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const totalUsd = investments.reduce(
    (sum, i) => sum + (Number(i.amount_usd) || 0),
    0
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsedAmount = Number(String(amountUsd).replace(",", "."));
    if (!concept.trim()) {
      setError("Escribí el concepto del gasto.");
      return;
    }
    if (Number.isNaN(parsedAmount) || parsedAmount <= 0) {
      setError("Ingresá un monto en USD mayor a cero.");
      return;
    }

    setIsSaving(true);
    try {
      const res = await createMarketingInvestment({
        incurred_date: date,
        source_id: sourceId || null,
        category,
        concept: concept.trim(),
        amount_usd: parsedAmount,
        notes: notes.trim() || undefined,
      });

      if (!res.success) {
        setError(res.error || "No se pudo guardar la inversión.");
        return;
      }

      setConcept("");
      setAmountUsd("");
      setNotes("");
      await onRefresh();
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!investmentToDelete) return;
    setIsDeleting(true);
    setError(null);
    try {
      const res = await deleteMarketingInvestment(investmentToDelete.id);
      if (res && "success" in res && !res.success) {
        setError(res.error || "No se pudo eliminar la inversión.");
      } else {
        setInvestmentToDelete(null);
        await onRefresh();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="investments-grid">
      {/* Formulario fijo a la izquierda */}
      <Card
        as="aside"
        aria-label="Cargar inversión"
        className="p-6 flex flex-col gap-4 self-start"
      >
        <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
          Cargar inversión
        </h2>

        {error && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-start gap-2"
          >
            <AlertTriangle
              className="w-4 h-4 shrink-0 mt-0.5"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Concepto</span>
            <Field
              required
              value={concept}
              onChange={(e) => setConcept(e.target.value)}
              placeholder="Ej. Stand FITUR, Mailerfind Pro"
              className="font-normal"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Monto (USD)</span>
            <Field
              type="number"
              required
              min={0}
              step="0.01"
              value={amountUsd}
              onChange={(e) => setAmountUsd(e.target.value)}
              placeholder="140,00"
              className="font-normal tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Fecha</span>
            <Field
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="font-normal tabular-nums"
            />
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Categoría</span>
            <Select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as InvestmentCategory)
              }
              className="font-normal"
            >
              {(Object.keys(CATEGORY_LABELS) as InvestmentCategory[]).map(
                (cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                )
              )}
            </Select>
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Fuente vinculada</span>
            <Select
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
              className="font-normal"
            >
              <option value="">General (se reparte en todas)</option>
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
              Si el gasto es de una sola fuente, vinculalo para calcular bien su
              costo por lead.
            </span>
          </label>

          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>
              Notas{" "}
              <span className="font-normal text-ink-muted">(opcional)</span>
            </span>
            <Field
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Factura anual o detalle interno"
              className="font-normal"
            />
          </label>

          <Button
            variant="primary"
            size="lg"
            type="submit"
            disabled={isSaving}
            className="w-full"
          >
            {isSaving ? (
              <Loader2
                className="w-4 h-4 shrink-0 animate-spin"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            ) : (
              <Plus
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            )}
            {isSaving ? "Agregando…" : "Agregar inversión"}
          </Button>
        </form>
      </Card>

      {/* Lista de inversiones a la derecha */}
      <Card as="section" className="p-0 overflow-hidden">
        <header className="flex flex-wrap gap-3 justify-between items-center px-6 pt-5 pb-4">
          <div className="flex-1 min-w-[240px]">
            <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
              Inversiones del período
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted">
              Se cuentan para el costo por lead y el retorno de Resultados.
            </p>
          </div>
          <div className="whitespace-nowrap text-[13px] leading-[18px] text-ink-muted">
            Total:{" "}
            <strong className="tabular-nums text-ink text-[18px] leading-[24px] font-bold">
              {fmtUsdAr(totalUsd)}
            </strong>
          </div>
        </header>

        <DataTable className="min-w-[720px]">
          <DataTableHead>
            <tr>
              <DataTableHeaderCell className="px-3">Fecha</DataTableHeaderCell>
              <DataTableHeaderCell className="px-3">
                Categoría
              </DataTableHeaderCell>
              <DataTableHeaderCell className="px-3">
                Concepto
              </DataTableHeaderCell>
              <DataTableHeaderCell className="px-3">
                Fuente vinculada
              </DataTableHeaderCell>
              <DataTableHeaderCell align="right" className="px-3">
                Monto
              </DataTableHeaderCell>
              <DataTableHeaderCell className="px-3 w-[52px]">
                <span className="sr-only">Acciones</span>
              </DataTableHeaderCell>
            </tr>
          </DataTableHead>

          <DataTableBody>
            {investments.length === 0 ? (
              <DataTableRow>
                <DataTableCell
                  colSpan={6}
                  className="py-10 text-center text-[13px] leading-[18px] text-ink-muted"
                >
                  No hay inversiones registradas en este período.
                </DataTableCell>
              </DataTableRow>
            ) : (
              investments.map((inv) => (
                <DataTableRow key={inv.id} className="whitespace-nowrap">
                  <DataTableCell className="p-3 text-ink-muted tabular-nums">
                    {formatShortDateAr(inv.incurred_date)}
                  </DataTableCell>
                  <DataTableCell className="p-3">
                    {CATEGORY_LABELS[inv.category] || inv.category}
                  </DataTableCell>
                  <DataTableCell className="p-3 whitespace-normal">
                    <div className="font-bold text-ink">{inv.concept}</div>
                    {inv.notes && (
                      <div className="text-[12px] leading-[16px] text-ink-muted">
                        {inv.notes}
                      </div>
                    )}
                  </DataTableCell>
                  <DataTableCell className="p-3">
                    {inv.source_name || "General"}
                  </DataTableCell>
                  <DataTableCell align="right" numeric className="p-3">
                    {fmtUsdAr(Number(inv.amount_usd))}
                  </DataTableCell>
                  <DataTableCell className="p-3 text-right">
                    <button
                      type="button"
                      aria-label={`Eliminar ${inv.concept}`}
                      onClick={() => setInvestmentToDelete(inv)}
                      className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-danger-bg hover:text-danger-fg cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                      <Trash2
                        className="w-4 h-4"
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                    </button>
                  </DataTableCell>
                </DataTableRow>
              ))
            )}
          </DataTableBody>
        </DataTable>
      </Card>

      {/* Modal: Confirmar eliminación de inversión */}
      {investmentToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-investment-title"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-md rounded-xl shadow-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="delete-investment-title"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Eliminar inversión
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                disabled={isDeleting}
                onClick={() => setInvestmentToDelete(null)}
                className="w-8 h-8 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            <p className="text-[14px] leading-[20px] text-ink-muted">
              Vas a eliminar{" "}
              <strong className="font-semibold text-ink">
                {investmentToDelete.concept}
              </strong>{" "}
              ({fmtUsdAr(Number(investmentToDelete.amount_usd))}).
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                disabled={isDeleting}
                onClick={() => setInvestmentToDelete(null)}
              >
                Cancelar
              </Button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center justify-center gap-2 h-[var(--control-md)] px-[18px] rounded-md text-[14px] leading-[20px] font-semibold bg-danger-bg text-danger-fg border border-transparent hover:opacity-90 cursor-pointer disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                {isDeleting ? "Eliminando…" : "Eliminar inversión"}
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
