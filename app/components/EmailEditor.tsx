"use client";

import React, { useState } from "react";
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  Link,
  Image,
  Code,
  Eye,
  Edit3,
  Sparkles,
} from "lucide-react";

interface EmailEditorProps {
  value: string;
  onChange: (val: string) => void;
  variables?: { label: string; tag: string }[];
}

export function EmailEditor({
  value,
  onChange,
  variables = [
    { label: "Nombre", tag: "{{first_name}}" },
    { label: "Empresa", tag: "{{company_name}}" },
    { label: "Recurso URL", tag: "{{resource_url}}" },
  ],
}: EmailEditorProps) {
  const [activeMode, setActiveMode] = useState<"edit" | "preview">("edit");

  // Inserción de snippets y etiquetas HTML en el texto
  const insertText = (before: string, after = "") => {
    const textarea = document.getElementById("email-template-editor") as HTMLTextAreaElement;
    if (!textarea) {
      onChange(value + before + after);
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = value.substring(start, end);
    const replacement = before + selected + after;
    const nextVal = value.substring(0, start) + replacement + value.substring(end);

    onChange(nextVal);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + before.length, end + before.length);
    }, 10);
  };

  const insertVariable = (tag: string) => {
    insertText(tag);
  };

  const insertLogoSnippet = () => {
    const logoHtml = `\n<div style="border-bottom: 2px solid #4f46e5; padding-bottom: 12px; margin-bottom: 18px;">\n  <img src="https://latincoming.com/logo-email.png" alt="Latincoming DMC" style="height: 38px;" />\n</div>\n`;
    insertText(logoHtml);
  };

  const insertCalloutBox = () => {
    const boxHtml = `\n<div style="background-color: #f8fafc; border-left: 4px solid #4f46e5; padding: 14px; margin: 16px 0; border-radius: 4px;">\n  <p style="margin: 0; font-weight: 600; color: #1e293b;">📋 Recurso exclusivo para tu equipo:</p>\n  <p style="margin: 6px 0 0 0;"><a href="{{resource_url}}" style="color: #4f46e5; text-decoration: underline;">Descargar Itinerario & Tarifario B2B &rarr;</a></p>\n</div>\n`;
    insertText(boxHtml);
  };

  // Preview con sustitución simulada (soportando texto plano con saltos de línea y HTML)
  const replacedPreview = value
    .replace(/\{\{first_name\}\}/g, '<span style="background-color: #e0e7ff; color: #3730a3; padding: 2px 4px; border-radius: 3px; font-weight: 600;">Sophie</span>')
    .replace(/\{\{company_name\}\}/g, '<span style="background-color: #e0e7ff; color: #3730a3; padding: 2px 4px; border-radius: 3px; font-weight: 600;">Paris South America Tours</span>')
    .replace(/\{\{resource_url\}\}/g, '<a href="#" style="color: #4f46e5; text-decoration: underline;">https://tripssouthamerica.com/resources/patagonia-10d.pdf</a>');

  const isPlainTextBody = !/<(p|div|br|h1|h2|h3|table|ul|ol)\b/i.test(value);
  const previewHtml = isPlainTextBody
    ? replacedPreview.replace(/\n/g, "<br />")
    : replacedPreview;

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs space-y-0">
      {/* Barra de Herramientas de Edición */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border-b border-slate-200 px-3 py-2 text-xs">
        <div className="flex flex-wrap items-center gap-1">
          {/* Formato */}
          <button
            type="button"
            onClick={() => insertText("<strong>", "</strong>")}
            className="p-1.5 rounded hover:bg-slate-200 text-slate-700 transition-colors"
            title="Negrita (<strong>)"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => insertText("<em>", "</em>")}
            className="p-1.5 rounded hover:bg-slate-200 text-slate-700 transition-colors"
            title="Cursiva (<em>)"
          >
            <Italic className="h-3.5 w-3.5" />
          </button>

          <span className="h-4 w-px bg-slate-300 mx-1" />

          {/* Títulos */}
          <button
            type="button"
            onClick={() => insertText('<h2 style="color: #0f172a; font-size: 18px; font-weight: bold; margin: 12px 0 6px;">', "</h2>")}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-200 text-slate-700 font-semibold text-[11px] transition-colors"
            title="Insertar Título H2"
          >
            <Heading2 className="h-3.5 w-3.5" />
            <span>Título H2</span>
          </button>
          <button
            type="button"
            onClick={() => insertText('<h3 style="color: #1e293b; font-size: 15px; font-weight: 600; margin: 10px 0 4px;">', "</h3>")}
            className="flex items-center gap-1 px-2 py-1 rounded hover:bg-slate-200 text-slate-700 font-semibold text-[11px] transition-colors"
            title="Insertar Subtítulo H3"
          >
            <Heading3 className="h-3.5 w-3.5" />
            <span>Subtítulo H3</span>
          </button>

          <span className="h-4 w-px bg-slate-300 mx-1" />

          {/* Logo & Callout */}
          <button
            type="button"
            onClick={insertLogoSnippet}
            className="flex items-center gap-1 px-2 py-1 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold text-[11px] border border-indigo-200 transition-colors"
            title="Insertar cabecera con Logo de Latincoming"
          >
            <Image className="h-3.5 w-3.5" />
            <span>+ Logo Empresa</span>
          </button>

          <button
            type="button"
            onClick={insertCalloutBox}
            className="flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold text-[11px] border border-emerald-200 transition-colors"
            title="Insertar caja destacada para PDF o itinerario"
          >
            <Link className="h-3.5 w-3.5" />
            <span>+ Caja Recurso PDF</span>
          </button>
        </div>

        {/* Switch Editar / Vista Previa */}
        <div className="flex items-center gap-1 bg-slate-200/80 p-0.5 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => setActiveMode("edit")}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
              activeMode === "edit"
                ? "bg-white text-indigo-700 shadow-2xs font-bold"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Edit3 className="h-3 w-3" />
            <span>Editor</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMode("preview")}
            className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all ${
              activeMode === "preview"
                ? "bg-white text-indigo-700 shadow-2xs font-bold"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Eye className="h-3 w-3" />
            <span>Vista Previa</span>
          </button>
        </div>
      </div>

      {/* Fila de Variables dinámicas insertables */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 px-3 py-1.5 bg-slate-100/70 border-b border-slate-200 text-[11px]">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-slate-500 font-medium mr-1 flex items-center gap-1">
            <Sparkles className="h-3 w-3 text-indigo-500" />
            <span>Insertar variable:</span>
          </span>
          {variables.map((v) => (
            <button
              key={v.tag}
              type="button"
              onClick={() => insertVariable(v.tag)}
              className="px-2 py-0.5 rounded bg-white hover:bg-indigo-50 text-indigo-700 border border-slate-200 hover:border-indigo-300 font-mono text-[10px] font-semibold transition-all cursor-pointer"
            >
              {v.label} ({v.tag})
            </button>
          ))}
        </div>
        <span className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded font-medium">
          Recomendado: texto limpio 1 a 1 (sin imágenes ni cajas HTML)
        </span>
      </div>

      {/* Área de Trabajo: Editor vs Preview */}
      <div className="min-h-[260px]">
        {activeMode === "edit" ? (
          <textarea
            id="email-template-editor"
            rows={12}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Escribe el cuerpo del correo en texto enriquecido o HTML..."
            className="w-full p-3.5 text-xs font-mono text-slate-800 focus:outline-none resize-y min-h-[260px] leading-relaxed"
          />
        ) : (
          <div className="p-4 bg-slate-50/50 min-h-[260px] overflow-y-auto">
            <div className="max-w-[620px] mx-auto bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
              <div
                className="text-xs text-slate-800 leading-relaxed space-y-3"
                dangerouslySetInnerHTML={{ __html: previewHtml }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
