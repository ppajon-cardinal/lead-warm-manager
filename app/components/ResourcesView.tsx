"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { type Cadence, type Resource } from "@/types/database";
import { createResource, deleteResource } from "@/app/actions/resources";
import { getResourceSequenceCounts } from "@/app/actions/resource-stats";
import { cn } from "@/lib/utils";
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Folder,
  Loader2,
  MoreVertical,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Field,
  ModalDialog,
  Select,
} from "@/app/components/ui";

export interface ResourcesViewProps {
  resources: Resource[];
  onRefresh: () => void;
  cadences?: Cadence[];
  initialSequenceCounts?: Record<string, number>;
}

const CATEGORIES = [
  "Itinerarios",
  "Aventura",
  "Lujo",
  "Gastronomía y vino",
  "Corporativo / MICE",
  "Tarifario confidencial",
];

function normalizeCategoryLabel(raw: string | null | undefined): string {
  const clean = (raw || "").trim();
  if (!clean) return "Itinerarios";
  const lower = clean.toLowerCase();
  if (lower === "gastronomía & vino" || lower === "gastronomia & vino") {
    return "Gastronomía y vino";
  }
  if (lower === "tarifario confidencial") {
    return "Tarifario confidencial";
  }
  if (lower === "corporativo / mice") {
    return "Corporativo / MICE";
  }
  const match = CATEGORIES.find((c) => c.toLowerCase() === lower);
  return match || clean;
}

function fmtIntAr(val: number): string {
  return val.toLocaleString("es-AR");
}

function extractDomain(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return urlStr.replace(/^https?:\/\/(www\.)?/i, "").split("/")[0] || urlStr;
  }
}

function formatAddedDateAr(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return "";
  const day = dt.getDate();
  const month = dt
    .toLocaleDateString("es-AR", { month: "short" })
    .replace(".", "");
  const currentYear = new Date().getFullYear();
  return dt.getFullYear() === currentYear
    ? `Agregado el ${day} ${month}`
    : `Agregado el ${day} ${month} ${dt.getFullYear()}`;
}

