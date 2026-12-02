"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, Sparkles, X } from "lucide-react";

interface VersionWatcherProps {
  initialVersion: string;
}

export function VersionWatcher({ initialVersion }: VersionWatcherProps) {
  const [hasUpdate, setHasUpdate] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!initialVersion || initialVersion === "dev") return;

    let cancelled = false;

    const checkVersion = async () => {
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (
          !cancelled &&
          data?.version &&
          data.version !== "dev" &&
          data.version !== initialVersion
        ) {
          setHasUpdate(true);
        }
      } catch {
        // Ignorar errores transitorios mientras Coolify reinicia el contenedor
      }
    };

    const interval = setInterval(checkVersion, 45000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        checkVersion();
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [initialVersion]);

  if (!hasUpdate || dismissed) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 max-w-sm rounded-2xl border border-indigo-200 bg-white p-4 shadow-2xl animate-in fade-in slide-in-from-bottom-3">
      <div className="flex items-start gap-3">
        <div className="rounded-xl bg-indigo-600 p-2 text-white shrink-0">
          <Sparkles className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-bold text-slate-900">
              Nueva versión disponible
            </h4>
            <button
              onClick={() => setDismissed(true)}
              className="text-slate-400 hover:text-slate-600 cursor-pointer"
              title="Ocultar aviso"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-slate-600 mt-0.5 leading-relaxed">
            Se publicó una actualización en el servidor. Recargá la página para usar la versión más reciente.
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              onClick={() => window.location.reload()}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs cursor-pointer"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Recargar ahora</span>
            </button>
            <button
              onClick={() => setDismissed(true)}
              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              Más tarde
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
