"use client";

import React, { useState, useEffect } from "react";
import { type Lead, type Cadence, type LeadSource, type LeadFormData, type LeadStatus } from "@/types/database";
import { X, Loader2, UserPlus, Edit3, Building2, Mail, Globe, MapPin, Tag } from "lucide-react";

interface LeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  leadToEdit?: Lead | null;
  cadences?: Cadence[];
  sources?: LeadSource[];
  onSave: (formData: LeadFormData) => Promise<{ success: boolean; error?: string }>;
}

export function LeadModal({
  isOpen,
  onClose,
  leadToEdit,
  cadences = [],
  sources = [],
  onSave,
}: LeadModalProps) {
  const isEditing = !!leadToEdit;

  const [email, setEmail] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [companyWebsite, setCompanyWebsite] = useState("");
  const [companyCountry, setCompanyCountry] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [preferredLanguage, setPreferredLanguage] = useState<"en" | "es" | "pt" | "de" | "fr">("en");
  const [interestsText, setInterestsText] = useState("");
  const [notes, setNotes] = useState("");
  const [status, setStatus] = useState<LeadStatus>("new");
  const [sourceId, setSourceId] = useState<string>("");
  const [cadenceId, setCadenceId] = useState<string>("");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (leadToEdit) {
      setEmail(leadToEdit.email || "");
      setFirstName(leadToEdit.first_name || "");
      setLastName(leadToEdit.last_name || "");
      setCompanyName(leadToEdit.company?.name || "");
      setCompanyWebsite(leadToEdit.company?.website || "");
      setCompanyCountry(leadToEdit.company?.country || "");
      setLinkedinUrl(leadToEdit.linkedin_url || "");
      setPreferredLanguage(leadToEdit.preferred_language || "en");
      setInterestsText((leadToEdit.interests || []).join(", "));
      setNotes(leadToEdit.notes || "");
      setStatus(leadToEdit.status || "new");
      setSourceId(leadToEdit.source_id || "");
      setCadenceId(leadToEdit.enrollment?.cadence_id || "");
    } else {
      setEmail("");
      setFirstName("");
      setLastName("");
      setCompanyName("");
      setCompanyWebsite("");
      setCompanyCountry("");
      setLinkedinUrl("");
      setPreferredLanguage("en");
      setInterestsText("");
      setNotes("");
      setStatus("new");
      setSourceId("");
      setCadenceId("");
    }
    setErrorMessage(null);
  }, [leadToEdit, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setErrorMessage("El email es obligatorio.");
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    const interests = interestsText
      .split(/[,;]/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);

    const payload: LeadFormData = {
      email: cleanEmail,
      first_name: firstName.trim() || undefined,
      last_name: lastName.trim() || undefined,
      company_name: companyName.trim() || undefined,
      company_website: companyWebsite.trim() || undefined,
      company_country: companyCountry.trim() || undefined,
      linkedin_url: linkedinUrl.trim() || undefined,
      preferred_language: preferredLanguage,
      interests,
      notes: notes.trim() || undefined,
      status,
      source_id: sourceId || "",
      cadence_id: cadenceId || undefined,
    };

    try {
      const res = await onSave(payload);

      if (res.success) {
        onClose();
      } else {
        setErrorMessage(res.error || "Ocurrió un error al guardar el contacto.");
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Error al conectar con el servidor.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-5 my-8">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <div className="rounded-lg bg-indigo-50 p-2 text-indigo-600">
              {isEditing ? <Edit3 className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {isEditing ? "Editar Contacto B2B" : "Nuevo Contacto de Agencia"}
              </h3>
              <p className="text-xs text-slate-500">
                {isEditing
                  ? "Modifica los datos del contacto, empresa o asignación de secuencia."
                  : "Ingresa un lead manualmente al flujo de prospección y calentamiento."}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {errorMessage && (
          <div className="p-3 text-xs rounded-xl bg-rose-50 text-rose-800 border border-rose-200 font-medium">
            {errorMessage}
          </div>
        )}

        {/* Formulario */}
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Email Principal (Prioridad 1) */}
          <div className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200 space-y-1">
            <label className="block font-bold text-slate-900">
              Email del Contacto *
            </label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input
                type="email"
                required
                placeholder="contacto@agenciaemisiva.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Es el identificador primario para las secuencias de email vía Resend.
            </p>
          </div>

          {/* Nombre y Apellido */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Nombre</label>
              <input
                type="text"
                placeholder="Ej: Sophie"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Apellido</label>
              <input
                type="text"
                placeholder="Ej: Dubois"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Empresa, País y Web */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Agencia / Operador</label>
              <div className="relative">
                <Building2 className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Ej: Paris Tours"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">País de la Agencia</label>
              <div className="relative">
                <MapPin className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Ej: France, USA, Germany..."
                  value={companyCountry}
                  onChange={(e) => setCompanyCountry(e.target.value)}
                  className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Sitio Web</label>
              <div className="relative">
                <Globe className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="url"
                  placeholder="https://..."
                  value={companyWebsite}
                  onChange={(e) => setCompanyWebsite(e.target.value)}
                  className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Idioma preferido y LinkedIn */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Idioma Preferido de Contacto
              </label>
              <select
                value={preferredLanguage}
                onChange={(e) => setPreferredLanguage(e.target.value as any)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="en">Inglés (EN)</option>
                <option value="es">Español (ES)</option>
                <option value="pt">Portugués (PT)</option>
                <option value="de">Alemán (DE)</option>
                <option value="fr">Francés (FR)</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Perfil de LinkedIn</label>
              <input
                type="url"
                placeholder="https://linkedin.com/in/..."
                value={linkedinUrl}
                onChange={(e) => setLinkedinUrl(e.target.value)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Intereses temáticos */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Intereses Temáticos (separados por coma)
            </label>
            <div className="relative">
              <Tag className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                placeholder="Ej: Lujo, Patagonia, Gastronomía, MICE, Glaciares"
                value={interestsText}
                onChange={(e) => setInterestsText(e.target.value)}
                className="w-full pl-8 pr-3 py-2 rounded-lg border border-slate-200 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
          </div>

          {/* Base / Fuente, Estado y Secuencia */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50/80 p-3 rounded-xl border border-slate-200">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Base / Mercado (Fuente)
              </label>
              <select
                value={sourceId}
                onChange={(e) => setSourceId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="">(Sin asignar / Global)</option>
                {sources.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Estado en el Pipeline
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as LeadStatus)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="new">Sin Iniciar / Por Calentar</option>
                <option value="in_sequence">En Calentamiento (Secuencia)</option>
                <option value="replied">Respondió / Interesado</option>
                <option value="assigned_to_sales">Derivado a Comercial</option>
                <option value="added_to_master">En Base Maestra</option>
                <option value="unresponsive">Sin Respuesta</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Asignar Secuencia de Contacto
              </label>
              <select
                value={cadenceId}
                onChange={(e) => setCadenceId(e.target.value)}
                className="w-full rounded-lg border border-slate-200 p-2 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-indigo-500"
              >
                <option value="">(Sin asignar secuencia)</option>
                {cadences.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.steps?.length || 0} pasos)
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Notas */}
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Notas Comerciales / Contexto
            </label>
            <textarea
              rows={2}
              placeholder="Detalles sobre este operador, fecha de reunión, requerimientos especiales..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-200 p-2 text-xs focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Footer Actions */}
          <div className="flex justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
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
              <span>{isEditing ? "Guardar Cambios" : "Crear Contacto"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
