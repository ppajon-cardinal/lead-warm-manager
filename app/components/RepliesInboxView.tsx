"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  MessageSquare,
  Send,
  RefreshCw,
  Loader2,
  Building2,
  Mail,
  Globe,
  Phone,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  UserCheck,
  Search,
  Inbox,
  Clock,
} from "lucide-react";
import {
  getReplyInboxOverview,
  getLeadConversation,
  forwardLeadConversationToSales,
  type ReplyThreadSummary,
  type LeadConversationDetail,
} from "@/app/actions/replies";
import { syncImapNowAction } from "@/app/actions/analytics";

interface RepliesInboxViewProps {
  initialLeadId?: string | null;
  onDataChanged?: () => void;
}

export function RepliesInboxView({
  initialLeadId,
  onDataChanged,
}: RepliesInboxViewProps) {
  const [threads, setThreads] = useState<ReplyThreadSummary[]>([]);
  const [imapConfigured, setImapConfigured] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(true);

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(
    initialLeadId || null
  );
  const [detail, setDetail] = useState<LeadConversationDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const [filterMode, setFilterMode] = useState<"all" | "pending" | "forwarded">("all");
  const [search, setSearch] = useState("");

  // Formulario de reenvío a comercial
  const [toEmail, setToEmail] = useState("");
  const [handoffNote, setHandoffNote] = useState("");
  const [markAsAssigned, setMarkAsAssigned] = useState(true);
  const [includeSalesFeedbackLinks, setIncludeSalesFeedbackLinks] = useState(true);
  const [isForwarding, setIsForwarding] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );
  const [isSyncingImap, setIsSyncingImap] = useState(false);

  const loadInbox = useCallback(async (preserveSelection = true) => {
    setIsLoadingList(true);
    try {
      const res = await getReplyInboxOverview();
      setThreads(res.threads);
      setImapConfigured(res.imapConfigured);
      setToEmail((prev) => prev || res.defaultSalesEmail || "");

      setSelectedLeadId((current) => {
        if (initialLeadId && res.threads.some((t) => t.lead_id === initialLeadId)) {
          return initialLeadId;
        }
        if (preserveSelection && current && res.threads.some((t) => t.lead_id === current)) {
          return current;
        }
        return res.threads[0]?.lead_id || null;
      });
    } finally {
      setIsLoadingList(false);
    }
  }, [initialLeadId]);

  useEffect(() => {
    loadInbox(false);
  }, [loadInbox]);

  useEffect(() => {
    if (initialLeadId) {
      setSelectedLeadId(initialLeadId);
    }
  }, [initialLeadId]);

  const loadDetail = useCallback(async (leadId: string | null) => {
    if (!leadId) {
      setDetail(null);
      return;
    }
    setIsLoadingDetail(true);
    try {
      const res = await getLeadConversation(leadId);
      setDetail(res);
    } finally {
      setIsLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    loadDetail(selectedLeadId);
    setFeedback(null);
  }, [selectedLeadId, loadDetail]);

  const filteredThreads = useMemo(() => {
    return threads.filter((t) => {
      if (filterMode === "pending") {
        if (t.forwarded_at || t.status === "assigned_to_sales") return false;
      }
      if (filterMode === "forwarded") {
        if (!t.forwarded_at && t.status !== "assigned_to_sales") return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = [
          t.email,
          t.first_name,
          t.last_name,
          t.company_name,
          t.latest_subject,
          t.latest_body,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [threads, filterMode, search]);

  const handleSyncImap = async () => {
    setIsSyncingImap(true);
    setFeedback(null);
    try {
      const res = await syncImapNowAction();
      if (!res.ok) {
        setFeedback({ type: "err", text: res.error || "Error al revisar IMAP." });
      } else {
        setFeedback({
          type: "ok",
          text: `IMAP revisado: ${res.checkedCount} nuevos (${res.humanReplies} respuestas, ${res.oooReplies} OOO, ${res.bounces} rebotes).`,
        });
      }
      await loadInbox(true);
      if (selectedLeadId) await loadDetail(selectedLeadId);
      onDataChanged?.();
    } finally {
      setIsSyncingImap(false);
    }
  };

  const handleForwardToSales = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.lead) return;
    setIsForwarding(true);
    setFeedback(null);

    const res = await forwardLeadConversationToSales({
      leadId: detail.lead.id,
      toEmail,
      note: handoffNote,
      markAsAssigned,
      includeSalesFeedbackLinks,
    });

    setIsForwarding(false);
    if (res.success) {
      setFeedback({
        type: "ok",
        text: `Conversación completa reenviada a ${toEmail}${
          markAsAssigned ? " y contabilizado como Lead en Leads & ROI" : ""
        }.`,
      });
      setHandoffNote("");
      await loadInbox(true);
      await loadDetail(detail.lead.id);
      onDataChanged?.();
    } else {
      setFeedback({
        type: "err",
        text: res.error || "No se pudo reenviar la conversación.",
      });
    }
  };

  const pendingCount = threads.filter(
    (t) => !t.forwarded_at && t.status !== "assigned_to_sales" && t.latest_reply_type !== "bounce"
  ).length;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      {/* Barra superior de filtros */}
      <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-2xs flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg text-xs">
            <button
              onClick={() => setFilterMode("all")}
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                filterMode === "all"
                  ? "bg-white text-indigo-600 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Todas ({threads.length})
            </button>
            <button
              onClick={() => setFilterMode("pending")}
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                filterMode === "pending"
                  ? "bg-white text-indigo-600 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Por derivar ({pendingCount})
            </button>
            <button
              onClick={() => setFilterMode("forwarded")}
              className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                filterMode === "forwarded"
                  ? "bg-white text-indigo-600 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Derivadas a Comercial
            </button>
          </div>

          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar lead, empresa o asunto..."
              className="pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs w-60 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex items-center gap-2">
          {imapConfigured && (
            <button
              disabled={isSyncingImap}
              onClick={handleSyncImap}
              className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 text-xs font-semibold text-indigo-700 cursor-pointer disabled:opacity-50"
            >
              {isSyncingImap ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Inbox className="h-3.5 w-3.5" />
              )}
              <span>Revisar Casilla (IMAP)</span>
            </button>
          )}
          <button
            onClick={() => loadInbox(true)}
            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
            title="Refrescar bandeja"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Dos paneles: Lista de hilos + Conversación completa & Reenvío */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3">
        {/* Lista izquierda */}
        <div className="lg:col-span-4 rounded-xl border border-slate-200 bg-white shadow-2xs flex flex-col min-h-0 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-100 text-[11px] font-bold text-slate-500 uppercase tracking-wider shrink-0">
            Conversaciones ({filteredThreads.length})
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100">
            {isLoadingList ? (
              <div className="flex items-center justify-center gap-2 py-10 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                <span>Cargando respuestas...</span>
              </div>
            ) : filteredThreads.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">
                No hay respuestas en esta vista todavía.
              </div>
            ) : (
              filteredThreads.map((t) => {
                const isSelected = t.lead_id === selectedLeadId;
                const fullName =
                  [t.first_name, t.last_name].filter(Boolean).join(" ").trim() || t.email;
                const isForwarded = Boolean(t.forwarded_at) || t.status === "assigned_to_sales";

                return (
                  <button
                    key={t.lead_id}
                    onClick={() => setSelectedLeadId(t.lead_id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer space-y-1 ${
                      isSelected
                        ? "bg-indigo-50/80 border-l-4 border-indigo-600"
                        : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {t.company_name || fullName}
                      </span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {t.latest_received_at
                          ? new Date(t.latest_received_at).toLocaleDateString("es-AR", {
                              day: "2-digit",
                              month: "2-digit",
                            })
                          : ""}
                      </span>
                    </div>

                    <div className="text-[11px] text-slate-500 font-mono truncate">
                      {t.email}
                    </div>

                    {t.latest_subject && (
                      <p className="text-xs font-semibold text-indigo-700 truncate">
                        {t.latest_subject}
                      </p>
                    )}

                    {t.latest_body && (
                      <p className="text-[11px] text-slate-600 line-clamp-2">
                        {t.latest_body}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {t.latest_reply_type === "ooo" ? (
                        <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          Out of Office
                        </span>
                      ) : t.latest_reply_type === "bounce" ? (
                        <span className="rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          Rebote
                        </span>
                      ) : isForwarded ? (
                        <span className="rounded-full bg-purple-50 border border-purple-200 px-2 py-0.5 text-[10px] font-semibold text-purple-700 truncate max-w-[200px]">
                          Derivado{t.forwarded_to ? ` → ${t.forwarded_to}` : ""}
                        </span>
                      ) : (
                        <span className="rounded-full bg-blue-50 border border-blue-200 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                          Pendiente de derivar
                        </span>
                      )}

                      <span className="text-[10px] text-slate-400">
                        · {t.outbound_count} env / {t.reply_count} resp
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Detalle derecho: Conversación total + Reenvío a Comercial */}
        <div className="lg:col-span-8 rounded-xl border border-slate-200 bg-white shadow-2xs flex flex-col min-h-0 overflow-hidden">
          {!selectedLeadId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-xs text-slate-400 p-8">
              <MessageSquare className="h-8 w-8 text-slate-300 mb-2" />
              <span>Seleccioná una conversación de la izquierda para ver el hilo completo.</span>
            </div>
          ) : isLoadingDetail || !detail ? (
            <div className="flex-1 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
              <span>Cargando historial completo...</span>
            </div>
          ) : (
            <>
              {/* Cabecera con ficha del lead */}
              <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 shrink-0 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      {[detail.lead.first_name, detail.lead.last_name]
                        .filter(Boolean)
                        .join(" ") || detail.lead.email}
                      {detail.lead.company_name && (
                        <span className="text-indigo-600 font-semibold">
                          {" "}
                          · {detail.lead.company_name}
                        </span>
                      )}
                    </h3>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 mt-0.5">
                      <span className="flex items-center gap-1 font-mono text-slate-700">
                        <Mail className="h-3 w-3 text-slate-400" />
                        {detail.lead.email}
                      </span>
                      {detail.lead.company_country && (
                        <span className="flex items-center gap-1">
                          <Globe className="h-3 w-3 text-slate-400" />
                          {detail.lead.company_country}
                        </span>
                      )}
                      {detail.lead.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3 text-slate-400" />
                          {detail.lead.phone}
                        </span>
                      )}
                      {detail.lead.source_name && (
                        <span className="flex items-center gap-1">
                          <Building2 className="h-3 w-3 text-slate-400" />
                          Base: {detail.lead.source_name}
                        </span>
                      )}
                    </div>
                  </div>

                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      detail.lead.status === "assigned_to_sales"
                        ? "bg-purple-50 border-purple-200 text-purple-700"
                        : detail.lead.status === "replied"
                          ? "bg-blue-50 border-blue-200 text-blue-700"
                          : "bg-slate-100 border-slate-200 text-slate-700"
                    }`}
                  >
                    {detail.lead.status === "assigned_to_sales"
                      ? "Derivado a Comercial"
                      : detail.lead.status === "replied"
                        ? "Respondió"
                        : detail.lead.status}
                  </span>
                </div>
              </div>

              {feedback && (
                <div
                  className={`mx-5 mt-3 rounded-lg border px-3.5 py-2 flex items-center gap-2 text-xs font-medium shrink-0 ${
                    feedback.type === "ok"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-rose-800"
                  }`}
                >
                  {feedback.type === "ok" ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}

              {/* Hilo cronológico completo */}
              <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-3 bg-slate-50/40">
                {detail.messages.length === 0 ? (
                  <div className="text-center text-xs text-slate-400 py-8">
                    No hay mensajes registrados todavía para este contacto.
                  </div>
                ) : (
                  detail.messages.map((msg) => {
                    const isInbound = msg.direction === "inbound";
                    return (
                      <div
                        key={msg.id}
                        className={`rounded-xl border p-4 space-y-2 ${
                          isInbound
                            ? "bg-white border-blue-200 shadow-2xs"
                            : "bg-indigo-50/50 border-indigo-200/80 ml-4 sm:ml-8"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                isInbound
                                  ? msg.status_or_type === "ooo"
                                    ? "bg-amber-100 text-amber-800"
                                    : msg.status_or_type === "bounce"
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-blue-100 text-blue-800"
                                  : "bg-indigo-600 text-white"
                              }`}
                            >
                              {isInbound
                                ? msg.status_or_type === "ooo"
                                  ? "Out of Office"
                                  : msg.status_or_type === "bounce"
                                    ? "Rebote"
                                    : "Respuesta del Lead"
                                : "Enviado por Nosotros"}
                            </span>
                            <span className="font-mono text-slate-600">{msg.from}</span>
                          </div>

                          <span className="flex items-center gap-1 text-slate-400">
                            <Clock className="h-3 w-3" />
                            {new Date(msg.timestamp).toLocaleString("es-AR", {
                              timeZone: "America/Argentina/Buenos_Aires",
                            })}{" "}
                            ART
                          </span>
                        </div>

                        {msg.subject && (
                          <p className="text-xs font-bold text-slate-900">
                            Asunto: {msg.subject}
                          </p>
                        )}

                        <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed border-t border-slate-100 pt-2">
                          {msg.body || "(Sin contenido)"}
                        </div>

                        {isInbound && msg.forwarded_at && (
                          <div className="rounded-lg bg-purple-50 border border-purple-200 px-3 py-1.5 text-[11px] text-purple-800 flex items-center gap-1.5">
                            <UserCheck className="h-3.5 w-3.5 text-purple-600 shrink-0" />
                            <span>
                              Derivado a <strong>{msg.forwarded_to}</strong> el{" "}
                              {new Date(msg.forwarded_at).toLocaleString("es-AR")}
                              {msg.forwarded_by ? ` por ${msg.forwarded_by}` : ""}
                              {msg.handoff_note ? ` — Nota: "${msg.handoff_note}"` : ""}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Panel de Reenvío / Derivación a Comercial */}
              <form
                onSubmit={handleForwardToSales}
                className="border-t border-slate-200 bg-white p-4 space-y-2.5 shrink-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <ArrowUpRight className="h-4 w-4 text-purple-600" />
                    Reenviar conversación completa al Área Comercial
                  </span>
                  <span className="text-[11px] text-slate-500">
                    El mail sale con <code>Reply-To</code> del cliente para que Comercial le responda directo
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-5">
                    <input
                      type="email"
                      required
                      value={toEmail}
                      onChange={(e) => setToEmail(e.target.value)}
                      placeholder="comercial@trips-southamerica.com"
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                    />
                  </div>
                  <div className="sm:col-span-7">
                    <input
                      type="text"
                      value={handoffNote}
                      onChange={(e) => setHandoffNote(e.target.value)}
                      placeholder="Nota interna para el vendedor (ej. Pide tarifario de Patagonia FITs)..."
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={markAsAssigned}
                        onChange={(e) => setMarkAsAssigned(e.target.checked)}
                        className="rounded border-slate-300 text-purple-600"
                      />
                      <span>Contabilizar como Lead y marcar &quot;Derivado a Comercial&quot;</span>
                    </label>

                    {markAsAssigned && (
                      <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeSalesFeedbackLinks}
                          onChange={(e) => setIncludeSalesFeedbackLinks(e.target.checked)}
                          className="rounded border-slate-300 text-indigo-600"
                        />
                        <span>Incluir botones de reporte 1-clic (Odoo / Venta USD)</span>
                      </label>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isForwarding}
                    className="flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 px-4 py-2 text-xs font-semibold text-white shadow-xs cursor-pointer disabled:opacity-50"
                  >
                    {isForwarding ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    <span>Reenviar Hilo y Derivar</span>
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
