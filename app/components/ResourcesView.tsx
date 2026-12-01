"use client";

import React, { useState } from "react";
import { type Resource } from "@/types/database";
import { createResource, deleteResource } from "@/app/actions/resources";
import {
  FolderArchive,
  Plus,
  ExternalLink,
  Trash2,
  FileText,
  Compass,
  Sparkles,
  Loader2,
  X,
} from "lucide-react";

interface ResourcesViewProps {
  resources: Resource[];
  onRefresh: () => void;
}

const CATEGORIES = [
  "Itinerarios",
  "Aventura",
  "Lujo",
  "Gastronomía & Vino",
  "Corporativo / MICE",
  "Tarifario Confidencial",
];

export function ResourcesView({ resources, onRefresh }: ResourcesViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [resourceUrl, setResourceUrl] = useState("");
  const [description, setDescription] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title || !resourceUrl) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await createResource({
        title,
        category,
        resource_url: resourceUrl,
        description,
      });

      if (res.success) {
        setTitle("");
        setResourceUrl("");
        setDescription("");
        setIsModalOpen(false);
        onRefresh();
      } else {
        setErrorMessage(res.error || "Error al crear el recurso.");
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Error al guardar recurso.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("¿Deseas eliminar este recurso?")) return;
    await deleteResource(id);
    onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FolderArchive className="h-5 w-5 text-indigo-600" />
            Biblioteca de Recursos de Valor (Lead Magnets B2B)
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Gestiona PDFs, itinerarios en Sudamérica y tarifarios que se vincularán automáticamente a los correos de prospección.
          </p>
        </div>

        <button
          onClick={() => setIsModalOpen(true)}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-4 py-2.5 rounded-lg transition-all shadow-xs cursor-pointer"
        >
          <Plus className="h-4 w-4" />
          <span>Añadir Nuevo Recurso</span>
        </button>
      </div>

      {/* Resources Grid */}
      {resources.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
          <FolderArchive className="mx-auto h-12 w-12 text-slate-300" />
          <h4 className="text-sm font-semibold text-slate-700">
            Aún no has registrado recursos de valor
          </h4>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Agrega tu primer itinerario o guía en PDF para que los leads puedan descargarlo dentro de las secuencias de calentamiento.
          </p>
          <button
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-500 cursor-pointer"
          >
            <Plus className="h-4 w-4" />
            <span>Crear primer recurso</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {resources.map((res) => (
            <div
              key={res.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs hover:shadow-md transition-all flex flex-col justify-between"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 border border-indigo-100 uppercase">
                    {res.category}
                  </span>
                  <button
                    onClick={() => handleDelete(res.id)}
                    className="text-slate-400 hover:text-rose-600 transition-colors"
                    title="Eliminar recurso"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div>
                  <h4 className="font-bold text-slate-900 text-sm">{res.title}</h4>
                  {res.description && (
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                      {res.description}
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                <a
                  href={res.resource_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  <span>Abrir / Descargar</span>
                  <ExternalLink className="h-3 w-3" />
                </a>

                <span className="text-[10px] text-slate-400">
                  {new Date(res.created_at).toLocaleDateString("es-ES")}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: Create Resource */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl border border-slate-200 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Plus className="h-4 w-4 text-indigo-600" />
                Añadir Recurso de Valor
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {errorMessage && (
              <div className="p-3 text-xs rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Título del Recurso *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Itinerario Patagonia & Glaciares 10D - B2B Confidential"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    Categoría *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    URL del Recurso (PDF / Web / Drive) *
                  </label>
                  <input
                    type="url"
                    required
                    placeholder="https://..."
                    value={resourceUrl}
                    onChange={(e) => setResourceUrl(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Descripción Corta
                </label>
                <textarea
                  rows={2}
                  placeholder="Resumen de lo que incluye este recurso para que tu equipo sepa cuándo enviarlo."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Guardar Recurso</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
