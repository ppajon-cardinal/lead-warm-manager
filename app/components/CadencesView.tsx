"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  type Cadence,
  type CadenceChannel,
  type CreateCadenceStepInput,
  type Lead,
  type Resource,
} from "@/types/database";
import {
  createCadenceWithSteps,
  updateCadenceWithSteps,
  toggleCadenceStatus,
  deleteCadence,
} from "@/app/actions/cadences";
import {
  getCadenceEnrollmentStats,
  type CadenceEnrollmentStats,
} from "@/app/actions/cadence-stats";
import { PRESET_SEQUENCES } from "@/lib/preset-sequences";
import {
  htmlToCleanPlainText,
  renderEmailTemplateCore,
  type TemplatePreviewLead,
} from "@/lib/template-preview";
import { cn } from "@/lib/utils";
import {
  Badge,
  Button,
  Card,
  Field,
  GlassPanel,
  SegmentedControl,
  Select,
} from "@/app/components/ui";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Clock,
  Copy,
  Linkedin,
  Loader2,
  Mail,
  MoreVertical,
  Plus,
  Search,
  Trash2,
  Workflow,
  X,
} from "lucide-react";

export interface CadencesViewProps {
  cadences: Cadence[];
  resources: Resource[];
  onRefresh: () => void;
  leads?: Lead[];
  initialEnrollmentStats?: Record<string, CadenceEnrollmentStats>;
  initialEditorCadenceId?: string | null;
}

type StatusFilter = "all" | "active" | "paused";

const SAMPLE_PREVIEW_LEAD: TemplatePreviewLead = {
  id: "sample-preview-lead",
  first_name: "Rosa",
  last_name: "Aguilar",
  email: "rosa@viajesandes.example",
  preferred_language: "en",
  instagram_handle: null,
  company: {
    name: "Viajes Andes",
    country: "Estados Unidos",
  },
};

const INSERTABLE_VARIABLES: Array<{ label: string; token: string }> = [
  { label: "Nombre", token: "{{first_name}}" },
  { label: "Agencia", token: "{{company_name}}" },
  { label: "Enlace al recurso", token: "{{resource_url}}" },
];

function formatInt(value: number): string {
  return value.toLocaleString("es-AR");
}

function getCumulativeDays(steps: Array<{ delay_days?: number }>): number[] {
  const result: number[] = [];
  let running = 0;
  for (let i = 0; i < steps.length; i++) {
    const delay = Math.max(0, Number(steps[i]?.delay_days) || 0);
    if (i === 0) {
      running = delay;
    } else {
      running += delay;
    }
    result.push(running);
  }
  return result;
}

function getStepJourneyRole(
  channel: CadenceChannel,
  index: number,
  total: number
): string {
  if (channel === "linkedin_manual") {
    return "Conexión";
  }
  if (index === 0) {
    return "Presentación";
  }
  if (index === total - 1 && total >= 4) {
    return "Cierre";
  }
  return "Seguimiento";
}

function getStepSidebarTitle(step: CreateCadenceStepInput): string {
  if (step.channel === "linkedin_manual") {
    const cleanSubj = step.template_subject?.trim();
    if (cleanSubj) return cleanSubj;
    return "Conexión en LinkedIn";
  }
  const cleanSubj = step.template_subject?.trim();
  if (cleanSubj) return cleanSubj;
  const firstLine = htmlToCleanPlainText(step.template_body || "")
    .split("\n")
    .find((line) => line.trim().length > 0);
  return firstLine || "Email sin asunto";
}

function serializeDraft(
  name: string,
  description: string,
  steps: CreateCadenceStepInput[]
): string {
  return JSON.stringify({
    name: name.trim(),
    description: description.trim(),
    steps: steps.map((s, idx) => ({
      step_order: idx + 1,
      delay_days: Math.max(0, Number(s.delay_days) || 0),
      channel: s.channel,
      template_subject: (s.template_subject || "").trim(),
      template_body: s.template_body || "",
      resource_id: s.resource_id || "",
    })),
  });
}

