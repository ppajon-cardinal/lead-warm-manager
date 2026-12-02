"use client";

import React, { useState } from "react";
import {
  type Cadence,
  type Resource,
  type CreateCadenceStepInput,
} from "@/types/database";
import {
  createCadenceWithSteps,
  updateCadenceWithSteps,
  toggleCadenceStatus,
  deleteCadence,
} from "@/app/actions/cadences";
import { PRESET_SEQUENCES } from "@/lib/preset-sequences";
import { EmailEditor } from "./EmailEditor";
import {
  Workflow,
  Plus,
  Mail,
  Linkedin,
  Clock,
  Trash2,
  Edit2,
  ChevronRight,
  Loader2,
  X,
  Sparkles,
  BookOpen,
  ArrowRight,
  Eye,
  Layers,
  Copy,
} from "lucide-react";

interface CadencesViewProps {
  cadences: Cadence[];
  resources: Resource[];
  onRefresh: () => void;
}

export function CadencesView({
  cadences,
  resources,
  onRefresh,
}: CadencesViewProps) {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCadenceId, setEditingCadenceId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modal para inspeccionar/previsualizar el email completo de un paso en grande
  const [previewStep, setPreviewStep] = useState<{
    stepOrder: number;
    channel: string;
    subject?: string | null;
    body: string;
    resourceTitle?: string;
  } | null>(null);

  // Form State
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [steps, setSteps] = useState<CreateCadenceStepInput[]>([]);

  // Paso que se está editando activamente en el modal
  const [activeStepIndex, setActiveStepIndex] = useState(0);

  // Abrir modal para crear desde cero
  const handleOpenCreate = () => {
    setEditingCadenceId(null);
    setName("");
    setDescription("");
    setSteps([
      {
        step_order: 1,
        delay_days: 0,
        channel: "email",
        template_subject: "Oportunidad de colaboración DMC en Sudamérica para {{company_name}}",
        template_body: `<div style="font-family: sans-serif; color: #1e293b; line-height: 1.6;">\n  <div style="border-bottom: 2px solid #4f46e5; padding-bottom: 10px; margin-bottom: 16px;">\n    <img src="https://latincoming.com/logo-email.png" alt="Latincoming DMC" style="height: 36px;" />\n  </div>\n  <h2>Hola {{first_name}},</h2>\n  <p>Desde Latincoming operamos como DMC receptivo en Sudamérica. Te comparto nuestro catálogo confidencial 2026/2027 para agencias:</p>\n  <p><a href="{{resource_url}}">Descargar itinerario exclusivo (PDF) &rarr;</a></p>\n</div>`,
        resource_id: resources[0]?.id || undefined,
      },
      {
        step_order: 2,
        delay_days: 3,
        channel: "linkedin_manual",
        template_subject: "Conexión LinkedIn",
        template_body:
          "Buscar el perfil de {{first_name}} de {{company_name}} en LinkedIn, conectar y enviar un saludo cordial mencionando el correo de itinerarios de Latincoming.",
        resource_id: undefined,
      },
    ]);
    setActiveStepIndex(0);
    setErrorMessage(null);
    setIsModalOpen(true);
  };

  // Abrir modal para editar una secuencia existente
  const handleOpenEdit = (cad: Cadence) => {
    setEditingCadenceId(cad.id);
    setName(cad.name);
    setDescription(cad.description || "");

    const formattedSteps: CreateCadenceStepInput[] = (cad.steps || []).map((s) => ({
      step_order: s.step_order,
      delay_days: s.delay_days,
      channel: s.channel,
      template_subject: s.template_subject || undefined,
      template_body: s.template_body,
      resource_id: s.resource_id || undefined,
    }));

    setSteps(formattedSteps.length > 0 ? formattedSteps : []);
    setActiveStepIndex(0);
    setErrorMessage(null);
    setIsModalOpen(true);
  };

  // Cargar una secuencia pre-armada (Presets reales de turismo receptivo)
  const handleLoadPreset = (presetIndex: number) => {
    const preset = PRESET_SEQUENCES[presetIndex];
    if (!preset) return;

    setName(preset.name);
    setDescription(preset.description || "");
    setSteps(
      preset.steps.map((s, i) => ({
        ...s,
        resource_id: i === 0 && resources.length > 0 ? resources[0].id : undefined,
      }))
    );
    setActiveStepIndex(0);
  };

  const handleAddStep = () => {
    const nextOrder = steps.length + 1;
    const newStep: CreateCadenceStepInput = {
      step_order: nextOrder,
      delay_days: 4,
      channel: "email",
      template_subject: "Seguimiento: ¿Pudiste revisar el itinerario, {{first_name}}?",
      template_body:
        "<p>Hola {{first_name}},</p>\n<p>Quería consultar rápidamente si tuviste oportunidad de revisar nuestra propuesta de operación receptiva para {{company_name}}.</p>",
      resource_id: undefined,
    };
    setSteps((prev) => [...prev, newStep]);
    setActiveStepIndex(steps.length);
  };

  const handleRemoveStep = (index: number) => {
    if (steps.length <= 1) return;
    const updated = steps.filter((_, i) => i !== index).map((s, i) => ({
      ...s,
      step_order: i + 1,
    }));
    setSteps(updated);
    setActiveStepIndex(Math.max(0, index - 1));
  };

  const handleUpdateCurrentStep = (field: keyof CreateCadenceStepInput, value: any) => {
    setSteps((prev) => {
      const updated = [...prev];
      if (updated[activeStepIndex]) {
        updated[activeStepIndex] = { ...updated[activeStepIndex], [field]: value };
      }
      return updated;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const payload = {
        name,
        description,
        steps,
      };

      const res = editingCadenceId
        ? await updateCadenceWithSteps(editingCadenceId, payload)
        : await createCadenceWithSteps(payload);

      if (res.success) {
        setIsModalOpen(false);
        onRefresh();
      } else {
        setErrorMessage(res.error || "Error al guardar la secuencia.");
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Error inesperado.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggle = async (id: string, current: boolean) => {
    await toggleCadenceStatus(id, !current);
    onRefresh();
  };

  const handleDelete = async (id: string) => {
    if (!confirm("¿Deseas eliminar esta secuencia y todos sus pasos?")) return;
    await deleteCadence(id);
    onRefresh();
  };

  const activeStep = steps[activeStepIndex];

  return (
    <div className="flex flex-col h-full space-y-3 overflow-y-auto pr-1">
      {/* Barra de cabecera con botón de crear */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs shrink-0">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Workflow className="h-5 w-5 text-indigo-600" />
            Secuencias de Prospección & Calentamiento
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Configura y edita los flujos de correos automáticos (Resend) y tareas de LinkedIn que guían a cada agencia paso a paso.
          </p>
        </div>

        <button
          onClick={handleOpenCreate}
          className="flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-4 py-2 rounded-lg transition-all shadow-xs cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>Crear Nueva Secuencia</span>
        </button>
      </div>

      {/* Catálogo de Secuencias Pre-armadas de Ejemplo (Inspiración B2B) */}
      <div className="bg-gradient-to-r from-indigo-50/70 via-slate-50 to-emerald-50/70 p-4 rounded-xl border border-indigo-100 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-indigo-600" />
            <span className="text-xs font-bold text-slate-800">
              Plantillas Pre-armadas para Turismo Receptivo (Listas para usar o editar)
            </span>
          </div>
          <span className="text-[10px] text-slate-500 font-medium hidden sm:inline">
            Haz clic en "Usar plantilla" para duplicar y personalizar
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {PRESET_SEQUENCES.map((preset, idx) => (
            <div
              key={idx}
              className="bg-white p-3.5 rounded-lg border border-slate-200 shadow-2xs hover:border-indigo-300 transition-all flex flex-col justify-between space-y-2"
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 uppercase">
                    {preset.badge}
                  </span>
                  <span className="text-[10px] text-slate-400 font-semibold">
                    {preset.steps.length} pasos
                  </span>
                </div>
                <h4 className="font-bold text-xs text-slate-900 leading-snug">
                  {preset.name}
                </h4>
                <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                  {preset.description}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  handleOpenCreate();
                  setTimeout(() => handleLoadPreset(idx), 50);
                }}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded bg-slate-50 hover:bg-indigo-600 hover:text-white text-indigo-700 text-[11px] font-semibold border border-slate-200 hover:border-indigo-600 transition-all cursor-pointer"
              >
                <Copy className="h-3 w-3" />
                <span>Usar esta plantilla</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Listado de Secuencias Existentes en la Base de Datos */}
      <div className="space-y-4">
        {cadences.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
            <Workflow className="mx-auto h-12 w-12 text-slate-300" />
            <h4 className="text-sm font-semibold text-slate-700">
              No tienes secuencias activas en tu base de datos
            </h4>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Selecciona una de las plantillas pre-armadas de arriba o crea una secuencia personalizada con tus propios pasos y plantillas de correo.
            </p>
          </div>
        ) : (
          cadences.map((cad) => (
            <div
              key={cad.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
            >
              {/* Cabecera de la secuencia */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h4 className="text-sm font-bold text-slate-900">{cad.name}</h4>
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded-full uppercase border ${
                        cad.is_active
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-slate-100 text-slate-600 border-slate-200"
                      }`}
                    >
                      {cad.is_active ? "Activa" : "Pausada"}
                    </span>
                    <span className="text-[11px] text-slate-400 font-medium">
                      ({cad.steps?.length || 0} toques programados)
                    </span>
                  </div>
                  {cad.description && (
                    <p className="text-xs text-slate-500 mt-0.5">{cad.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleOpenEdit(cad)}
                    className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-indigo-600 bg-slate-50 hover:bg-indigo-50 border border-slate-200 px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    <span>Editar Secuencia</span>
                  </button>

                  <button
                    onClick={() => handleToggle(cad.id, cad.is_active)}
                    className="text-xs font-medium text-slate-600 hover:text-slate-900 border border-slate-200 px-3 py-1.5 rounded-lg cursor-pointer transition-colors"
                  >
                    {cad.is_active ? "Pausar" : "Activar"}
                  </button>

                  <button
                    onClick={() => handleDelete(cad.id)}
                    className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg cursor-pointer transition-colors"
                    title="Eliminar secuencia"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Timeline Esquematico y Cómodo de Pasos */}
              <div className="space-y-2">
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                  Ruta de toques (Timeline)
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {cad.steps?.map((step) => (
                    <div
                      key={step.id}
                      className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2 flex flex-col justify-between hover:bg-slate-50 transition-colors"
                    >
                      <div className="space-y-1.5">
                        {/* Indicador de paso y delay */}
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
                            Paso {step.step_order}
                          </span>
                          <span className="flex items-center gap-1 text-[10px] font-semibold text-slate-500">
                            <Clock className="h-3 w-3" />
                            {step.delay_days === 0
                              ? "Día 0 (Inmediato)"
                              : `+${step.delay_days} días`}
                          </span>
                        </div>

                        {/* Canal */}
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          {step.channel === "email" ? (
                            <div className="flex items-center gap-1 text-blue-600">
                              <Mail className="h-3.5 w-3.5" />
                              <span>Email Resend</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 text-sky-600">
                              <Linkedin className="h-3.5 w-3.5" />
                              <span>Tarea LinkedIn</span>
                            </div>
                          )}
                        </div>

                        {/* Asunto */}
                        {step.template_subject && (
                          <p className="text-[11px] font-semibold text-slate-900 line-clamp-1">
                            {step.template_subject}
                          </p>
                        )}

                        {/* Recurso asignado */}
                        {step.resource && (
                          <span className="inline-block text-[10px] text-emerald-700 font-semibold bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200 truncate max-w-full">
                            📎 {step.resource.title}
                          </span>
                        )}
                      </div>

                      {/* Botón para previsualizar el correo completo en grande */}
                      <button
                        onClick={() =>
                          setPreviewStep({
                            stepOrder: step.step_order,
                            channel: step.channel,
                            subject: step.template_subject,
                            body: step.template_body,
                            resourceTitle: step.resource?.title,
                          })
                        }
                        className="w-full mt-2 flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-indigo-600 hover:border-indigo-300 text-[11px] font-semibold transition-all cursor-pointer shadow-2xs"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Ver plantilla completa</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL GRANDE: EDITOR COMPLETO DE SECUENCIA CON EMAIL EDITOR DE ANCHO TOTAL */}
      {/* ========================================================================= */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-5xl rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-5 my-6 max-h-[92vh] flex flex-col">
            {/* Header del Modal */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
              <div className="flex items-center gap-2">
                <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
                  {editingCadenceId ? (
                    <Edit2 className="h-5 w-5" />
                  ) : (
                    <Workflow className="h-5 w-5" />
                  )}
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingCadenceId
                      ? "Editar Secuencia de Contacto"
                      : "Nueva Secuencia de Contacto"}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Personaliza los tiempos de espera, los asuntos y el contenido enriquecido de cada paso.
                  </p>
                </div>
              </div>

              <button
                onClick={() => setIsModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {errorMessage && (
              <div className="p-3 text-xs rounded-xl bg-rose-50 text-rose-800 border border-rose-200 font-medium shrink-0">
                {errorMessage}
              </div>
            )}

            <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col space-y-4">
              {/* Metadatos Generales de la Secuencia */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 shrink-0 text-xs">
                <div>
                  <label className="block font-bold text-slate-800 mb-1">
                    Nombre de la Secuencia *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Secuencia Operadores US - Alta Gama"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500 font-medium"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Descripción / Mercado Objetivo
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: Agencias emisivas de lujo interesadas en Patagonia y Mendoza"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* Selector de Pestañas de Pasos */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 shrink-0">
                <div className="flex items-center gap-1.5 overflow-x-auto py-1 scrollbar-thin">
                  {steps.map((s, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveStepIndex(idx)}
                      className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer shrink-0 ${
                        activeStepIndex === idx
                          ? "bg-indigo-600 text-white shadow-xs"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {s.channel === "email" ? (
                        <Mail className="h-3.5 w-3.5" />
                      ) : (
                        <Linkedin className="h-3.5 w-3.5" />
                      )}
                      <span>Paso {idx + 1}</span>
                      <span className="text-[10px] opacity-80">
                        ({s.delay_days === 0 ? "Día 0" : `+${s.delay_days}d`})
                      </span>
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleAddStep}
                    className="flex items-center gap-1 text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 px-3 py-1.5 rounded-lg border border-indigo-200 transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Agregar Paso</span>
                  </button>

                  {steps.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveStep(activeStepIndex)}
                      className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                      title="Eliminar este paso"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Contenedor del Paso Activo (Grande y Cómodo) */}
              {activeStep && (
                <div className="flex-1 min-h-0 overflow-y-auto space-y-3.5 pr-1 text-xs">
                  {/* Fila de Parámetros del Paso */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Canal de Comunicación
                      </label>
                      <select
                        value={activeStep.channel}
                        onChange={(e) =>
                          handleUpdateCurrentStep("channel", e.target.value)
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      >
                        <option value="email">Email Automático (Resend)</option>
                        <option value="linkedin_manual">
                          Tarea Manual de Conexión en LinkedIn
                        </option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Días de espera desde el paso anterior
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={activeStep.delay_days}
                        onChange={(e) =>
                          handleUpdateCurrentStep(
                            "delay_days",
                            parseInt(e.target.value, 10) || 0
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Recurso de Valor Adjunto (Lead Magnet)
                      </label>
                      <select
                        value={activeStep.resource_id || ""}
                        onChange={(e) =>
                          handleUpdateCurrentStep(
                            "resource_id",
                            e.target.value || undefined
                          )
                        }
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                      >
                        <option value="">(Sin recurso adjunto)</option>
                        {resources.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.title} ({r.category})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Asunto del Email */}
                  {activeStep.channel === "email" && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="block font-bold text-slate-800">
                          Asunto del Email *
                        </label>
                        <span className="text-[10px] text-slate-400">
                          Soporta variables: &#123;&#123;company_name&#125;&#125;, &#123;&#123;first_name&#125;&#125;
                        </span>
                      </div>
                      <input
                        type="text"
                        required
                        value={activeStep.template_subject || ""}
                        onChange={(e) =>
                          handleUpdateCurrentStep("template_subject", e.target.value)
                        }
                        placeholder="Ej: Oportunidad de colaboración DMC en Sudamérica para {{company_name}}"
                        className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                      />
                    </div>
                  )}

                  {/* Editor de Contenido Amplio con Herramientas de Título y Logo */}
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block font-bold text-slate-800">
                        {activeStep.channel === "email"
                          ? "Cuerpo del Correo (Con editor de formato, logo y previsualización)"
                          : "Instrucciones de la tarea de LinkedIn"}
                      </label>
                    </div>

                    {activeStep.channel === "email" ? (
                      <EmailEditor
                        value={activeStep.template_body}
                        onChange={(newVal) =>
                          handleUpdateCurrentStep("template_body", newVal)
                        }
                      />
                    ) : (
                      <textarea
                        rows={6}
                        value={activeStep.template_body}
                        onChange={(e) =>
                          handleUpdateCurrentStep("template_body", e.target.value)
                        }
                        className="w-full p-3 text-xs rounded-xl border border-slate-200 bg-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                        placeholder="Escribe las instrucciones para el operador de prospección en LinkedIn..."
                      />
                    )}
                  </div>
                </div>
              )}

              {/* Botones de acción del Modal */}
              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-xs cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex items-center gap-1.5 px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs shadow-xs disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>
                    {editingCadenceId ? "Actualizar Secuencia" : "Guardar Secuencia"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL DE PREVISUALIZACIÓN EN GRANDE DE UN PASO (Para leer emails completos) */}
      {/* ========================================================================= */}
      {previewStep && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 shrink-0">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                    Paso {previewStep.stepOrder}
                  </span>
                  <span className="text-xs font-semibold text-slate-700">
                    {previewStep.channel === "email" ? "Email Automático" : "Tarea de LinkedIn"}
                  </span>
                </div>
                {previewStep.subject && (
                  <h4 className="text-sm font-bold text-slate-900 mt-1">
                    Asunto:{" "}
                    {previewStep.subject
                      .replace(/\{\{first_name\}\}/g, "Sophie")
                      .replace(/\{\{company_name\}\}/g, "Paris South America Tours")}
                  </h4>
                )}
              </div>
              <button
                onClick={() => setPreviewStep(null)}
                className="text-slate-400 hover:text-slate-600 p-1 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div
                className="bg-white p-6 rounded-lg border border-slate-200 shadow-2xs text-xs text-slate-800 leading-relaxed font-sans"
                dangerouslySetInnerHTML={{
                  __html: (() => {
                    const replaced = previewStep.body
                      .replace(/\{\{first_name\}\}/g, '<strong style="color: #4f46e5;">Sophie</strong>')
                      .replace(/\{\{company_name\}\}/g, '<strong style="color: #4f46e5;">Paris South America Tours</strong>')
                      .replace(/\{\{resource_url\}\}/g, '<a href="#" style="color: #4f46e5; text-decoration: underline;">https://tripssouthamerica.com/resources/patagonia-10d.pdf</a>');
                    const isPlain = !/<(p|div|br|h1|h2|h3|table|ul|ol)\b/i.test(previewStep.body);
                    return isPlain ? replaced.replace(/\n/g, "<br />") : replaced;
                  })(),
                }}
              />
            </div>

            <div className="flex justify-end pt-2 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewStep(null)}
                className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-900 text-white font-semibold text-xs cursor-pointer"
              >
                Cerrar vista previa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
