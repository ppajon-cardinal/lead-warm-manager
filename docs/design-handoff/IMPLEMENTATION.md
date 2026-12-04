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

## Fase 5: pantalla «Pipeline» (`screens/pipeline-tablero.html` y `screens/pipeline-tabla.html`)

Rediseño de `app/components/KanbanBoard.tsx` y `LeadCard.tsx`. **No cambia lógica ni props**: la selección masiva, los filtros, la paginación (50 por página), el arrastrar y soltar, los modales de inscripción y de Brevo siguen funcionando igual. Solo cambia la presentación. Reutilizá los componentes de `app/components/ui/` ya creados (Button, Badge, Card, Field, SegmentedControl, DataTable, ProgressBar, GlassPanel) y agregá los que falten.

**Encabezado y barra de herramientas** (comunes a las dos vistas)
- Título «Pipeline» (28–32px Outfit), subtítulo con conteos reales y dos botones: «Importar leads» (secundario) y «Nuevo lead» (primario, `onNewLead`).
- Tarjeta sólida con: búsqueda (misma lógica que `searchTerm`), selector de vista (Tabla / Tablero / Detallado; hoy el estado `viewMode` tiene `table`, `compact` y `expanded`) y los seis filtros actuales (Fuente, Afinidad, Idioma, País, Interés, Secuencia) con **etiqueta visible arriba de cada select**, más «Limpiar filtros» y el total de leads filtrados.

**Vista tablero**
- Seis columnas con los `COLUMNS` actuales: Sin iniciar, En calentamiento, Respondió, Derivado a comercial, En base maestra, Sin respuesta. Cada una de 296px de ancho, con scroll horizontal del contenedor, punto de color por etapa, título, subtítulo y contador.
- Tarjeta de lead: nombre en negrita, `agencia · país` en gris, chip de idioma, badge de afinidad (`relevance_tier`: Alta = éxito, Media = info, Baja = neutro, DMC = peligro). Si tiene secuencia activa: «Paso X de Y» con barra de avance (`olive`) y el próximo envío en negrita (`enrollment.next_run_at`). En «Sin iniciar» el botón «Inscribir en secuencia» (`onEnrollInSequence`); en «Respondió», «Abrir conversación» (`onOpenConversation`).
- **Ya no se muestra el correo en fuente monoespaciada** como dato principal: el nombre manda y el correo aparece en la vista detallada o al pasar el cursor.
- Durante el arrastre (`draggedOverCol`), la columna destino se resalta con fondo `brand-soft` y contorno `olive` de 2px, y muestra el recuadro punteado «Soltá acá para…».
- Pie de columna: «Ver N más» cuando hay más leads que `PAGE_SIZE`.
- Las tarjetas deben ser operables con teclado (`tabIndex=0`) y el cambio de etapa también debe poder hacerse sin arrastrar (menú de acciones o botones), por accesibilidad.

**Vista tabla**
- Columnas: casilla, Contacto (nombre + correo), Agencia (+ país), Etapa (badge), Afinidad (badge), Cadencia (paso X de Y + barra), Próximo envío (negrita), Idioma.
- **Barra de acciones masivas** (`GlassPanel`, aparece al seleccionar): contador «N seleccionados», «Deseleccionar» y los botones `onBulkEnroll` (primario), cambio de etapa (`onBulkStatusChange`), asignar fuente (`onBulkAssignSource`), enviar a Brevo, y en rojo suprimir (`onBulkSuppress`) y eliminar (`onBulkDelete`). Las dos acciones destructivas siguen pidiendo confirmación.
- Filas seleccionadas con fondo `brand-soft`. Pie con «Mostrando 1–50 de N leads» y paginación (página activa en lima con borde `olive`).

**Estilos de etapa** (no uses colores sueltos): Sin iniciar = `ink-subtle`, En calentamiento = `amber`, Respondió = `info-fg`, Derivado a comercial = `olive`, En base maestra = `success-fg`, Sin respuesta = `ink`.