export function ResourcesView({
  resources,
  onRefresh,
  cadences,
  initialSequenceCounts,
}: ResourcesViewProps) {
  // Filtros
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);

  // Uso en secuencias por resource_id
  const [fetchedUsageCounts, setFetchedUsageCounts] = useState<
    Record<string, number>
  >(initialSequenceCounts || {});

  useEffect(() => {
    if (initialSequenceCounts || cadences) return;
    let cancelled = false;
    getResourceSequenceCounts().then((data) => {
      if (!cancelled) {
        setFetchedUsageCounts(data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [resources, cadences, initialSequenceCounts]);

  const usageCounts = useMemo(() => {
    if (initialSequenceCounts) return initialSequenceCounts;
    if (cadences) {
      const setsByResource = new Map<string, Set<string>>();
      for (const cad of cadences) {
        for (const step of cad.steps || []) {
          if (step.resource_id) {
            const set = setsByResource.get(step.resource_id) || new Set();
            set.add(cad.id);
            setsByResource.set(step.resource_id, set);
          }
        }
      }
      const counts: Record<string, number> = {};
      setsByResource.forEach((set, resId) => {
        counts[resId] = set.size;
      });
      return counts;
    }
    return fetchedUsageCounts;
  }, [cadences, fetchedUsageCounts, initialSequenceCounts]);

  // Cerrar menú "Más acciones" al hacer clic afuera o tocar Escape
  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-resource-menu]")) {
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

  // Modal: Añadir recurso
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [resourceUrl, setResourceUrl] = useState("");
  const [description, setDescription] = useState("");
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Modal: Confirmar eliminación
  const [resourceToDelete, setResourceToDelete] = useState<Resource | null>(
    null
  );
  const [isDeleting, setIsDeleting] = useState(false);

  const categoryChipOptions = useMemo(() => {
    const extraCategories = new Set<string>();
    resources.forEach((r) => {
      const norm = normalizeCategoryLabel(r.category);
      if (!CATEGORIES.includes(norm)) {
        extraCategories.add(norm);
      }
    });
    return [...CATEGORIES, ...Array.from(extraCategories)];
  }, [resources]);

  const filteredResources = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return resources.filter((res) => {
      const normCat = normalizeCategoryLabel(res.category);
      if (categoryFilter !== "all" && normCat !== categoryFilter) {
        return false;
      }
      if (q) {
        const hay = `${res.title} ${res.description || ""} ${normCat} ${
          res.resource_url
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [resources, categoryFilter, searchQuery]);

  const handleOpenCreateModal = () => {
    setErrorMessage(null);
    setIsModalOpen(true);
  };

  const handleCopyUrl = async (res: Resource) => {
    try {
      await navigator.clipboard.writeText(res.resource_url);
      setCopiedId(res.id);
      setTimeout(
        () => setCopiedId((prev) => (prev === res.id ? null : prev)),
        2000
      );
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !resourceUrl.trim()) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await createResource({
        title: title.trim(),
        category,
        resource_url: resourceUrl.trim(),
        description: description.trim() || undefined,
      });

      if (res.success) {
        setTitle("");
        setResourceUrl("");
        setDescription("");
        setCategory(CATEGORIES[0]);
        setIsModalOpen(false);
        onRefresh();
      } else {
        setErrorMessage(res.error || "No se pudo guardar el recurso.");
      }
    } catch (err: unknown) {
      setErrorMessage(
        err instanceof Error ? err.message : "Error al guardar el recurso."
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!resourceToDelete) return;
    setIsDeleting(true);
    setListError(null);
    try {
      const res = await deleteResource(resourceToDelete.id);
      if (res && "success" in res && !res.success) {
        setListError(res.error || "No se pudo eliminar el recurso.");
      } else {
        setResourceToDelete(null);
        onRefresh();
      }
    } finally {
      setIsDeleting(false);
    }
  };

  const deleteTargetUsageCount = resourceToDelete
    ? usageCounts[resourceToDelete.id] || 0
    : 0;

  return (
    <div className="max-w-[1320px] mx-auto flex flex-col gap-6">
      {/* Encabezado */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1.5 max-w-[720px]">
          <div className="type-overline text-ink-subtle">Automatización</div>
          <h1 className="font-display text-[32px] leading-[38px] font-semibold tracking-[-0.025em] text-ink">
            Recursos
          </h1>
          <p className="text-[14px] leading-[20px] text-ink-muted">
            Itinerarios, guías y tarifarios que podés enviar dentro de una
            secuencia.
          </p>
        </div>

        <Button variant="primary" size="lg" onClick={handleOpenCreateModal}>
          <Plus
            className="w-4 h-4 shrink-0"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          Añadir recurso
        </Button>
      </header>

      {listError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-md bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-center gap-2"
        >
          <AlertTriangle
            className="w-4 h-4 shrink-0"
            strokeWidth={1.9}
            aria-hidden="true"
          />
          <span>{listError}</span>
        </div>
      )}

      {resources.length === 0 ? (
        /* Estado vacío */
        <Card className="px-6 py-12 text-center flex flex-col items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-brand-soft text-brand-ink border border-olive flex items-center justify-center">
            <Folder className="w-5 h-5" strokeWidth={1.9} aria-hidden="true" />
          </div>
          <h2 className="font-display text-[18px] leading-[24px] font-semibold text-ink">
            Todavía no cargaste recursos
          </h2>
          <p className="text-[14px] leading-[20px] text-ink-muted max-w-md">
            Sumá tu primer itinerario, guía o tarifario en PDF o web para
            insertarlo en los pasos de tus secuencias.
          </p>
          <Button variant="primary" onClick={handleOpenCreateModal}>
            <Plus
              className="w-4 h-4 shrink-0"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            Añadir recurso
          </Button>
        </Card>
      ) : (
        <>
          {/* Chips de categoría con conteo + búsqueda */}
          <section
            aria-label="Filtros"
            className="flex flex-wrap gap-3 items-center justify-between"
          >
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={categoryFilter === "all"}
                onClick={() => setCategoryFilter("all")}
                className={cn(
                  "stage-chip",
                  categoryFilter === "all" && "stage-chip-active"
                )}
              >
                <span>Todos</span>
                <span className="tabular-nums text-ink-muted font-medium">
                  {fmtIntAr(resources.length)}
                </span>
              </button>

              {categoryChipOptions.map((cat) => {
                const count = resources.filter(
                  (r) => normalizeCategoryLabel(r.category) === cat
                ).length;
                const isActive = categoryFilter === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setCategoryFilter(cat)}
                    className={cn("stage-chip", isActive && "stage-chip-active")}
                  >
                    <span>{cat}</span>
                    <span className="tabular-nums text-ink-muted font-medium">
                      {fmtIntAr(count)}
                    </span>
                  </button>
                );
              })}
            </div>

            <label className="relative block flex-initial w-full sm:w-[320px]">
              <span className="sr-only">Buscar recursos</span>
              <Search
                className="w-4 h-4 absolute left-3 top-3 text-ink-subtle pointer-events-none"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              <Field
                type="search"
                placeholder="Buscar por título o descripción"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </label>
          </section>

          {/* Grilla de tarjetas de recursos */}
          {filteredResources.length === 0 ? (
            <Card className="px-6 py-10 text-center flex flex-col items-center gap-2">
              <p className="text-[14px] leading-[20px] font-semibold text-ink">
                No encontramos recursos con ese filtro
              </p>
              <p className="text-[13px] leading-[18px] text-ink-muted">
                Probá cambiando de categoría o buscando con otras palabras.
              </p>
            </Card>
          ) : (
            <section aria-label="Recursos" className="resources-grid">
              {filteredResources.map((res) => {
                const normCat = normalizeCategoryLabel(res.category);
                const usedCount = usageCounts[res.id] || 0;
                const isMenuOpen = openMenuId === res.id;
                const isCopied = copiedId === res.id;

                return (
                  <Card
                    key={res.id}
                    as="article"
                    aria-label={res.title}
                    className="p-5 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow duration-150"
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone="brand-soft">{normCat}</Badge>

                        <div className="relative" data-resource-menu>
                          <button
                            type="button"
                            aria-label={`Más acciones de ${res.title}`}
                            aria-expanded={isMenuOpen}
                            onClick={() =>
                              setOpenMenuId((prev) =>
                                prev === res.id ? null : res.id
                              )
                            }
                            className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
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
                              className="absolute right-0 top-full mt-1 z-30 min-w-[184px] p-1.5 rounded-md shadow-md flex flex-col gap-0.5"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  handleCopyUrl(res);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-sm text-left text-[13px] leading-[18px] font-medium text-ink hover:bg-surface-muted cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                              >
                                <Copy
                                  className="w-4 h-4 shrink-0 text-ink-muted"
                                  strokeWidth={1.9}
                                  aria-hidden="true"
                                />
                                Copiar enlace
                              </button>

                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setResourceToDelete(res);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 rounded-sm text-left text-[13px] leading-[18px] font-medium text-danger-fg hover:bg-danger-bg cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                              >
                                <Trash2
                                  className="w-4 h-4 shrink-0"
                                  strokeWidth={1.9}
                                  aria-hidden="true"
                                />
                                Eliminar recurso
                              </button>
                            </Card>
                          )}
                        </div>
                      </div>

                      <div>
                        <h3 className="font-display text-[16px] leading-[22px] font-semibold text-ink">
                          {res.title}
                        </h3>
                        {res.description && (
                          <p className="text-[13px] leading-[18px] text-ink-muted mt-1 line-clamp-2">
                            {res.description}
                          </p>
                        )}
                      </div>

                      <div>
                        {usedCount > 0 ? (
                          <Badge tone="info">
                            <Activity
                              className="w-3.5 h-3.5 shrink-0"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                            <span>
                              Usado en{" "}
                              <span className="tabular-nums">
                                {fmtIntAr(usedCount)}
                              </span>{" "}
                              {usedCount === 1 ? "secuencia" : "secuencias"}
                            </span>
                          </Badge>
                        ) : (
                          <Badge tone="neutral">Sin usar</Badge>
                        )}
                      </div>
                    </div>

                    <footer className="flex items-center justify-between gap-2 pt-3.5 border-t border-border">
                      <div className="min-w-0">
                        <div className="text-[12px] leading-[16px] text-ink-muted truncate">
                          {extractDomain(res.resource_url)}
                        </div>
                        <div className="text-[12px] leading-[16px] text-ink-subtle">
                          {formatAddedDateAr(res.created_at)}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={
                            isCopied ? "Enlace copiado" : "Copiar enlace"
                          }
                          title={isCopied ? "Enlace copiado" : "Copiar enlace"}
                          onClick={() => handleCopyUrl(res)}
                          className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                          {isCopied ? (
                            <Check
                              className="w-4 h-4 text-brand-ink"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                          ) : (
                            <Copy
                              className="w-4 h-4"
                              strokeWidth={1.9}
                              aria-hidden="true"
                            />
                          )}
                        </button>

                        <a
                          href={res.resource_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center justify-center gap-2 h-[var(--control-sm)] px-3 rounded-sm text-[13px] leading-[18px] font-semibold bg-surface text-ink border border-border-strong shadow-xs hover:bg-surface-muted whitespace-nowrap transition-[background-color,box-shadow] duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
                        >
                          <span>Abrir</span>
                          <ExternalLink
                            className="w-3.5 h-3.5 shrink-0"
                            strokeWidth={1.9}
                            aria-hidden="true"
                          />
                        </a>
                      </div>
                    </footer>
                  </Card>
                );
              })}
            </section>
          )}
        </>
      )}

      {/* Modal: Añadir recurso */}
      <ModalDialog
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        ariaLabelledBy="add-resource-modal-title"
        initialFocusRef={titleInputRef}
        disabledClose={isSubmitting}
        maxWidthClassName="max-w-[560px]"
      >
        <header className="flex items-start justify-between gap-4">
          <div>
            <h2
              id="add-resource-modal-title"
              className="font-display text-[22px] leading-[28px] font-semibold text-ink"
            >
              Añadir recurso
            </h2>
            <p className="text-[14px] leading-[20px] text-ink-muted mt-1">
              Quedará disponible para usarlo en cualquier paso de una secuencia.
            </p>
          </div>
          <button
            type="button"
            aria-label="Cerrar"
            disabled={isSubmitting}
            onClick={() => setIsModalOpen(false)}
            className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
          >
            <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
          </button>
        </header>

        {errorMessage && (
          <div
            role="alert"
            className="px-3.5 py-2.5 rounded-sm bg-danger-bg text-danger-fg text-[13px] leading-[18px] flex items-start gap-2"
          >
            <AlertTriangle
              className="w-4 h-4 shrink-0 mt-0.5"
              strokeWidth={1.9}
              aria-hidden="true"
            />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Título del recurso</span>
            <Field
              ref={titleInputRef}
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej. Itinerario Patagonia y Glaciares, 10 días"
              className="font-normal"
            />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Categoría</span>
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="font-normal"
              >
                {CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </Select>
            </label>

            <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
              <span>Enlace al archivo</span>
              <Field
                type="url"
                required
                value={resourceUrl}
                onChange={(e) => setResourceUrl(e.target.value)}
                placeholder="https://"
                className="font-normal"
              />
            </label>
          </div>

          <p className="text-[12px] leading-[16px] text-ink-muted -mt-2">
            Pegá un enlace de PDF, Drive o web. Comprobá que abra sin iniciar
            sesión: es el que va a recibir el lead.
          </p>

          <label className="flex flex-col gap-1.5 text-[13px] leading-[18px] font-semibold text-ink">
            <span>Descripción corta</span>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Qué incluye y cuándo conviene enviarlo."
              className="w-full px-3 py-2.5 border border-border-strong rounded-md bg-surface text-ink placeholder:text-ink-subtle font-normal text-[14px] leading-[20px] resize-y focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            />
            <span className="font-normal text-[12px] leading-[16px] text-ink-muted">
              Es para tu equipo: no se muestra al lead.
            </span>
          </label>

          <footer className="flex justify-end gap-2 pt-1">
            <Button
              variant="secondary"
              size="lg"
              disabled={isSubmitting}
              onClick={() => setIsModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              variant="primary"
              size="lg"
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting && (
                <Loader2
                  className="w-4 h-4 shrink-0 animate-spin"
                  strokeWidth={1.9}
                  aria-hidden="true"
                />
              )}
              {isSubmitting ? "Guardando…" : "Guardar recurso"}
            </Button>
          </footer>
        </form>
      </ModalDialog>

      {/* Modal: Confirmación de eliminación nombrando el recurso y su uso */}
      <ModalDialog
        isOpen={Boolean(resourceToDelete)}
        onClose={() => setResourceToDelete(null)}
        ariaLabelledBy="delete-resource-modal-title"
        disabledClose={isDeleting}
        maxWidthClassName="max-w-[460px]"
      >
        {resourceToDelete && (
          <>
            <header className="flex items-start justify-between gap-4">
              <h2
                id="delete-resource-modal-title"
                className="font-display text-[20px] leading-[28px] font-semibold text-ink"
              >
                Eliminar recurso
              </h2>
              <button
                type="button"
                aria-label="Cerrar"
                disabled={isDeleting}
                onClick={() => setResourceToDelete(null)}
                className="inline-flex items-center justify-center w-9 h-9 rounded-sm border border-transparent text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
              </button>
            </header>

            <div className="flex flex-col gap-3 text-[14px] leading-[20px] text-ink-muted">
              <p>
                Vas a eliminar{" "}
                <strong className="font-semibold text-ink">
                  {resourceToDelete.title}
                </strong>{" "}
                de la biblioteca.
              </p>

              {deleteTargetUsageCount > 0 && (
                <div className="p-3 rounded-md bg-warning-bg text-warning-fg text-[13px] leading-[18px] flex items-start gap-2">
                  <AlertTriangle
                    className="w-4 h-4 shrink-0 mt-0.5"
                    strokeWidth={1.9}
                    aria-hidden="true"
                  />
                  <span>
                    Este recurso está asociado a{" "}
                    <strong className="font-semibold tabular-nums">
                      {fmtIntAr(deleteTargetUsageCount)}
                    </strong>{" "}
                    {deleteTargetUsageCount === 1 ? "secuencia" : "secuencias"}.
                    Si lo eliminás, esos pasos quedarán sin recurso adjunto.
                  </span>
                </div>
              )}
            </div>

            <footer className="flex justify-end gap-2 pt-1">
              <Button
                variant="secondary"
                disabled={isDeleting}
                onClick={() => setResourceToDelete(null)}
              >
                Cancelar
              </Button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
                className="inline-flex items-center justify-center gap-2 h-[var(--control-md)] px-[18px] rounded-md text-[14px] leading-[20px] font-semibold bg-danger-bg text-danger-fg border border-transparent hover:opacity-90 cursor-pointer disabled:opacity-45 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
              >
                {isDeleting ? "Eliminando…" : "Eliminar recurso"}
              </button>
            </footer>
          </>
        )}
      </ModalDialog>
    </div>
  );
}
