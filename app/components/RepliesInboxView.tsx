"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  Inbox,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  RefreshCw,
  Search,
  Send,
} from "lucide-react";
import {
  getReplyInboxOverview,
  getLeadConversation,
  forwardLeadConversationToSales,
  type ReplyThreadSummary,
  type LeadConversationDetail,
} from "@/app/actions/replies";
import { syncImapNowAction } from "@/app/actions/analytics";
import { cn } from "@/lib/utils";
import { Badge, Button, Card, Field, Select } from "@/app/components/ui";

export interface RepliesInboxViewProps {
  initialLeadId?: string | null;
  onDataChanged?: () => void;
  onOpenPipeline?: () => void;
  onOpenDerivados?: () => void;
}

const CUSTOM_SALES_OPTION = "__custom__";
const ARG_TZ = "America/Argentina/Buenos_Aires";

function fmtIntAr(val: number): string {
  return val.toLocaleString("es-AR");
}

function formatShortThreadDate(iso: string | null): string {
  if (!iso) return "";
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const formatted = new Intl.DateTimeFormat("es-AR", {
      timeZone: ARG_TZ,
      day: "numeric",
      month: "short",
    }).format(date);
    return formatted.replace(/\./g, "");
  } catch {
    return "";
  }
}

function formatArgMessageDate(iso: string | null | undefined): string {
  if (!iso) return "";
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return "";
    const parts = new Intl.DateTimeFormat("es-AR", {
      timeZone: ARG_TZ,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(date);

    const pick = (type: Intl.DateTimeFormatPartTypes) =>
      (parts.find((p) => p.type === type)?.value || "").replace(/\./g, "");

    const rawWeekday = pick("weekday");
    const weekday = rawWeekday
      ? rawWeekday.charAt(0).toUpperCase() + rawWeekday.slice(1)
      : "";
    const day = pick("day");
    const month = pick("month");
    const hour = pick("hour");
    const minute = pick("minute");

    const datePart = [weekday, day, month].filter(Boolean).join(" ");
    const timePart = hour && minute ? `${hour}:${minute}` : "";
    return [datePart, timePart].filter(Boolean).join(", ");
  } catch {
    return "";
  }
}

function stripReplySubjectPrefix(subject: string | null | undefined): string {
  if (!subject) return "";
  const cleaned = subject.replace(/^(?:\s*(?:re|rv|fw|fwd)\s*:\s*)+/i, "").trim();
  return cleaned || subject.trim();
}

function isAttributionHeaderSingleLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return false;
  if (/^El\s+.+\bescribi[oó]\s*:\s*$/i.test(trimmed)) return true;
  if (/^On\s+.+\bwrote\s*:\s*$/i.test(trimmed)) return true;
  if (/^Em\s+.+\bescreveu\s*:\s*$/i.test(trimmed)) return true;
  if (/^Le\s+.+\ba\s+[ée]crit\s*:\s*$/i.test(trimmed)) return true;
  if (
    /^-{2,}\s*(?:Original Message|Mensaje original|Forwarded message|Mensaje reenviado)\s*-{2,}\s*$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  return false;
}

function isAttributionHeaderTwoLines(lineA: string, lineB: string): boolean {
  const a = lineA.trim();
  const b = lineB.trim();
  if (!a || !b) return false;
  if (!/^(?:El|On|Em|Le)\s+/i.test(a)) return false;
  return /\b(?:escribi[oó]|wrote|escreveu|a\s+[ée]crit)\s*:\s*$/i.test(b);
}

function isOutlookHeaderBlock(lines: string[], idx: number): boolean {
  const cur = lines[idx]?.trim() || "";
  if (/^_{5,}\s*$/.test(cur)) {
    const next = (lines[idx + 1] || "").trim();
    return /^(?:De|From)\s*:/i.test(next);
  }
  if (/^(?:De|From)\s*:\s*.+/i.test(cur)) {
    const lookahead = lines
      .slice(idx + 1, idx + 5)
      .map((l) => l.trim())
      .join("\n");
    return /^(?:Enviado|Sent|Fecha|Date|Para|To|Asunto|Subject)\s*:/im.test(
      lookahead
    );
  }
  return false;
}

export function splitQuotedEmailBody(raw: string | null | undefined): {
  mainText: string;
  quotedText: string;
} {
  const text = (raw || "").replace(/\r\n/g, "\n");
  if (!text.trim()) {
    return { mainText: "", quotedText: "" };
  }

  const lines = text.split("\n");
  let quoteStartIdx = -1;

  for (let i = 0; i < lines.length; i++) {
    if (isAttributionHeaderSingleLine(lines[i])) {
      quoteStartIdx = i;
      break;
    }
    if (i + 1 < lines.length && isAttributionHeaderTwoLines(lines[i], lines[i + 1])) {
      quoteStartIdx = i;
      break;
    }
    if (isOutlookHeaderBlock(lines, i)) {
      quoteStartIdx = i;
      break;
    }
  }

  // Si no hay encabezado explícito, detectamos bloque final de líneas que empiezan con ">"
  if (quoteStartIdx === -1) {
    let trailingQuoteStart = -1;
    for (let i = lines.length - 1; i >= 0; i--) {
      const trimmed = lines[i].trim();
      if (!trimmed) {
        continue;
      }
      if (trimmed.startsWith(">")) {
        trailingQuoteStart = i;
      } else {
        break;
      }
    }
    if (trailingQuoteStart !== -1) {
      quoteStartIdx = trailingQuoteStart;
    }
  }

  if (quoteStartIdx !== -1) {
    const mainText = lines.slice(0, quoteStartIdx).join("\n").trim();
    const quotedText = lines.slice(quoteStartIdx).join("\n").trim();
    return { mainText, quotedText };
  }

  // Si hay líneas ">" intercaladas sin bloque final único
  const hasInlineQuotes = lines.some((l) => l.trim().startsWith(">"));
  if (hasInlineQuotes) {
    const mainLines = lines.filter((l) => !l.trim().startsWith(">"));
    const quotedLines = lines.filter((l) => l.trim().startsWith(">"));
    return {
      mainText: mainLines.join("\n").trim(),
      quotedText: quotedLines.join("\n").trim(),
    };
  }

  return { mainText: text.trim(), quotedText: "" };
}

function getFirstNewMessageLine(raw: string | null | undefined): string {
  if (!raw) return "";
  const { mainText } = splitQuotedEmailBody(raw);
  const candidate = mainText || raw;
  const firstLine = candidate
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(
      (line) =>
        Boolean(line) &&
        !line.startsWith(">") &&
        !isAttributionHeaderSingleLine(line)
    );
  return firstLine || "";
}

function isSummaryForwarded(t: ReplyThreadSummary): boolean {
  return Boolean(t.forwarded_at) || t.status === "assigned_to_sales";
}

function truncateEmailLabel(email: string, max = 22): string {
  if (email.length <= max) return email;
  return `${email.slice(0, max - 1)}…`;
}

export function RepliesInboxView({
  initialLeadId,
  onDataChanged,
  onOpenPipeline,
  onOpenDerivados,
}: RepliesInboxViewProps) {
  const [threads, setThreads] = useState<ReplyThreadSummary[]>([]);
  const [defaultSalesEmail, setDefaultSalesEmail] = useState("");
  const [imapConfigured, setImapConfigured] = useState(false);
  const [isLoadingList, setIsLoadingList] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(
    initialLeadId || null
  );
  const [detail, setDetail] = useState<LeadConversationDetail | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  const [filterMode, setFilterMode] = useState<"all" | "pending" | "forwarded">("all");
  const [replyTypeFilter, setReplyTypeFilter] = useState<"all" | "human" | "auto">("all");
  const [search, setSearch] = useState("");

  // Textos citados expandidos por mensaje
  const [expandedQuotes, setExpandedQuotes] = useState<Record<string, boolean>>({});

  // Formulario de derivación a comercial
  const [selectedSalesOption, setSelectedSalesOption] = useState<string>("");
  const [customSalesEmail, setCustomSalesEmail] = useState<string>("");
  const [handoffNote, setHandoffNote] = useState("");
  const [markAsAssigned, setMarkAsAssigned] = useState(true);
  const [includeSalesFeedbackLinks, setIncludeSalesFeedbackLinks] = useState(true);
  const [isForwarding, setIsForwarding] = useState(false);
  const [isReForwarding, setIsReForwarding] = useState(false);

  const [imapFeedback, setImapFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [forwardFeedback, setForwardFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [isSyncingImap, setIsSyncingImap] = useState(false);

  const threadButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const knownSalesEmails = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const pushEmail = (raw: string | null | undefined) => {
      const clean = (raw || "").trim().toLowerCase();
      if (!clean || !clean.includes("@") || seen.has(clean)) return;
      seen.add(clean);
      list.push(clean);
    };

    pushEmail(defaultSalesEmail);
    threads.forEach((t) => pushEmail(t.forwarded_to));
    detail?.messages.forEach((m) => pushEmail(m.forwarded_to));
    return list;
  }, [defaultSalesEmail, threads, detail]);

  useEffect(() => {
    setSelectedSalesOption((prev) => {
      if (prev === CUSTOM_SALES_OPTION) return prev;
      if (prev && knownSalesEmails.includes(prev)) return prev;
      if (knownSalesEmails.length > 0) return knownSalesEmails[0];
      return CUSTOM_SALES_OPTION;
    });
  }, [knownSalesEmails]);

  const loadInbox = useCallback(
    async (preserveSelection = true) => {
      setIsLoadingList(true);
      setLoadError(null);
      try {
        const res = await getReplyInboxOverview();
        setThreads(res.threads);
        setImapConfigured(res.imapConfigured);
        if (res.defaultSalesEmail) {
          setDefaultSalesEmail(res.defaultSalesEmail.trim().toLowerCase());
        }

        setSelectedLeadId((current) => {
          if (initialLeadId && res.threads.some((t) => t.lead_id === initialLeadId)) {
            return initialLeadId;
          }
          if (
            preserveSelection &&
            current &&
            res.threads.some((t) => t.lead_id === current)
          ) {
            return current;
          }
          return res.threads[0]?.lead_id || null;
        });
      } catch (err: unknown) {
        setLoadError(
          err instanceof Error
            ? err.message
            : "No pudimos cargar las conversaciones en este momento."
        );
      } finally {
        setIsLoadingList(false);
      }
    },
    [initialLeadId]
  );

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
    setForwardFeedback(null);
    setIsReForwarding(false);
    setExpandedQuotes({});
  }, [selectedLeadId, loadDetail]);

  const pendingCount = useMemo(
    () => threads.filter((t) => !isSummaryForwarded(t)).length,
    [threads]
  );

  const forwardedCount = useMemo(
    () => threads.filter((t) => isSummaryForwarded(t)).length,
    [threads]
  );

  const filteredThreads = useMemo(() => {
    return threads.filter((t) => {
      const forwarded = isSummaryForwarded(t);
      if (filterMode === "pending" && forwarded) return false;
      if (filterMode === "forwarded" && !forwarded) return false;

      if (replyTypeFilter === "human") {
        if (t.latest_reply_type === "ooo" || t.latest_reply_type === "bounce") {
          return false;
        }
      } else if (replyTypeFilter === "auto") {
        if (t.latest_reply_type !== "ooo" && t.latest_reply_type !== "bounce") {
          return false;
        }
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
  }, [threads, filterMode, replyTypeFilter, search]);

  const handleThreadKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const nextIdx =
      e.key === "ArrowDown"
        ? Math.min(filteredThreads.length - 1, idx + 1)
        : Math.max(0, idx - 1);
    const nextThread = filteredThreads[nextIdx];
    if (!nextThread) return;
    setSelectedLeadId(nextThread.lead_id);
    threadButtonRefs.current[nextThread.lead_id]?.focus();
  };

  const handleSyncImap = async () => {
    setIsSyncingImap(true);
    setImapFeedback(null);
    try {
      const res = await syncImapNowAction();
      if (!res.ok) {
        setImapFeedback({
          type: "err",
          text: res.error || "No pudimos revisar la casilla de correo.",
        });
      } else {
        setImapFeedback({
          type: "ok",
          text:
            res.checkedCount === 0
              ? "Casilla al día: no entraron correos nuevos."
              : `Casilla revisada: ${fmtIntAr(res.checkedCount)} ${
                  res.checkedCount === 1 ? "correo nuevo" : "correos nuevos"
                } (${fmtIntAr(res.humanReplies)} de personas, ${fmtIntAr(
                  res.oooReplies
                )} fuera de oficina, ${fmtIntAr(res.bounces)} rebotes).`,
        });
      }
      await loadInbox(true);
      if (selectedLeadId) await loadDetail(selectedLeadId);
      onDataChanged?.();
    } catch (err: unknown) {
      setImapFeedback({
        type: "err",
        text:
          err instanceof Error
            ? err.message
            : "Error inesperado al revisar la casilla.",
      });
    } finally {
      setIsSyncingImap(false);
    }
  };

  const handleForwardToSales = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail?.lead) return;

    const effectiveToEmail =
      selectedSalesOption === CUSTOM_SALES_OPTION
        ? customSalesEmail.trim().toLowerCase()
        : selectedSalesOption.trim().toLowerCase();

    if (!effectiveToEmail || !effectiveToEmail.includes("@")) {
      setForwardFeedback({
        type: "err",
        text: "Elegí o escribí un correo válido de comercial para derivar.",
      });
      return;
    }

    setIsForwarding(true);
    setForwardFeedback(null);

    const res = await forwardLeadConversationToSales({
      leadId: detail.lead.id,
      toEmail: effectiveToEmail,
      note: handoffNote,
      markAsAssigned,
      includeSalesFeedbackLinks,
    });

    setIsForwarding(false);
    if (res.success) {
      setHandoffNote("");
      setCustomSalesEmail("");
      setSelectedSalesOption(effectiveToEmail);
      setIsReForwarding(false);
      setForwardFeedback(null);
      await loadInbox(true);
      await loadDetail(detail.lead.id);
      onDataChanged?.();
    } else {
      setForwardFeedback({
        type: "err",
        text: res.error || "No se pudo reenviar la conversación.",
      });
    }
  };

  const toggleQuote = (msgId: string) => {
    setExpandedQuotes((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  const clearFilters = () => {
    setFilterMode("all");
    setReplyTypeFilter("all");
    setSearch("");
  };

  const selectedSummary = useMemo(
    () => threads.find((t) => t.lead_id === selectedLeadId) || null,
    [threads, selectedLeadId]
  );

  const latestForwardedMessage = useMemo(() => {
    if (!detail?.messages) return null;
    for (let i = detail.messages.length - 1; i >= 0; i--) {
      const m = detail.messages[i];
      if (m.forwarded_at) return m;
    }
    return null;
  }, [detail]);

  const isDetailForwarded = Boolean(
    latestForwardedMessage?.forwarded_at ||
      selectedSummary?.forwarded_at ||
      detail?.lead.status === "assigned_to_sales"
  );

  const forwardedTo =
    latestForwardedMessage?.forwarded_to || selectedSummary?.forwarded_to || null;
  const forwardedAt =
    latestForwardedMessage?.forwarded_at || selectedSummary?.forwarded_at || null;
  const forwardedBy =
    latestForwardedMessage?.forwarded_by || selectedSummary?.forwarded_by || null;
  const forwardedNote = latestForwardedMessage?.handoff_note || null;

  const forwardedMetaParts = [
    forwardedAt ? formatArgMessageDate(forwardedAt) : null,
    forwardedBy ? `por ${forwardedBy}` : null,
    forwardedNote ? `Nota: «${forwardedNote}»` : null,
  ].filter(Boolean);

  const leadFullName = detail?.lead
    ? [detail.lead.first_name, detail.lead.last_name]
        .filter(Boolean)
        .join(" ")
        .trim() || detail.lead.email
    : "";

  return (
    <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
      {/* Encabezado */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5 max-w-[720px]">
          <div className="type-overline text-ink-subtle">Prospección</div>
          <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
            Respuestas
          </h1>
          <p className="text-[14px] leading-[20px] text-ink-muted">
            Lo que contestaron los leads. Revisá el hilo y derivalo a comercial
            cuando haya interés.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="secondary"
            size="lg"
            onClick={handleSyncImap}
            disabled={isSyncingImap || !imapConfigured}
            title={
              !imapConfigured
                ? "Configurá la conexión IMAP en el servidor para revisar la casilla"
                : undefined
            }
          >
            {isSyncingImap ? (
              <Loader2
                className="w-4 h-4 shrink-0 animate-spin"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            ) : (
              <Inbox
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
            )}
            Revisar casilla ahora
          </Button>

          <button
            type="button"
            onClick={() => loadInbox(true)}
            disabled={isLoadingList}
            aria-label="Actualizar bandeja"
            className="inline-flex items-center justify-center w-11 h-11 rounded-md border border-border-strong bg-surface text-ink hover:bg-surface-muted transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <RefreshCw
              className={cn(
                "w-4 h-4 shrink-0",
                isLoadingList && "animate-spin"
              )}
              strokeWidth={1.9}
              aria-hidden="true"
            />
          </button>
        </div>
      </header>

      {/* Avisos de revisión de casilla o error general */}
      {(imapFeedback || loadError) && (
        <div
          role={
            loadError || imapFeedback?.type === "err" ? "alert" : "status"
          }
          className={cn(
            "rounded-md border px-4 py-3 flex items-start gap-2.5 text-[13px] leading-[18px]",
            loadError || imapFeedback?.type === "err"
              ? "bg-danger-bg border-danger-fg text-danger-fg"
              : "bg-success-bg border-success-fg text-success-fg"
          )}
        >
          {loadError || imapFeedback?.type === "err" ? (
            <AlertTriangle
              className="w-4 h-4 shrink-0 mt-0.5"
              strokeWidth={1.9}
              aria-hidden="true"
            />
          ) : (
            <Check
              className="w-4 h-4 shrink-0 mt-0.5"
              strokeWidth={1.9}
              aria-hidden="true"
            />
          )}
          <span>{loadError || imapFeedback?.text}</span>
        </div>
      )}

      {/* Chips de estado */}
      <section aria-label="Filtros" className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-pressed={filterMode === "all"}
          onClick={() => setFilterMode("all")}
          className={cn(
            "stage-chip",
            filterMode === "all" && "stage-chip-active"
          )}
        >
          Todas{" "}
          <span
            className={cn(
              "tabular-nums",
              filterMode === "all" ? "text-on-brand" : "text-ink-muted"
            )}
          >
            {fmtIntAr(threads.length)}
          </span>
        </button>

        <button
          type="button"
          aria-pressed={filterMode === "pending"}
          onClick={() => setFilterMode("pending")}
          className={cn(
            "stage-chip",
            filterMode === "pending" && "stage-chip-active"
          )}
        >
          Por derivar{" "}
          <span
            className={cn(
              "tabular-nums",
              filterMode === "pending" ? "text-on-brand" : "text-ink-muted"
            )}
          >
            {fmtIntAr(pendingCount)}
          </span>
        </button>

        <button
          type="button"
          aria-pressed={filterMode === "forwarded"}
          onClick={() => setFilterMode("forwarded")}
          className={cn(
            "stage-chip",
            filterMode === "forwarded" && "stage-chip-active"
          )}
        >
          Derivadas{" "}
          <span
            className={cn(
              "tabular-nums",
              filterMode === "forwarded" ? "text-on-brand" : "text-ink-muted"
            )}
          >
            {fmtIntAr(forwardedCount)}
          </span>
        </button>
      </section>

      {/* Grilla de dos columnas: Conversaciones (360px) + Conversación */}
      <div className="replies-inbox-grid">
        {/* Columna izquierda: Lista de conversaciones */}
        <Card
          as="section"
          aria-label="Conversaciones"
          className="p-0 overflow-hidden flex flex-col"
        >
          <header className="p-4 border-b border-border flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-[16px] leading-[22px] font-semibold text-ink">
                Conversaciones{" "}
                <span className="tabular-nums font-medium text-ink-muted">
                  {fmtIntAr(filteredThreads.length)}
                </span>
              </h2>

              <Select
                controlSize="sm"
                aria-label="Tipo de respuesta"
                value={replyTypeFilter}
                onChange={(e) =>
                  setReplyTypeFilter(
                    e.target.value as "all" | "human" | "auto"
                  )
                }
                className="w-auto"
              >
                <option value="all">Todas</option>
                <option value="human">Personas</option>
                <option value="auto">Automáticas</option>
              </Select>
            </div>

            <label className="relative block w-full">
              <span className="sr-only">Buscar</span>
              <Search
                className="w-4 h-4 text-ink-subtle absolute left-3 top-3 pointer-events-none"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <Field
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar lead, agencia o asunto"
                className="pl-9"
              />
            </label>
          </header>

          <div className="flex-1 flex flex-col">
            {isLoadingList && threads.length === 0 ? (
              <div
                aria-busy="true"
                aria-label="Cargando conversaciones"
                className="flex flex-col divide-y divide-border"
              >
                {[0, 1, 2, 3].map((idx) => (
                  <div
                    key={idx}
                    className="px-4 py-3.5 flex flex-col gap-2 animate-pulse"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="h-4 w-36 rounded-xs bg-surface-muted" />
                      <div className="h-3 w-10 rounded-xs bg-surface-muted" />
                    </div>
                    <div className="h-3 w-44 rounded-xs bg-surface-muted" />
                    <div className="h-3.5 w-52 rounded-xs bg-surface-muted" />
                    <div className="h-3 w-full rounded-xs bg-surface-muted" />
                    <div className="h-5 w-32 rounded-sm bg-surface-muted mt-0.5" />
                  </div>
                ))}
              </div>
            ) : threads.length === 0 ? (
              <div className="px-6 py-12 text-center flex flex-col items-center gap-2">
                <Inbox
                  className="w-6 h-6 text-ink-subtle"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                <p className="text-[14px] leading-[20px] text-ink-muted max-w-[260px]">
                  Todavía no hay respuestas. Cuando un lead conteste, aparece
                  acá.
                </p>
              </div>
            ) : filteredThreads.length === 0 ? (
              <div className="px-6 py-10 text-center flex flex-col items-center gap-3">
                <p className="text-[14px] leading-[20px] text-ink-muted">
                  No encontramos conversaciones con estos filtros.
                </p>
                <Button variant="ghost" size="sm" onClick={clearFilters}>
                  Limpiar filtros
                </Button>
              </div>
            ) : (
              filteredThreads.map((t, idx) => {
                const isSelected = t.lead_id === selectedLeadId;
                const fullName =
                  [t.first_name, t.last_name].filter(Boolean).join(" ").trim() ||
                  t.email;
                const isForwarded = isSummaryForwarded(t);
                const cleanSubject = stripReplySubjectPrefix(t.latest_subject);
                const cleanPreview = getFirstNewMessageLine(t.latest_body);
                const shortDate = formatShortThreadDate(t.latest_received_at);

                return (
                  <button
                    key={t.lead_id}
                    ref={(el) => {
                      threadButtonRefs.current[t.lead_id] = el;
                    }}
                    type="button"
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => setSelectedLeadId(t.lead_id)}
                    onKeyDown={(e) => handleThreadKeyDown(e, idx)}
                    className={cn(
                      "thread-row",
                      isSelected && "thread-row-active"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[14px] leading-[20px] text-ink truncate">
                        {t.company_name || fullName}
                      </span>
                      {shortDate && (
                        <span className="text-[12px] leading-[16px] text-ink-muted shrink-0">
                          {shortDate}
                        </span>
                      )}
                    </div>

                    <div className="text-[12px] leading-[16px] text-ink-muted truncate">
                      {t.email}
                    </div>

                    {cleanSubject && (
                      <div className="text-[13px] leading-[18px] font-semibold text-brand-ink truncate">
                        {cleanSubject}
                      </div>
                    )}

                    {cleanPreview && (
                      <div className="text-[13px] leading-[18px] text-ink-muted line-clamp-2">
                        {cleanPreview}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {t.latest_reply_type === "ooo" ? (
                        <Badge tone="info">Fuera de oficina</Badge>
                      ) : t.latest_reply_type === "bounce" ? (
                        <Badge tone="danger">Rebote</Badge>
                      ) : isForwarded ? (
                        <Badge tone="success">
                          <Check
                            className="w-3.5 h-3.5 shrink-0"
                            strokeWidth={2.1}
                            aria-hidden="true"
                          />
                          {t.forwarded_to
                            ? `Derivada a ${truncateEmailLabel(t.forwarded_to)}`
                            : "Derivada"}
                        </Badge>
                      ) : (
                        <Badge tone="warning">Pendiente de derivar</Badge>
                      )}

                      <span className="text-[12px] leading-[16px] text-ink-subtle">
                        <span className="tabular-nums">
                          {fmtIntAr(t.outbound_count)}
                        </span>{" "}
                        {t.outbound_count === 1 ? "enviado" : "enviados"} ·{" "}
                        <span className="tabular-nums">
                          {fmtIntAr(t.reply_count)}
                        </span>{" "}
                        resp.
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </Card>

        {/* Columna derecha: Conversación completa + Derivación */}
        <Card
          as="section"
          aria-label="Conversación"
          className="p-0 overflow-hidden flex flex-col min-h-[740px]"
        >
          {!selectedLeadId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 gap-2.5">
              <MessageSquare
                className="w-6 h-6 text-ink-subtle"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <p className="text-[14px] leading-[20px] text-ink-muted">
                Elegí una conversación de la izquierda.
              </p>
            </div>
          ) : isLoadingDetail || !detail ? (
            <div
              aria-busy="true"
              aria-label="Cargando conversación"
              className="flex-1 flex flex-col"
            >
              <div className="px-6 py-5 border-b border-border flex flex-col gap-2 animate-pulse">
                <div className="h-6 w-64 rounded-xs bg-surface-muted" />
                <div className="h-4 w-48 rounded-xs bg-surface-muted" />
                <div className="flex gap-1.5 mt-1">
                  <div className="h-5 w-10 rounded-xs bg-surface-muted" />
                  <div className="h-5 w-28 rounded-xs bg-surface-muted" />
                </div>
              </div>
              <div className="p-6 flex flex-col gap-4 animate-pulse">
                <div className="mr-0 sm:mr-16 rounded-lg p-5 bg-surface-muted border border-border flex flex-col gap-2.5">
                  <div className="h-4 w-40 rounded-xs bg-surface" />
                  <div className="h-4 w-60 rounded-xs bg-surface" />
                  <div className="h-12 w-full rounded-xs bg-surface" />
                </div>
                <div className="ml-0 sm:ml-16 rounded-lg p-5 bg-surface border border-border flex flex-col gap-2.5">
                  <div className="h-4 w-44 rounded-xs bg-surface-muted" />
                  <div className="h-4 w-56 rounded-xs bg-surface-muted" />
                  <div className="h-10 w-full rounded-xs bg-surface-muted" />
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Cabecera del contacto */}
              <header className="px-6 py-5 border-b border-border flex flex-wrap gap-3 justify-between items-start">
                <div>
                  <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                    {leadFullName}
                    {detail.lead.company_name
                      ? ` · ${detail.lead.company_name}`
                      : ""}
                  </h2>

                  <div className="text-[13px] leading-[18px] text-ink-muted mt-0.5">
                    {detail.lead.email}
                  </div>

                  <div className="flex flex-wrap gap-1.5 mt-2">
                    <span className="pipeline-chip">
                      {(detail.lead.preferred_language || "es").toUpperCase()}
                    </span>
                    {detail.lead.source_name && (
                      <span className="pipeline-chip">
                        Base: {detail.lead.source_name}
                      </span>
                    )}
                    {detail.lead.company_country && (
                      <span className="pipeline-chip">
                        {detail.lead.company_country}
                      </span>
                    )}
                    {detail.lead.phone && (
                      <span className="pipeline-chip">{detail.lead.phone}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {isDetailForwarded ? (
                    <Badge tone="success">
                      <Check
                        className="w-3.5 h-3.5 shrink-0"
                        strokeWidth={2.1}
                        aria-hidden="true"
                      />
                      Derivada a comercial
                    </Badge>
                  ) : detail.lead.status === "replied" ||
                    detail.messages.some((m) => m.direction === "inbound") ? (
                    <Badge tone="info">Respondió</Badge>
                  ) : (
                    <Badge tone="neutral">En seguimiento</Badge>
                  )}

                  {onOpenPipeline && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={onOpenPipeline}
                    >
                      Ver en Pipeline
                    </Button>
                  )}
                </div>
              </header>

              {/* Mensajes del hilo */}
              <div className="p-6 flex flex-col gap-4 flex-1">
                {detail.messages.length === 0 ? (
                  <div className="py-10 text-center text-[14px] leading-[20px] text-ink-muted">
                    Todavía no hay mensajes registrados para este contacto.
                  </div>
                ) : (
                  detail.messages.map((msg) => {
                    const isInbound = msg.direction === "inbound";
                    const { mainText, quotedText } = splitQuotedEmailBody(
                      msg.body
                    );
                    const isQuoteExpanded = Boolean(expandedQuotes[msg.id]);
                    const formattedDate = formatArgMessageDate(msg.timestamp);
                    const showOutboundSender =
                      !isInbound &&
                      msg.from &&
                      msg.from !== "Nuestro equipo" &&
                      msg.from !== "Enviado por nosotros";

                    return (
                      <article
                        key={msg.id}
                        className={cn(
                          "rounded-lg px-5 py-4 flex flex-col gap-2.5 border",
                          isInbound
                            ? "bg-surface border-olive shadow-sm ml-0 sm:ml-16"
                            : "bg-surface-muted border-border mr-0 sm:mr-16"
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] leading-[18px]">
                          <span className="flex flex-wrap items-center gap-2">
                            {isInbound ? (
                              msg.status_or_type === "ooo" ? (
                                <Badge tone="info">Fuera de oficina</Badge>
                              ) : msg.status_or_type === "bounce" ? (
                                <Badge tone="danger">Rebote</Badge>
                              ) : (
                                <Badge tone="success">Respuesta del lead</Badge>
                              )
                            ) : (
                              <Badge tone="neutral">Enviado por nosotros</Badge>
                            )}

                            {isInbound ? (
                              <span className="font-semibold text-ink">
                                {leadFullName}
                              </span>
                            ) : showOutboundSender ? (
                              <span className="text-ink-muted">{msg.from}</span>
                            ) : null}
                          </span>

                          {formattedDate && (
                            <span className="text-ink-muted">
                              {formattedDate}
                            </span>
                          )}
                        </div>

                        {msg.subject && (
                          <div className="text-[14px] leading-[20px] font-bold text-ink">
                            {msg.subject}
                          </div>
                        )}

                        {mainText ? (
                          <div className="text-[14px] leading-[22px] text-ink whitespace-pre-wrap break-words">
                            {mainText}
                          </div>
                        ) : !quotedText ? (
                          <div className="text-[14px] leading-[22px] text-ink-muted italic">
                            (Sin contenido)
                          </div>
                        ) : null}

                        {quotedText && (
                          <>
                            <button
                              type="button"
                              aria-expanded={isQuoteExpanded}
                              onClick={() => toggleQuote(msg.id)}
                              className="quote-toggle"
                            >
                              <MoreHorizontal
                                className="w-4 h-4 shrink-0"
                                strokeWidth={1.9}
                                aria-hidden="true"
                              />
                              {isQuoteExpanded
                                ? "Ocultar texto citado"
                                : "Mostrar texto citado"}
                            </button>

                            {isQuoteExpanded && (
                              <div className="pl-3 border-l-2 border-border-strong text-[13px] leading-[19px] text-ink-muted whitespace-pre-wrap break-words">
                                {quotedText}
                              </div>
                            )}
                          </>
                        )}
                      </article>
                    );
                  })
                )}
              </div>

              {/* Barra inferior: Aviso de conversación ya derivada vs Formulario Derivar a comercial */}
              {isDetailForwarded && !isReForwarding ? (
                <section
                  aria-label="Derivada"
                  className="border-t border-border bg-success-bg px-6 py-5 flex flex-wrap gap-4 justify-between items-center"
                >
                  <div className="flex gap-3 items-start text-success-fg">
                    <span className="mt-0.5 shrink-0">
                      <Check
                        className="w-4 h-4"
                        strokeWidth={2.1}
                        aria-hidden="true"
                      />
                    </span>
                    <div>
                      <div className="font-bold text-[14px] leading-[20px]">
                        {forwardedTo
                          ? `Derivada a ${forwardedTo}`
                          : "Derivada a comercial"}
                      </div>
                      {forwardedMetaParts.length > 0 && (
                        <div className="text-[13px] leading-[18px] mt-0.5">
                          {forwardedMetaParts.join(" · ")}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsReForwarding(true)}
                      className="text-[13px] leading-[18px] font-semibold text-success-fg underline underline-offset-2 hover:opacity-80 px-2 py-1 rounded-sm cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                      Derivar de nuevo
                    </button>

                    {onOpenDerivados && (
                      <Button variant="secondary" onClick={onOpenDerivados}>
                        Ver en Derivados a comercial
                      </Button>
                    )}
                  </div>
                </section>
              ) : (
                <section
                  aria-label="Derivar a comercial"
                  className="border-t border-border bg-surface-muted px-6 py-5 flex flex-col gap-4"
                >
                  <form
                    onSubmit={handleForwardToSales}
                    className="flex flex-col gap-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-[16px] leading-[22px] font-semibold text-ink">
                          Derivar a comercial
                        </h3>
                        <p className="text-[13px] leading-[18px] text-ink-muted">
                          Reenviamos el hilo completo al vendedor. Él puede
                          responderle directo al cliente.
                        </p>
                      </div>

                      {isDetailForwarded && isReForwarding && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            setIsReForwarding(false);
                            setForwardFeedback(null);
                          }}
                        >
                          Cancelar
                        </Button>
                      )}
                    </div>

                    {forwardFeedback && (
                      <div
                        role={
                          forwardFeedback.type === "err" ? "alert" : "status"
                        }
                        className={cn(
                          "rounded-md border px-3.5 py-2.5 flex items-start gap-2 text-[13px] leading-[18px]",
                          forwardFeedback.type === "err"
                            ? "bg-danger-bg border-danger-fg text-danger-fg"
                            : "bg-success-bg border-success-fg text-success-fg"
                        )}
                      >
                        {forwardFeedback.type === "err" ? (
                          <AlertTriangle
                            className="w-4 h-4 shrink-0 mt-0.5"
                            strokeWidth={1.9}
                            aria-hidden="true"
                          />
                        ) : (
                          <Check
                            className="w-4 h-4 shrink-0 mt-0.5"
                            strokeWidth={1.9}
                            aria-hidden="true"
                          />
                        )}
                        <span>{forwardFeedback.text}</span>
                      </div>
                    )}

                    <div className="handoff-fields-grid">
                      <div className="flex flex-col gap-2">
                        <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                          Vendedor
                          <Select
                            value={selectedSalesOption}
                            onChange={(e) =>
                              setSelectedSalesOption(e.target.value)
                            }
                          >
                            {knownSalesEmails.map((email) => (
                              <option key={email} value={email}>
                                {email}
                              </option>
                            ))}
                            <option value={CUSTOM_SALES_OPTION}>
                              Otro correo…
                            </option>
                          </Select>
                        </label>

                        {selectedSalesOption === CUSTOM_SALES_OPTION && (
                          <Field
                            type="email"
                            required
                            aria-label="Correo del vendedor"
                            value={customSalesEmail}
                            onChange={(e) =>
                              setCustomSalesEmail(e.target.value)
                            }
                            placeholder="vendedor@empresa.com"
                          />
                        )}
                      </div>

                      <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                        Nota para el vendedor
                        <Field
                          type="text"
                          value={handoffNote}
                          onChange={(e) => setHandoffNote(e.target.value)}
                          placeholder="Ej. Pide tarifario de Patagonia para grupos chicos"
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap gap-3 justify-between items-center">
                      <div className="flex flex-col gap-2">
                        <label className="flex items-start gap-2.5 text-[13px] leading-[18px] text-ink cursor-pointer">
                          <input
                            type="checkbox"
                            checked={markAsAssigned}
                            onChange={(e) =>
                              setMarkAsAssigned(e.target.checked)
                            }
                            className="sr-only bosque-check-input"
                          />
                          <span
                            className="bosque-check-box"
                            aria-hidden="true"
                          >
                            <Check
                              className="w-3 h-3"
                              strokeWidth={3}
                            />
                          </span>
                          <span>
                            Contabilizar como lead y marcarlo «Derivado a
                            comercial»
                          </span>
                        </label>

                        <label
                          className={cn(
                            "flex items-start gap-2.5 text-[13px] leading-[18px] text-ink",
                            markAsAssigned
                              ? "cursor-pointer"
                              : "opacity-50 cursor-not-allowed"
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={markAsAssigned && includeSalesFeedbackLinks}
                            disabled={!markAsAssigned}
                            onChange={(e) =>
                              setIncludeSalesFeedbackLinks(e.target.checked)
                            }
                            className="sr-only bosque-check-input"
                          />
                          <span
                            className="bosque-check-box"
                            aria-hidden="true"
                          >
                            <Check
                              className="w-3 h-3"
                              strokeWidth={3}
                            />
                          </span>
                          <span>
                            Incluir botones para que el vendedor reporte con un
                            clic (Odoo o venta en USD)
                          </span>
                        </label>
                      </div>

                      <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        disabled={isForwarding}
                      >
                        {isForwarding ? (
                          <Loader2
                            className="w-4 h-4 shrink-0 animate-spin"
                            strokeWidth={1.9}
                            aria-hidden="true"
                          />
                        ) : (
                          <Send
                            className="w-4 h-4 shrink-0"
                            strokeWidth={1.9}
                            aria-hidden="true"
                          />
                        )}
                        Reenviar hilo y derivar
                      </Button>
                    </div>
                  </form>
                </section>
              )}
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
