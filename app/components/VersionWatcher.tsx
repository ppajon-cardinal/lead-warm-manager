"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, Sparkles, X } from "lucide-react";
import { Button, Card } from "@/app/components/ui";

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
        // Ignorar errores transitorios mientras el servidor reinicia el contenedor
      }
    };

    const interval = setInterval(checkVersion, 45000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        checkVersion();
      }
    };

    window.addEventListener("focus", onFocusOrVisible);
    window.addEventListener("visibilitychange", onFocusOrVisible);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("focus", onFocusOrVisible);
      window.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [initialVersion]);

  if (!hasUpdate || dismissed) return null;

  return (
    <Card
      as="div"
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 w-[calc(100vw-32px)] max-w-[380px] rounded-xl border-border-strong shadow-lg p-4"
    >
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-full bg-brand text-on-brand border border-olive inline-flex items-center justify-center shrink-0">
          <Sparkles className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
        </span>

        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <h4 className="font-display text-[15px] leading-[20px] font-semibold text-ink">
              Nueva versión disponible
            </h4>
            <button
              type="button"
              aria-label="Ocultar aviso"
              onClick={() => setDismissed(true)}
              className="w-7 h-7 -mt-1 -mr-1 rounded-sm inline-flex items-center justify-center text-ink-muted hover:bg-surface-muted hover:text-ink cursor-pointer transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
            >
              <X className="w-4 h-4" strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>

          <p className="text-[13px] leading-[18px] text-ink-muted mt-1">
            Se publicó una actualización en el servidor. Recargá la página para
            usar la versión más reciente.
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => window.location.reload()}
            >
              <RefreshCw
                className="w-3.5 h-3.5 shrink-0"
                strokeWidth={1.9}
                aria-hidden="true"
              />
              Recargar ahora
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setDismissed(true)}
            >
              Más tarde
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}