## Fase 6: pantalla «Secuencias» (`screens/secuencias-lista.html` y `screens/secuencias-editor.html`)

Rediseño de `app/components/CadencesView.tsx`. **No cambia lógica ni Server Actions** (`createCadenceWithSteps`, `updateCadenceWithSteps`, `toggleCadenceStatus`, `deleteCadence`) **ni el esquema**. Es una de las dos excepciones que ya conocés: el modal pasa a página completa.

**Renombrar en toda la interfaz: «Cadencias» pasa a «Secuencias».** Menú (`Navbar.tsx`, el id interno `cadences` puede quedar), títulos, botones («Nueva secuencia», «Inscribir en secuencia»), mensajes y confirmaciones. Los nombres de código y de tablas no se tocan.

**Textos sin jerga:** «Email automático» (no «Email Resend»), «Tarea de LinkedIn» (`linkedin_manual`), «pasos» (no «toques programados»). Sentence case en todo; sin «Crear Nueva Secuencia».

**Listado**
- Título «Secuencias» con subtítulo y un único botón primario «Nueva secuencia».
- Filtro Todas / Activas / Pausadas con conteos y búsqueda por nombre.
- Una tarjeta sólida por secuencia: nombre, badge «Activa» (con check) o «Pausada», descripción, y acciones «Editar secuencia» (secundario), «Pausar/Activar» (fantasma) y un menú «Más acciones» con **Duplicar** y **Eliminar** (con confirmación; no dejar el tacho suelto junto a Editar).
- Recorrido: un círculo por paso (email = lima con borde `olive`; LinkedIn = `surface` con borde), unidos por una línea; debajo, **día acumulado** (suma de `delay_days`), canal y nombre corto del paso. Con scroll horizontal si hay muchos pasos.
- Cifras a la derecha: inscriptos, en curso, respondieron. **Hoy `CadencesView` no recibe estos datos**: salen de `cadence_enrollments` (y del estado del lead). Sumá la consulta en `getCadences` o en el padre; si no se puede, ocultá el bloque y avisame. Los números de la maqueta son de ejemplo.
- «Empezá desde una plantilla» va **debajo** de las secuencias (`PRESET_SEQUENCES`: `badge`, `name`, `description`, cantidad de pasos, `targetMarket`). Si no hay ninguna secuencia, sube arriba como primer elemento. «Usar esta plantilla» abre el editor ya cargado (reemplaza el `setTimeout` actual por estado inicial).

**Editor (página completa, no modal)**
- Encabezado: volver a «Secuencias», título editable, «Cancelar» y «Guardar secuencia» (primario), con aviso «Cambios sin guardar». Pedí confirmación al salir con cambios.
- Datos generales: nombre y «Para quién es» (`description`, opcional).
- Tres columnas: **pasos** (lista con ícono de canal, asunto, día acumulado, espera entre pasos, «Agregar paso»; el seleccionado en `brand-soft` con borde `olive`), **formulario del paso** (tipo de contacto con selector, espera en días, asunto —solo email—, mensaje, recurso opcional, «Quitar paso» en rojo fantasma) y **vista previa** en `GlassPanel`.
- Variables: botones «Nombre», «Agencia», «Enlace al recurso», «País» que insertan `{{first_name}}`, `{{company_name}}`, `{{resource_url}}` y el equivalente del país en el cursor. Si el `template-engine` no soporta país, quitá ese botón.
- Vista previa: renderizá el paso con los datos de un lead real (reutilizá `template-engine`) y reemplazá `dangerouslySetInnerHTML` con la marca fija «Paris South America Tours». Debajo, controles de validación: datos del lead completos, recurso presente y mensajes vacíos por paso.
- Reglas de contenido: no se puede quitar el último paso; «Esperar» en días enteros ≥ 0 (el paso 1 es 0).
- Accesibilidad: lista de pasos navegable con teclado, `aria-current="step"` en el activo, etiquetas visibles en todos los campos.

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
