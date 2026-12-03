# Guía de implementación

Pensada para quien programa la app. Contexto: Next.js 15 (App Router), React 19, Tailwind 3.4, `lucide-react`. Hoy la UI usa clases de Tailwind con la paleta `slate`/`indigo`, una barra de navegación superior (`app/components/Navbar.tsx`) y una pestaña por vista dentro de `DashboardClient.tsx`.

## Reglas del sistema (resumen; el detalle está en `design-system/README.md`)

- **Colores**: lima `brand` (#BDD97F) es solo relleno y siempre lleva texto `ink`. Sobre fondo claro no sirve para texto, líneas ni barras: para eso están `brand-ink` (texto) y `olive` (barras, series, bordes).
- **El marrón oscuro** (`ink`, `glass-dark`) es color de texto y del menú lateral. **Nunca se usa en botones.**
- **Botón primario**: relleno `brand`, texto `ink`, borde 1px `olive`. Secundario: `surface` con borde `border-strong`.
- **Vidrio** (`backdrop-filter` + `glass-fill` + borde `glass-border` + `shadow-glass`) solo en sidebar, panel lateral de resumen y tarjetas métricas. Tablas, formularios y listas van en `surface` sólida. Debe existir el fondo difuminado ("aurora") detrás, o el vidrio no se nota. Respetar `prefers-reduced-transparency`.
- Tipografía: **Outfit** (títulos y cifras) y **DM Sans** (texto). Cargarlas con `next/font/google`.
- Español rioplatense con voseo, sentence case, números en formato es-AR con `tabular-nums`.

## Fase 1: base visual (sin cambiar pantallas)

1. Importar `design-system/tokens.css` desde `app/globals.css`.
2. Extender `tailwind.config.ts` con `design-system/tailwind.theme.snippet.ts` (`theme: { extend: cardinalBosque }`).
3. Cargar Outfit y DM Sans con `next/font` en `app/layout.tsx` y exponer `--font-display` / `--font-sans`. Poner el fondo aurora (receta en el README del sistema) en `body`.
4. Crear componentes base reutilizables: `Button` (primary/secondary/ghost, sm/md/lg), `Badge` (por tono de estado), `Card`, `GlassPanel`, `DataTable`, `ProgressBar`, `SegmentedControl`, `Field`/`Select`. Reemplazar las clases ad hoc de `slate`/`indigo` pantalla por pantalla, no de golpe.

## Fase 2: navegación

Pasar de la barra superior a un **sidebar flotante de vidrio oscuro** (264px), con grupos "Prospección" y "Automatización", ítem activo en píldora lima y contador en "Respuestas". Se ve en ambas maquetas. En ancho de teléfono el sidebar se apila arriba. `NavTab` en `Navbar.tsx` tendrá un valor nuevo `"today"` (ver fase 3).

## Fase 3: pantalla «Hoy» (`screens/hoy.html`)

Pestaña nueva, pensada como pantalla de inicio. Secciones y de dónde sale cada dato:

| Bloque | Datos |
|---|---|
| Métricas superiores | `getDashboardStats()` (`replied`, `quota.emailsSentToday` / `dailyLimit`); rebote 7 días desde `getAnalyticsDashboard()` (`DeliverabilityMetrics`); pasos manuales: inscripciones activas cuyo paso es de canal `linkedin_manual` y vence hoy (hace falta una consulta nueva) |
| Tabla «Respuestas para atender» | `getReplyInboxOverview()` → `ReplyThreadSummary`: nombre, `company_name`, `company_country`, `latest_body`, `latest_received_at`, `latest_reply_type`. Acciones: abrir conversación y `forwardLeadConversationToSales` |
| Pasos manuales | consulta nueva (ver arriba); al tildar, registrar como `completed_manual` en `outreach_logs` |
| Envíos automáticos | `stats.quota` y la configuración de horarios (`SendingSchedulePanel` / `lib/schedule.ts`) |
| Algo para revisar | fallos recientes: `FailedOutreachItem` en `getAnalyticsDashboard()` |
| Pipeline ahora | conteos de `DashboardStats` (`inSequence`, `replied`, `assignedToSales`, `unresponsive`). Las barras son proporcionales al valor más alto |

Notas:
- La columna **Estado** (Interesada / Consulta / Fuera de oficina / No interesa) requiere clasificar la respuesta: ver `lib/reply-classifier.ts`. Si no cubre esas categorías, mostrar solo "Respuesta" y "Fuera de oficina" (`latest_reply_type === "ooo"`) hasta ampliarlo.
- Ordenar por interés primero, luego por fecha.
- La tabla usa grilla de 4 columnas (Contacto, Mensaje, Recibida, Acción) y se apila en filas por debajo de 1100px de ancho.

## Fase 4: pantalla «Importar leads, revisión previa» (`screens/importar.html`)

Es un rediseño de `app/components/CsvUploader.tsx`, que ya parsea y valida (`parseAndValidateLeadCSV`). Pasos: Subir archivo → **Revisar** → Confirmar.

- La barra segmentada y la leyenda salen de `CSVImportResult.summary` (`validCount`, `errorCount`, `duplicateCount`, `blockedRoleCount`). Las categorías **"Correo inexistente (MX)"** y **"Dadas de baja"** dependen de la validación MX y de la lista de supresión: hoy se aplican en `importLeadsBatch`; para mostrarlas en la revisión hay que exponerlas antes de guardar. Si no se puede, agrupar en "Con error" y dejar el detalle para después.
- La tabla de filas excluidas usa `result.errors`; la descarga en CSV es del lado cliente.
- El panel «Qué va a pasar» (cadencia, fuente, calificar relevancia) conserva los controles actuales de `CsvUploader`. El botón primario muestra la cuenta exacta ("Importar 982 leads").

## Criterios de aceptación

- Ningún color, radio ni sombra hardcodeado: todo sale de variables o clases del tema.
- Contraste mínimo 4.5:1 para texto y 3:1 para bordes de control y foco, también sobre vidrio.
- Foco de teclado visible (outline 2px `ink`, separación 2px) en todo control.
- Controles de 40px (44px el principal) y objetivos táctiles de 44px.
- Estados (éxito, aviso, error) siempre con palabra o ícono, no solo color.

## Lo que NO está resuelto en el diseño

- Tema oscuro (los nombres de token ya lo permiten).
- Pantallas restantes (Pipeline/Kanban, Cadencias, Analítica, Recursos, Accesos, Login): se rediseñan después con el mismo sistema.
- Versión móvil detallada.