function renderTextWithHighlightedVars(
  text: string,
  highlights: string[]
): React.ReactNode {
  const validTokens = Array.from(
    new Set(
      highlights
        .map((h) => h.trim())
        .filter((h) => h.length >= 2)
    )
  ).sort((a, b) => b.length - a.length);

  if (!text || validTokens.length === 0) {
    return text;
  }

  const escaped = validTokens.map((t) =>
    t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  );
  const regex = new RegExp(`(${escaped.join("|")})`, "g");
  const parts = text.split(regex);
  const tokenSet = new Set(validTokens);

  return parts.map((part, idx) =>
    tokenSet.has(part) ? (
      <strong key={idx} className="font-semibold text-brand-ink">
        {part}
      </strong>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export function CadencesView({
  cadences,
  resources,
  onRefresh,
  leads = [],
  initialEnrollmentStats,
  initialEditorCadenceId = null,
}: CadencesViewProps) {
  // Listado state
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [busyCadenceId, setBusyCadenceId] = useState<string | null>(null);
  const [listFeedbackError, setListFeedbackError] = useState<string | null>(null);
  const [cadenceToDelete, setCadenceToDelete] = useState<Cadence | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Enrollment metrics per cadence
  const [enrollmentStats, setEnrollmentStats] = useState<
    Record<string, CadenceEnrollmentStats>
  >(initialEnrollmentStats || {});

  useEffect(() => {
    if (initialEnrollmentStats) {
      setEnrollmentStats(initialEnrollmentStats);
      return;
    }
    let cancelled = false;
    getCadenceEnrollmentStats().then((data) => {
      if (!cancelled) {
        setEnrollmentStats(data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [cadences, initialEnrollmentStats]);

  // Close "Más acciones" menu when clicking outside or pressing Escape
  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-sequence-menu]")) {
        setOpenMenuId(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [openMenuId]);

  // Editor state (full-page view)
  const initialCadenceForEditor = useMemo(() => {
    if (!initialEditorCadenceId) return null;
    return cadences.find((c) => c.id === initialEditorCadenceId) || null;
  }, [cadences, initialEditorCadenceId]);

  const [viewMode, setViewMode] = useState<"list" | "editor">(
    initialCadenceForEditor ? "editor" : "list"
  );
  const [editingCadenceId, setEditingCadenceId] = useState<string | null>(
    initialCadenceForEditor ? initialCadenceForEditor.id : null
  );
  const [name, setName] = useState<string>(initialCadenceForEditor?.name || "");
  const [description, setDescription] = useState<string>(
    initialCadenceForEditor?.description || ""
  );
  const [steps, setSteps] = useState<CreateCadenceStepInput[]>(() =>
    initialCadenceForEditor
      ? (initialCadenceForEditor.steps || []).map((s) => ({
          step_order: s.step_order,
          delay_days: s.delay_days,
          channel: s.channel,
          template_subject: s.template_subject || undefined,
          template_body: s.template_body,
          resource_id: s.resource_id || undefined,
        }))
      : []
  );
  const [savedSnapshot, setSavedSnapshot] = useState<string>(() =>
    initialCadenceForEditor
      ? serializeDraft(
          initialCadenceForEditor.name,
          initialCadenceForEditor.description || "",
          (initialCadenceForEditor.steps || []).map((s) => ({
            step_order: s.step_order,
            delay_days: s.delay_days,
            channel: s.channel,
            template_subject: s.template_subject || undefined,
            template_body: s.template_body,
            resource_id: s.resource_id || undefined,
          }))
        )
      : ""
  );
  const [forceDirty, setForceDirty] = useState(false);
  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [selectedPreviewLeadId, setSelectedPreviewLeadId] = useState<string>(
    () => leads[0]?.id || SAMPLE_PREVIEW_LEAD.id
  );
  const [isFullPreviewOpen, setIsFullPreviewOpen] = useState(false);
  const [isDiscardConfirmOpen, setIsDiscardConfirmOpen] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const stepButtonRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (
      leads.length > 0 &&
      !leads.some((l) => l.id === selectedPreviewLeadId)
    ) {
      setSelectedPreviewLeadId(leads[0].id);
    }
  }, [leads, selectedPreviewLeadId]);

  const currentSnapshot = useMemo(
    () => serializeDraft(name, description, steps),
    [name, description, steps]
  );

  const isDirty = forceDirty || currentSnapshot !== savedSnapshot;

  // Filtered sequences for Listado
  const activeCount = useMemo(
    () => cadences.filter((c) => c.is_active).length,
    [cadences]
  );
  const pausedCount = useMemo(
    () => cadences.filter((c) => !c.is_active).length,
    [cadences]
  );

  const filteredCadences = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cadences.filter((c) => {
      if (statusFilter === "active" && !c.is_active) return false;
      if (statusFilter === "paused" && c.is_active) return false;
      if (q) {
        const hay = `${c.name} ${c.description || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [cadences, statusFilter, searchQuery]);

  // Editor openers
  const handleOpenCreate = () => {
    const initialSteps: CreateCadenceStepInput[] = [
      {
        step_order: 1,
        delay_days: 0,
        channel: "email",
        template_subject:
          "Consulta breve sobre {{company_name}} en Sudamérica",
        template_body: `Hola {{first_name}},

Estuve viendo los programas hacia Sudamérica que arman en {{company_name}} y me gustó mucho el enfoque a medida que trabajan.

Operamos en destino como receptivo en Argentina y Chile acompañando a agencias emisivas en viajes individuales y grupos chicos.

¿Te sirve si te comparto un resumen breve de nuestras rutas y tarifas confidenciales 2026/2027?`,
        resource_id: resources[0]?.id || undefined,
      },
      {
        step_order: 2,
        delay_days: 3,
        channel: "linkedin_manual",
        template_subject: "Conexión en LinkedIn",
        template_body:
          "Visitar el perfil de {{first_name}} de {{company_name}} en LinkedIn, enviar invitación personalizada y mencionar el correo anterior.",
        resource_id: undefined,
      },
    ];

    setEditingCadenceId(null);
    setName("");
    setDescription("");
    setSteps(initialSteps);
    setSavedSnapshot(serializeDraft("", "", initialSteps));
    setForceDirty(false);
    setActiveStepIndex(0);
    setErrorMessage(null);
    setViewMode("editor");
  };

  const handleOpenEdit = (cad: Cadence) => {
    const formattedSteps: CreateCadenceStepInput[] =
      cad.steps && cad.steps.length > 0
        ? [...cad.steps]
            .sort((a, b) => a.step_order - b.step_order)
            .map((s, idx) => ({
              step_order: idx + 1,
              delay_days: s.delay_days,
              channel: s.channel,
              template_subject: s.template_subject || undefined,
              template_body: s.template_body,
              resource_id: s.resource_id || undefined,
            }))
        : [
            {
              step_order: 1,
              delay_days: 0,
              channel: "email",
              template_subject: "",
              template_body: "",
              resource_id: undefined,
            },
          ];

    setEditingCadenceId(cad.id);
    setName(cad.name);
    setDescription(cad.description || "");
    setSteps(formattedSteps);
    setSavedSnapshot(
      serializeDraft(cad.name, cad.description || "", formattedSteps)
    );
    setForceDirty(false);
    setActiveStepIndex(0);
    setErrorMessage(null);
    setViewMode("editor");
  };

  const handleUsePreset = (presetIndex: number) => {
    const preset = PRESET_SEQUENCES[presetIndex];
    if (!preset) return;

    const presetSteps: CreateCadenceStepInput[] = preset.steps.map((s, idx) => {
      const usesResource = /\{\{\s*resource_url\s*\}\}/i.test(
        s.template_body || ""
      );
      return {
        step_order: idx + 1,
        delay_days: s.delay_days,
        channel: s.channel,
        template_subject: s.template_subject || undefined,
        template_body: s.template_body,
        resource_id:
          usesResource && resources.length > 0 ? resources[0].id : undefined,
      };
    });

    setEditingCadenceId(null);
    setName(preset.name);
    setDescription(preset.description || "");
    setSteps(presetSteps);
    setSavedSnapshot(
      serializeDraft(preset.name, preset.description || "", presetSteps)
    );
    setForceDirty(true);
    setActiveStepIndex(0);
    setErrorMessage(null);
    setViewMode("editor");
  };

  const handleAttemptCloseEditor = () => {
    if (isDirty && !isSubmitting) {
      setIsDiscardConfirmOpen(true);
      return;
    }
    setIsDiscardConfirmOpen(false);
    setErrorMessage(null);
    setViewMode("list");
  };

  const handleConfirmDiscard = () => {
    setIsDiscardConfirmOpen(false);
    setForceDirty(false);
    setErrorMessage(null);
    setViewMode("list");
  };

  // Listado actions
  const handleToggle = async (id: string, currentActive: boolean) => {
    setBusyCadenceId(id);
    setListFeedbackError(null);
    try {
      const res = await toggleCadenceStatus(id, !currentActive);
      if (!res.success) {
        setListFeedbackError(
          res.error || "No se pudo actualizar el estado de la secuencia."
        );
      } else {
        onRefresh();
      }
    } finally {
      setBusyCadenceId(null);
    }
  };

  const handleDuplicate = async (cad: Cadence) => {
    setOpenMenuId(null);
    setBusyCadenceId(cad.id);
    setListFeedbackError(null);

    try {
      const sourceSteps =
        cad.steps && cad.steps.length > 0
          ? [...cad.steps]
              .sort((a, b) => a.step_order - b.step_order)
              .map((s, idx) => ({
                step_order: idx + 1,
                delay_days: s.delay_days,
                channel: s.channel,
                template_subject: s.template_subject || undefined,
                template_body: s.template_body,
                resource_id: s.resource_id || undefined,
              }))
          : [
              {
                step_order: 1,
                delay_days: 0,
                channel: "email" as const,
                template_subject: "Copia",
                template_body: "Hola {{first_name}},",
              },
            ];

      const res = await createCadenceWithSteps({
        name: `${cad.name} (copia)`,
        description: cad.description || undefined,
        steps: sourceSteps,
      });

      if (!res.success) {
        setListFeedbackError(
          res.error || "No se pudo duplicar la secuencia."
        );
      } else {
        onRefresh();
      }
    } finally {
      setBusyCadenceId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!cadenceToDelete) return;
    setIsDeleting(true);
    setListFeedbackError(null);
    try {
      const res = await deleteCadence(cadenceToDelete.id);
      if (!res.success) {
        setListFeedbackError(
          res.error || "No se pudo eliminar la secuencia."
        );
      } else {
        setCadenceToDelete(null);
        onRefresh();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  // Step mutations in Editor
  const handleAddStep = () => {
    const nextOrder = steps.length + 1;
    const newStep: CreateCadenceStepInput = {
      step_order: nextOrder,
      delay_days: 4,
      channel: "email",
      template_subject:
        "Seguimiento breve sobre Sudamérica para {{company_name}}",
      template_body: `Hola {{first_name}},

Te escribo brevemente por si mi mensaje anterior quedó enterrado en la bandeja.

Si están evaluando sumar un operador local de respaldo en Argentina o Chile para la próxima temporada, encantados de conversar 10 minutos.`,
      resource_id: undefined,
    };
    setSteps((prev) => [...prev, newStep]);
    setActiveStepIndex(steps.length);
  };

  const handleRemoveStep = (index: number) => {
    if (steps.length <= 1) return;
    const updated = steps
      .filter((_, i) => i !== index)
      .map((s, i) => ({
        ...s,
        step_order: i + 1,
      }));
    setSteps(updated);
    setActiveStepIndex(Math.max(0, Math.min(index, updated.length - 1)));
  };

  const handleUpdateCurrentStep = <K extends keyof CreateCadenceStepInput>(
    field: K,
    value: CreateCadenceStepInput[K]
  ) => {
    setSteps((prev) => {
      const updated = [...prev];
      const current = updated[activeStepIndex];
      if (!current) return prev;
      updated[activeStepIndex] = {
        ...current,
        [field]: value,
      };
      return updated;
    });
  };

  const handleInsertVariableAtCursor = (token: string) => {
    const active = steps[activeStepIndex];
    if (!active) return;

    const currentBody = active.template_body || "";
    const el = textareaRef.current;

    if (!el) {
      handleUpdateCurrentStep("template_body", `${currentBody}${token}`);
      return;
    }

    const start = el.selectionStart ?? currentBody.length;
    const end = el.selectionEnd ?? currentBody.length;
    const nextBody =
      currentBody.slice(0, start) + token + currentBody.slice(end);

    handleUpdateCurrentStep("template_body", nextBody);

    requestAnimationFrame(() => {
      el.focus();
      const caret = start + token.length;
      el.setSelectionRange(caret, caret);
    });
  };

  const handleStepKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      const next = Math.min(steps.length - 1, idx + 1);
      setActiveStepIndex(next);
      stepButtonRefs.current[next]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prev = Math.max(0, idx - 1);
      setActiveStepIndex(prev);
      stepButtonRefs.current[prev]?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMessage("Escribí un nombre para identificar la secuencia.");
      return;
    }
    if (steps.length === 0) {
      setErrorMessage("La secuencia necesita al menos un paso.");
      return;
    }

    const emptyBodyStepIdx = steps.findIndex(
      (s) => !s.template_body || s.template_body.trim().length === 0
    );
    if (emptyBodyStepIdx !== -1) {
      setActiveStepIndex(emptyBodyStepIdx);
      setErrorMessage(
        `Completá el mensaje del paso ${emptyBodyStepIdx + 1} antes de guardar.`
      );
      return;
    }

    const emptySubjectStepIdx = steps.findIndex(
      (s) =>
        s.channel === "email" &&
        (!s.template_subject || s.template_subject.trim().length === 0)
    );
    if (emptySubjectStepIdx !== -1) {
      setActiveStepIndex(emptySubjectStepIdx);
      setErrorMessage(
        `Completá el asunto del email en el paso ${
          emptySubjectStepIdx + 1
        } antes de guardar.`
      );
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const payload = {
        name: name.trim(),
        description: description.trim(),
        steps: steps.map((s, idx) => ({
          step_order: idx + 1,
          delay_days: Math.max(0, Number(s.delay_days) || 0),
          channel: s.channel,
          template_subject:
            s.channel === "email"
              ? s.template_subject?.trim() || undefined
              : s.template_subject?.trim() || "Conexión en LinkedIn",
          template_body: s.template_body.trim(),
          resource_id: s.resource_id || undefined,
        })),
      };

      const res = editingCadenceId
        ? await updateCadenceWithSteps(editingCadenceId, payload)
        : await createCadenceWithSteps(payload);

      if (res.success) {
        setForceDirty(false);
        setViewMode("list");
        onRefresh();
      } else {
        setErrorMessage(res.error || "No se pudo guardar la secuencia.");
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Error inesperado al guardar.";
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Preview computations
  const activeStep = steps[activeStepIndex] || steps[0];
  const editorCumulativeDays = useMemo(
    () => getCumulativeDays(steps),
    [steps]
  );
  const totalDurationDays =
    editorCumulativeDays[editorCumulativeDays.length - 1] || 0;

  const previewLead: TemplatePreviewLead = useMemo(() => {
    if (leads.length === 0) return SAMPLE_PREVIEW_LEAD;
    const match = leads.find((l) => l.id === selectedPreviewLeadId);
    return match || leads[0];
  }, [leads, selectedPreviewLeadId]);

  const previewLeadFullName = useMemo(() => {
    const full = [previewLead.first_name, previewLead.last_name]
      .filter(Boolean)
      .join(" ")
      .trim();
    return full || previewLead.email;
  }, [previewLead]);

  const activeStepResource = useMemo(() => {
    if (!activeStep?.resource_id) return null;
    return resources.find((r) => r.id === activeStep.resource_id) || null;
  }, [activeStep?.resource_id, resources]);

  const renderedPreview = useMemo(() => {
    if (!activeStep) {
      return {
        subject: "",
        text: "",
        html: "",
        unsubscribeUrl: "",
        resolvedVars: {
          firstName: "",
          companyName: "",
          resourceUrl: "",
          instagramHandle: "",
        },
      };
    }
    return renderEmailTemplateCore({
      subject: activeStep.template_subject || "",
      body: activeStep.template_body || "",
      lead: previewLead,
      resource: activeStepResource,
      includeUnsubscribeFooter: false,
    });
  }, [activeStep, previewLead, activeStepResource]);

  const previewSnippetText = useMemo(() => {
    const clean = renderedPreview.text || "";
    if (clean.length <= 290) return clean;
    return `${clean.slice(0, 290).trimEnd()}…`;
  }, [renderedPreview.text]);

  const validationItems = useMemo(() => {
    const items: Array<{ tone: "ok" | "warn"; text: string }> = [];

    const combinedTpl = `${activeStep?.template_subject || ""} ${
      activeStep?.template_body || ""
    }`;
    const usesFirstName = /\{\{\s*first_name\s*\}\}/i.test(combinedTpl);
    const usesCompany = /\{\{\s*company_name\s*\}\}/i.test(combinedTpl);
    const missingLeadField =
      (usesFirstName && !previewLead.first_name?.trim()) ||
      (usesCompany && !previewLead.company?.name?.trim());

    if (missingLeadField) {
      items.push({
        tone: "warn",
        text: "A este lead le falta nombre o agencia (se usa un saludo general)",
      });
    } else {
      items.push({
        tone: "ok",
        text: "Todos los datos del lead se completan",
      });
    }

    // Check resources across steps
    const stepMissingResourceIdx = steps.findIndex(
      (s) =>
        /\{\{\s*resource_url\s*\}\}/i.test(s.template_body || "") &&
        !s.resource_id
    );
    const stepWithResourceIdx = steps.findIndex((s) => Boolean(s.resource_id));

    if (stepMissingResourceIdx !== -1) {
      items.push({
        tone: "warn",
        text: `El paso ${
          stepMissingResourceIdx + 1
        } incluye «Enlace al recurso» pero no tiene recurso adjunto`,
      });
    } else if (stepWithResourceIdx !== -1) {
      items.push({
        tone: "ok",
        text: `Hay un recurso para el paso ${stepWithResourceIdx + 1}`,
      });
    }

    // Check empty messages or subjects across steps
    steps.forEach((s, idx) => {
      if (!s.template_body || s.template_body.trim().length === 0) {
        items.push({
          tone: "warn",
          text:
            s.channel === "linkedin_manual"
              ? `Al paso ${idx + 1} le falta el mensaje para LinkedIn`
              : `Al paso ${idx + 1} le falta el mensaje del email`,
        });
      } else if (
        s.channel === "email" &&
        (!s.template_subject || s.template_subject.trim().length === 0)
      ) {
        items.push({
          tone: "warn",
          text: `Al paso ${idx + 1} le falta el asunto del email`,
        });
      }
    });

    return items;
  }, [activeStep, previewLead, steps]);

  // Templates block (reused either below sequences, or above when cadences.length === 0)
  const templatesSection = (
    <section aria-labelledby="tp" className="flex flex-col gap-3">
      <div>
        <h2
          id="tp"
          className="font-display text-[20px] leading-[28px] font-semibold tracking-[-0.01em] text-ink"
        >
          Empezá desde una plantilla
        </h2>
        <p className="text-[14px] leading-[20px] text-ink-muted">
          Duplicá una secuencia ya armada para turismo receptivo y adaptala
          antes de guardar. No se envía nada hasta que la actives.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {PRESET_SEQUENCES.map((preset, idx) => (
          <Card
            key={preset.name}
            as="article"
            className="p-4 flex flex-col justify-between gap-3"
          >
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <Badge tone="info">{preset.badge}</Badge>
                <span className="text-[12px] leading-[16px] text-ink-muted">
                  <span className="tabular-nums">
                    {formatInt(preset.steps.length)}
                  </span>{" "}
                  {preset.steps.length === 1 ? "paso" : "pasos"}
                </span>
              </div>

              <div>
                <h3 className="font-display text-[16px] leading-[22px] font-semibold text-ink">
                  {preset.name}
                </h3>
                {preset.description && (
                  <p className="text-[13px] leading-[18px] text-ink-muted mt-1">
                    {preset.description}
                  </p>
                )}
              </div>

              <div className="text-[12px] leading-[16px] text-ink-muted">
                Pensada para: {preset.targetMarket}
              </div>
            </div>

            <Button
              variant="secondary"
              size="sm"
              className="self-start"
              onClick={() => handleUsePreset(idx)}
            >
              <Copy
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              Usar esta plantilla
            </Button>
          </Card>
        ))}
      </div>
    </section>
  );

  // =========================================================================
  // VISTA 2: EDITOR DE SECUENCIA A PÁGINA COMPLETA (3 COLUMNAS)
  // =========================================================================
  if (viewMode === "editor") {
    return (
      <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
        <header className="flex flex-col gap-3">
          <nav aria-label="Ruta" className="text-[13px] leading-[18px]">
            <Button
              variant="ghost"
              size="sm"
              className="-ml-3"
              onClick={handleAttemptCloseEditor}
            >
              <ChevronLeft
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              Secuencias
            </Button>
          </nav>

          <div className="flex flex-wrap gap-4 items-end justify-between">
            <div className="flex flex-col gap-1.5 min-w-0">
              <div className="type-overline text-ink-subtle">
                {editingCadenceId ? "Editar secuencia" : "Nueva secuencia"}
              </div>
              <h1 className="font-display text-[28px] leading-[34px] font-semibold tracking-[-0.02em] text-ink truncate max-w-[760px]">
                {name.trim() || "Nueva secuencia"}
              </h1>
            </div>

            <div className="flex flex-wrap gap-2 items-center">
              {isDirty && (
                <span className="text-[13px] leading-[18px] text-ink-muted mr-1">
                  Cambios sin guardar
                </span>
              )}
              <Button
                variant="secondary"
                size="lg"
                disabled={isSubmitting}
                onClick={handleAttemptCloseEditor}
              >
                Cancelar
              </Button>
              <Button
                variant="primary"
                size="lg"
                type="submit"
                form="sequence-editor-form"
                disabled={isSubmitting}
              >
                {isSubmitting && (
                  <Loader2
                    className="w-4 h-4 shrink-0 animate-spin"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                )}
                {isSubmitting ? "Guardando…" : "Guardar secuencia"}
              </Button>
            </div>
          </div>
        </header>

        {errorMessage && (
          <div
            role="alert"
            className="px-4 py-3 rounded-md bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-center gap-2"
          >
            <AlertTriangle
              className="w-4 h-4 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        <form
          id="sequence-editor-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-6"
        >
          {/* Datos generales */}
          <Card
            as="section"
            aria-label="Datos generales"
            className="px-6 py-5 grid grid-cols-1 md:grid-cols-2 gap-4"
          >
            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Nombre de la secuencia</span>
              <Field
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Calentamiento receptivo: operadores de EE. UU. y Reino Unido"
                className="font-normal"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>
                Para quién es{" "}
                <span className="font-normal text-ink-muted">(opcional)</span>
              </span>
              <Field
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ej: Operadores de lujo interesados en Patagonia, Mendoza y Atacama"
                className="font-normal"
              />
            </label>
          </Card>

          {/* Tres columnas: pasos, formulario del paso, vista previa en GlassPanel */}
          <div className="sequence-editor-grid">
            {/* Columna 1: Pasos */}
            <Card
              as="aside"
              aria-label="Pasos"
              className="p-4 flex flex-col gap-3 self-start"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-[16px] leading-[22px] font-semibold text-ink">
                  Pasos{" "}
                  <span className="tabular-nums text-ink-muted font-medium">
                    {formatInt(steps.length)}
                  </span>
                </h2>
                <span className="text-[12px] leading-[16px] text-ink-muted tabular-nums">
                  Duración total: {formatInt(totalDurationDays)}{" "}
                  {totalDurationDays === 1 ? "día" : "días"}
                </span>
              </div>

              <ol className="list-none flex flex-col gap-0 m-0 p-0">
                {steps.map((step, idx) => {
                  const isActive = idx === activeStepIndex;
                  const cumulativeDay = editorCumulativeDays[idx] ?? 0;
                  const nextStep = steps[idx + 1];

                  return (
                    <React.Fragment key={idx}>
                      <li>
                        <button
                          ref={(el) => {
                            stepButtonRefs.current[idx] = el;
                          }}
                          type="button"
                          aria-current={isActive ? "step" : undefined}
                          onClick={() => setActiveStepIndex(idx)}
                          onKeyDown={(e) => handleStepKeyDown(e, idx)}
                          className={cn(
                            "flex gap-3 items-start p-3 rounded-lg border text-left w-full cursor-pointer transition-colors duration-150",
                            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
                            isActive
                              ? "sequence-step-active"
                              : "border-border bg-surface hover:bg-surface-muted"
                          )}
                        >
                          <span
                            className={cn(
                              "w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0",
                              step.channel === "email"
                                ? "bg-brand text-on-brand border border-olive"
                                : "bg-surface text-ink border border-border-strong"
                            )}
                          >
                            {step.channel === "email" ? (
                              <Mail
                                className="w-4 h-4"
                                strokeWidth={1.9}
                                aria-hidden="true"
                              />
                            ) : (
                              <Linkedin
                                className="w-4 h-4"
                                strokeWidth={1.9}
                                aria-hidden="true"
                              />
                            )}
                          </span>

                          <span className="flex flex-col gap-0.5 min-w-0">
                            <span className="text-[12px] leading-[16px] text-ink-muted">
                              Paso{" "}
                              <span className="tabular-nums">
                                {formatInt(idx + 1)}
                              </span>{" "}
                              · Día{" "}
                              <span className="tabular-nums">
                                {formatInt(cumulativeDay)}
                              </span>{" "}
                              ·{" "}
                              {step.channel === "email" ? "Email" : "Tarea"}
                            </span>
                            <span className="text-[14px] leading-[20px] font-semibold text-ink truncate">
                              {getStepSidebarTitle(step)}
                            </span>
                          </span>
                        </button>
                      </li>

                      {nextStep && (
                        <li
                          aria-hidden="true"
                          className="flex items-center gap-2 py-1 pl-[17px] text-[12px] leading-[16px] text-ink-muted"
                        >
                          <span className="w-[2px] h-5 bg-border-strong opacity-60" />
                          <Clock
                            className="w-4 h-4 shrink-0"
                            strokeWidth={1.9}
                          />
                          <span>
                            Esperar{" "}
                            <span className="tabular-nums">
                              {formatInt(Math.max(0, Number(nextStep.delay_days) || 0))}
                            </span>{" "}
                            {Math.max(0, Number(nextStep.delay_days) || 0) === 1
                              ? "día"
                              : "días"}
                          </span>
                        </li>
                      )}
                    </React.Fragment>
                  );
                })}
              </ol>

              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={handleAddStep}
              >
                <Plus
                  className="w-4 h-4 shrink-0"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
                Agregar paso
              </Button>
            </Card>

            {/* Columna 2: Formulario del paso */}
            {activeStep && (
              <Card
                as="section"
                aria-label={`Editar paso ${activeStepIndex + 1}`}
                className="p-6 flex flex-col gap-5"
              >
                <div className="flex flex-wrap gap-3 items-center justify-between">
                  <h2 className="font-display text-[20px] leading-[28px] font-semibold text-ink">
                    Paso{" "}
                    <span className="tabular-nums">
                      {formatInt(activeStepIndex + 1)}
                    </span>
                  </h2>

                  {steps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveStep(activeStepIndex)}
                      className="inline-flex items-center justify-center gap-2 h-[var(--control-sm)] px-3 rounded-sm text-[13px] leading-[18px] font-semibold text-danger-fg hover:bg-danger-bg cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                    >
                      <Trash2
                        className="w-4 h-4 shrink-0"
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                      Quitar paso
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                  <div className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                    <span>Tipo de contacto</span>
                    <div
                      role="group"
                      aria-label="Tipo de contacto"
                      className="inline-flex items-center p-[3px] rounded-md bg-surface-muted gap-[2px] self-start"
                    >
                      <button
                        type="button"
                        aria-pressed={activeStep.channel === "email"}
                        onClick={() =>
                          handleUpdateCurrentStep("channel", "email")
                        }
                        className={cn(
                          "inline-flex items-center gap-1.5 h-[var(--control-sm)] px-3 rounded-sm text-[13px] leading-[18px] cursor-pointer whitespace-nowrap transition-[background-color,color,box-shadow] duration-150",
                          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
                          activeStep.channel === "email"
                            ? "bg-surface text-ink font-semibold shadow-xs"
                            : "bg-transparent text-ink-muted font-medium hover:text-ink"
                        )}
                      >
                        <Mail
                          className="w-4 h-4 shrink-0"
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                        Email automático
                      </button>

                      <button
                        type="button"
                        aria-pressed={activeStep.channel === "linkedin_manual"}
                        onClick={() =>
                          handleUpdateCurrentStep("channel", "linkedin_manual")
                        }
                        className={cn(
                          "inline-flex items-center gap-1.5 h-[var(--control-sm)] px-3 rounded-sm text-[13px] leading-[18px] cursor-pointer whitespace-nowrap transition-[background-color,color,box-shadow] duration-150",
                          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring",
                          activeStep.channel === "linkedin_manual"
                            ? "bg-surface text-ink font-semibold shadow-xs"
                            : "bg-transparent text-ink-muted font-medium hover:text-ink"
                        )}
                      >
                        <Linkedin
                          className="w-4 h-4 shrink-0"
                          strokeWidth={1.9}
                          aria-hidden="true"
                        />
                        Tarea de LinkedIn
                      </button>
                    </div>
                  </div>

                  <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                    <span>Esperar antes de este paso</span>
                    <div className="flex items-center gap-2">
                      <Field
                        type="number"
                        min={0}
                        value={activeStep.delay_days}
                        onChange={(e) => {
                          const parsed = parseInt(e.target.value, 10);
                          handleUpdateCurrentStep(
                            "delay_days",
                            Number.isNaN(parsed) ? 0 : Math.max(0, parsed)
                          );
                        }}
                        className="max-w-[88px] font-normal tabular-nums"
                      />
                      <span className="font-normal text-ink-muted">
                        días desde el paso anterior
                      </span>
                    </div>
                  </label>
                </div>

                {activeStep.channel === "email" && (
                  <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                    <span>Asunto del email</span>
                    <Field
                      type="text"
                      required
                      value={activeStep.template_subject || ""}
                      onChange={(e) =>
                        handleUpdateCurrentStep(
                          "template_subject",
                          e.target.value
                        )
                      }
                      placeholder="Ej: Quick question about {{company_name}} in South America"
                      className="font-normal"
                    />
                  </label>
                )}

                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap gap-2 items-center justify-between">
                    <span
                      id="step-message-label"
                      className="text-[13px] leading-[18px] font-semibold text-ink"
                    >
                      Mensaje
                    </span>

                    <div className="flex flex-wrap gap-1.5 items-center">
                      <span className="text-[12px] leading-[16px] text-ink-muted">
                        Insertar dato del lead:
                      </span>
                      {INSERTABLE_VARIABLES.map((v) => (
                        <button
                          key={v.token}
                          type="button"
                          onClick={() => handleInsertVariableAtCursor(v.token)}
                          className="inline-flex items-center h-[28px] px-2.5 rounded-sm border border-border-strong bg-surface hover:bg-brand-soft text-[12px] leading-[16px] font-semibold text-ink cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                          {v.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <textarea
                    ref={textareaRef}
                    aria-labelledby="step-message-label"
                    rows={11}
                    value={activeStep.template_body}
                    onChange={(e) =>
                      handleUpdateCurrentStep("template_body", e.target.value)
                    }
                    placeholder={
                      activeStep.channel === "email"
                        ? "Escribí un mensaje conversacional 1 a 1…"
                        : "Describí el mensaje o acción que vas a hacer en LinkedIn…"
                    }
                    className="w-full p-3 border border-border-strong rounded-md bg-surface text-ink placeholder:text-ink-subtle text-[14px] leading-[22px] resize-y focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                  />
                </div>

                <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
                  <span>
                    Recurso adjunto{" "}
                    <span className="font-normal text-ink-muted">
                      (opcional) se inserta donde pongas «Enlace al recurso»
                    </span>
                  </span>
                  <Select
                    value={activeStep.resource_id || ""}
                    onChange={(e) =>
                      handleUpdateCurrentStep(
                        "resource_id",
                        e.target.value || undefined
                      )
                    }
                    className="font-normal"
                  >
                    <option value="">Sin recurso</option>
                    {resources.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} ({r.category})
                      </option>
                    ))}
                  </Select>
                </label>
              </Card>
            )}

            {/* Columna 3: Vista previa (único GlassPanel de la vista) */}
            <GlassPanel
              as="aside"
              variant="light"
              radius="xl"
              aria-label="Vista previa"
              className="p-5 flex flex-col gap-4 self-start"
            >
              <div className="flex flex-col gap-1">
                <div className="type-overline text-ink-subtle">Vista previa</div>
                <h2 className="font-display text-[16px] leading-[22px] font-semibold text-ink mt-0.5">
                  Así lo ve {previewLeadFullName}
                </h2>
                <p className="text-[12px] leading-[16px] text-ink-muted">
                  {leads.length > 0
                    ? "Con datos de un lead real. Cambiá de lead para probar otros."
                    : "Con datos de ejemplo porque todavía no hay leads cargados."}
                </p>

                {leads.length > 1 && (
                  <div className="mt-2">
                    <Select
                      controlSize="sm"
                      aria-label="Cambiar lead de prueba"
                      value={previewLead.id}
                      onChange={(e) => setSelectedPreviewLeadId(e.target.value)}
                    >
                      {leads.slice(0, 50).map((l) => {
                        const labelName =
                          [l.first_name, l.last_name]
                            .filter(Boolean)
                            .join(" ")
                            .trim() || l.email;
                        return (
                          <option key={l.id} value={l.id}>
                            {labelName}
                            {l.company?.name ? ` · ${l.company.name}` : ""}
                          </option>
                        );
                      })}
                    </Select>
                  </div>
                )}
              </div>

              <div className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-2.5">
                {activeStep?.channel === "email" ? (
                  <>
                    <div className="text-[12px] leading-[16px] text-ink-muted">
                      Asunto
                    </div>
                    <div className="text-[14px] leading-[20px] font-bold text-ink break-words">
                      {renderedPreview.subject || "Sin asunto"}
                    </div>
                    <hr className="border-0 border-t border-border" />
                  </>
                ) : (
                  <>
                    <div className="text-[12px] leading-[16px] text-ink-muted">
                      Tarea en LinkedIn
                    </div>
                    <hr className="border-0 border-t border-border" />
                  </>
                )}

                <div className="text-[13px] leading-[20px] text-ink whitespace-pre-line break-words">
                  {previewSnippetText ? (
                    renderTextWithHighlightedVars(previewSnippetText, [
                      renderedPreview.resolvedVars.companyName,
                      renderedPreview.resolvedVars.resourceUrl,
                    ])
                  ) : (
                    <span className="text-ink-subtle">
                      Escribí un mensaje para previsualizar cómo se completa con
                      los datos del lead.
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                {validationItems.map((item, idx) => (
                  <div
                    key={idx}
                    className={cn(
                      "flex items-start gap-1.5 text-[12px] leading-[16px]",
                      item.tone === "warn" ? "text-warning-fg" : "text-ink-muted"
                    )}
                  >
                    {item.tone === "warn" ? (
                      <AlertTriangle
                        className="w-4 h-4 shrink-0 mt-0.5 text-warning-fg"
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                    ) : (
                      <Check
                        className="w-4 h-4 shrink-0 mt-0.5 text-ink-muted"
                        strokeWidth={1.9}
                        aria-hidden="true"
                      />
                    )}
                    <span>{item.text}</span>
                  </div>
                ))}
              </div>

              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                onClick={() => setIsFullPreviewOpen(true)}
              >
                {activeStep?.channel === "email"
                  ? "Ver el email completo"
                  : "Ver la tarea completa"}
              </Button>
            </GlassPanel>
          </div>
        </form>

        {/* Modal: Vista previa del email/tarea completa */}
        {isFullPreviewOpen && activeStep && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="full-preview-title"
            className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
          >
            <Card
              as="div"
              className="w-full max-w-2xl rounded-xl shadow-lg p-6 flex flex-col gap-4 max-h-[90vh]"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-border shrink-0">
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <Badge tone="brand-soft">
                      Paso {formatInt(activeStepIndex + 1)}
                    </Badge>
                    <span className="text-[12px] leading-[16px] text-ink-muted">
                      {activeStep.channel === "email"
                        ? "Email automático"
                        : "Tarea de LinkedIn"}{" "}
                      · {previewLeadFullName}
                    </span>
                  </div>
                  {activeStep.channel === "email" && (
                    <h3
                      id="full-preview-title"
                      className="font-display text-[18px] leading-[24px] font-semibold text-ink break-words"
                    >
                      {renderedPreview.subject || "Sin asunto"}
                    </h3>
                  )}
                  {activeStep.channel === "linkedin_manual" && (
                    <h3
                      id="full-preview-title"
                      className="font-display text-[18px] leading-[24px] font-semibold text-ink"
                    >
                      {getStepSidebarTitle(activeStep)}
                    </h3>
                  )}
                </div>

                <button
                  type="button"
                  aria-label="Cerrar vista previa"
                  onClick={() => setIsFullPreviewOpen(false)}
                  className="w-8 h-8 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                  <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto bg-surface-muted rounded-lg p-4 border border-border">
                <div className="bg-surface rounded-md p-5 border border-border text-[14px] leading-[22px] text-ink whitespace-pre-line break-words">
                  {renderedPreview.text ? (
                    renderTextWithHighlightedVars(renderedPreview.text, [
                      renderedPreview.resolvedVars.companyName,
                      renderedPreview.resolvedVars.resourceUrl,
                    ])
                  ) : (
                    <span className="text-ink-subtle">Sin contenido.</span>
                  )}
                </div>
              </div>

              <div className="flex justify-end shrink-0">
                <Button
                  variant="secondary"
                  onClick={() => setIsFullPreviewOpen(false)}
                >
                  Cerrar
                </Button>
              </div>
            </Card>
          </div>
        )}

        {/* Modal: Confirmar descarte de cambios sin guardar */}
        {isDiscardConfirmOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="discard-changes-title"
            className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
          >
            <Card
              as="div"
              className="w-full max-w-md rounded-xl shadow-lg p-6 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <h3
                  id="discard-changes-title"
                  className="font-display text-[20px] leading-[28px] font-semibold text-ink"
                >
                  Tenés cambios sin guardar
                </h3>
                <button
                  type="button"
                  aria-label="Cerrar ventana"
                  onClick={() => setIsDiscardConfirmOpen(false)}
                  className="w-8 h-8 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                  <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
                </button>
              </div>

              <p className="text-[14px] leading-[20px] text-ink-muted">
                Si volvés al listado ahora, vas a perder los cambios que hiciste
                en esta secuencia.
              </p>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  onClick={() => setIsDiscardConfirmOpen(false)}
                >
                  Seguir editando
                </Button>
                <button
                  type="button"
                  onClick={handleConfirmDiscard}
                  className="inline-flex items-center justify-center gap-2 h-[var(--control-md)] px-[18px] rounded-md text-[14px] leading-[20px] font-semibold bg-danger-bg text-danger-fg border border-transparent hover:opacity-90 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                >
                  Descartar cambios
                </button>
              </div>
            </Card>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // VISTA 1: LISTADO DE SECUENCIAS
  // =========================================================================
  return (
    <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
      {/* Encabezado */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5 max-w-[680px]">
          <div className="type-overline text-ink-subtle">Prospección</div>
          <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
            Secuencias
          </h1>
          <p className="text-[14px] leading-[20px] text-ink-muted">
            Cada secuencia es el recorrido de contactos que sigue una agencia:
            emails que se envían solos y tareas de LinkedIn que hacés vos.
          </p>
        </div>

        <Button variant="primary" size="lg" onClick={handleOpenCreate}>
          <Plus
            className="w-4 h-4 shrink-0"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          Nueva secuencia
        </Button>
      </header>

      {listFeedbackError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-md bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-center gap-2"
        >
          <AlertTriangle
            className="w-4 h-4 shrink-0"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span>{listFeedbackError}</span>
        </div>
      )}

      {cadences.length === 0 ? (
        <>
          {/* Si aún no hay secuencias, las plantillas pasan arriba como primera sección */}
          {templatesSection}

          <Card className="px-6 py-10 text-center flex flex-col items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-brand-soft text-brand-ink flex items-center justify-center">
              <Workflow className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
            </div>
            <h2 className="font-display text-[18px] leading-[24px] font-semibold text-ink">
              Todavía no creaste ninguna secuencia
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted max-w-md">
              Elegí una de las plantillas de arriba para adaptarla a tu mercado
              o armá una secuencia desde cero.
            </p>
            <Button variant="primary" onClick={handleOpenCreate}>
              <Plus
                className="w-4 h-4 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              Nueva secuencia
            </Button>
          </Card>
        </>
      ) : (
        <>
          {/* Barra de filtros */}
          <section
            aria-label="Filtros"
            className="flex flex-wrap gap-3 items-center justify-between"
          >
            <SegmentedControl<StatusFilter>
              ariaLabel="Estado"
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: "all", label: "Todas", count: cadences.length },
                { value: "active", label: "Activas", count: activeCount },
                { value: "paused", label: "Pausadas", count: pausedCount },
              ]}
            />

            <label className="relative block flex-initial w-full sm:w-[320px]">
              <span className="sr-only">Buscar secuencias</span>
              <Search
                className="w-4 h-4 absolute left-3 top-3 text-ink-subtle pointer-events-none"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <Field
                type="search"
                placeholder="Buscar por nombre"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </label>
          </section>

          {/* Tarjetas de secuencias */}
          {filteredCadences.length === 0 ? (
            <Card className="px-6 py-10 text-center flex flex-col items-center gap-2">
              <p className="text-[14px] leading-[20px] font-semibold text-ink">
                No encontramos secuencias con ese filtro
              </p>
              <p className="text-[13px] leading-[18px] text-ink-muted">
                Probá buscando con otro término o cambiando el estado.
              </p>
            </Card>
          ) : (
            <div className="flex flex-col gap-4">
              {filteredCadences.map((cadence) => {
                const sortedSteps = [...(cadence.steps || [])].sort(
                  (a, b) => a.step_order - b.step_order
                );
                const cumulativeDays = getCumulativeDays(sortedSteps);
                const metrics = enrollmentStats[cadence.id] || {
                  enrolled: 0,
                  inProgress: 0,
                  replied: 0,
                };
                const isMenuOpen = openMenuId === cadence.id;
                const isBusy = busyCadenceId === cadence.id;

                return (
                  <Card
                    key={cadence.id}
                    as="article"
                    aria-label={cadence.name}
                    className="px-6 py-5 flex flex-col gap-5"
                  >
                    <header className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex flex-col gap-1 flex-[1_1_360px]">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h2 className="font-display text-[18px] leading-[24px] font-semibold text-ink">
                            {cadence.name}
                          </h2>
                          {cadence.is_active ? (
                            <Badge tone="success">
                              <Check
                                className="w-3.5 h-3.5 shrink-0"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                              Activa
                            </Badge>
                          ) : (
                            <Badge tone="neutral">Pausada</Badge>
                          )}
                        </div>

                        {cadence.description && (
                          <p className="text-[14px] leading-[20px] text-ink-muted">
                            {cadence.description}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleOpenEdit(cadence)}
                        >
                          Editar secuencia
                        </Button>

                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={isBusy}
                          onClick={() =>
                            handleToggle(cadence.id, cadence.is_active)
                          }
                        >
                          {cadence.is_active ? "Pausar" : "Activar"}
                        </Button>

                        <div className="relative" data-sequence-menu>
                          <button
                            type="button"
                            aria-label="Más acciones: duplicar o eliminar"
                            aria-expanded={isMenuOpen}
                            disabled={isBusy}
                            onClick={() =>
                              setOpenMenuId((prev) =>
                                prev === cadence.id ? null : cadence.id
                              )
                            }
                            className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring disabled:opacity-45"
                          >
                            <MoreVertical
                              className="w-4 h-4"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                          </button>

                          {isMenuOpen && (
                            <Card
                              as="div"
                              role="menu"
                              className="absolute right-0 top-full mt-1 z-30 min-w-[196px] p-1.5 rounded-md shadow-md flex flex-col gap-0.5"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => handleDuplicate(cadence)}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-sm text-left text-[13px] leading-[18px] font-medium text-ink hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                              >
                                <Copy
                                  className="w-4 h-4 shrink-0 text-ink-muted"
                                  strokeWidth={1.9}
                                  aria-hidden="true"
                                />
                                Duplicar secuencia
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setCadenceToDelete(cadence);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-sm text-left text-[13px] leading-[18px] font-medium text-danger-fg hover:bg-danger-bg cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                              >
                                <Trash2
                                  className="w-4 h-4 shrink-0"
                                  strokeWidth={1.9}
                                  aria-hidden="true"
                                />
                                Eliminar secuencia
                              </button>
                            </Card>
                          )}
                        </div>
                      </div>
                    </header>

                    <div className="flex flex-wrap gap-6 items-center justify-between">
                      {/* Recorrido visual de pasos */}
                      <div className="flex-[1_1_520px] min-w-0">
                        {sortedSteps.length === 0 ? (
                          <p className="text-[13px] leading-[18px] text-ink-muted">
                            Esta secuencia todavía no tiene pasos configurados.
                          </p>
                        ) : (
                          <div
                            role="list"
                            aria-label="Pasos de la secuencia"
                            className="flex items-start overflow-x-auto py-1"
                          >
                            {sortedSteps.map((step, idx) => {
                              const day = cumulativeDays[idx] ?? 0;
                              const roleLabel = getStepJourneyRole(
                                step.channel,
                                idx,
                                sortedSteps.length
                              );

                              return (
                                <React.Fragment key={step.id || idx}>
                                  <div
                                    role="listitem"
                                    className="flex flex-col items-center gap-1.5 w-[112px] shrink-0"
                                  >
                                    <span
                                      className={cn(
                                        "w-10 h-10 rounded-full inline-flex items-center justify-center shrink-0",
                                        step.channel === "email"
                                          ? "bg-brand text-on-brand border border-olive"
                                          : "bg-surface text-ink border border-border-strong"
                                      )}
                                    >
                                      {step.channel === "email" ? (
                                        <Mail
                                          className="w-4 h-4"
                                          strokeWidth={1.9}
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        <Linkedin
                                          className="w-4 h-4"
                                          strokeWidth={1.9}
                                          aria-hidden="true"
                                        />
                                      )}
                                    </span>

                                    <div className="text-center">
                                      <div className="text-[13px] leading-[18px] font-bold text-ink tabular-nums">
                                        Día {formatInt(day)}
                                      </div>
                                      <div className="text-[12px] leading-[16px] text-ink-muted">
                                        {step.channel === "email"
                                          ? "Email"
                                          : "LinkedIn"}
                                      </div>
                                      <div className="text-[12px] leading-[16px] text-ink-muted">
                                        {roleLabel}
                                      </div>
                                    </div>
                                  </div>

                                  {idx < sortedSteps.length - 1 && (
                                    <div
                                      aria-hidden="true"
                                      className="flex-[1_1_24px] min-w-[24px] h-[2px] bg-border-strong opacity-60 mt-[19px]"
                                    />
                                  )}
                                </React.Fragment>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Cifras reales de cadence_enrollments */}
                      <div className="flex gap-6 pl-6 border-l border-border">
                        <div className="flex flex-col gap-0.5 min-w-[92px]">
                          <span className="font-display tabular-nums text-[24px] leading-[28px] font-semibold text-ink">
                            {formatInt(metrics.enrolled)}
                          </span>
                          <span className="text-[12px] leading-[16px] text-ink-muted">
                            Inscriptos
                          </span>
                        </div>

                        <div className="flex flex-col gap-0.5 min-w-[92px]">
                          <span className="font-display tabular-nums text-[24px] leading-[28px] font-semibold text-ink">
                            {formatInt(metrics.inProgress)}
                          </span>
                          <span className="text-[12px] leading-[16px] text-ink-muted">
                            En curso
                          </span>
                        </div>

                        <div className="flex flex-col gap-0.5 min-w-[92px]">
                          <span className="font-display tabular-nums text-[24px] leading-[28px] font-semibold text-ink">
                            {formatInt(metrics.replied)}
                          </span>
                          <span className="text-[12px] leading-[16px] text-ink-muted">
                            Respondieron
                          </span>
                        </div>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}

          {/* Bloque de plantillas debajo de las secuencias creadas */}
          {templatesSection}
        </>
      )}

      {/* Modal: Confirmación antes de eliminar secuencia */}
      {cadenceToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-sequence-title"
          className="fixed inset-0 z-50 flex items-center justify-center modal-backdrop p-4"
        >
          <Card
            as="div"
            className="w-full max-w-md rounded-xl shadow-lg p-6 flex flex-col gap-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3
                id="delete-sequence-title"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Eliminar secuencia
              </h3>
              <button
                type="button"
                aria-label="Cerrar ventana"
                disabled={isDeleting}
                onClick={() => setCadenceToDelete(null)}
                className="w-8 h-8 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </div>

            <p className="text-[14px] leading-[20px] text-ink-muted">
              Vas a eliminar{" "}
              <strong className="font-semibold text-ink">
                {cadenceToDelete.name}
              </strong>{" "}
              y todos sus pasos. Esta acción no se puede deshacer.
            </p>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="secondary"
                disabled={isDeleting}
                onClick={() => setCadenceToDelete(null)}
              >
                Cancelar
              </Button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center justify-center gap-2 h-[var(--control-md)] px-[18px] rounded-md text-[14px] leading-[20px] font-semibold bg-danger-bg text-danger-fg border border-transparent hover:opacity-90 cursor-pointer disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                {isDeleting ? "Eliminando…" : "Eliminar secuencia"}
              </button>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
