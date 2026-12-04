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

## Fase 7: «Analítica» se reparte en tres secciones (`screens/analitica-mapa.html` y siguientes)

Hoy `AnalyticsView.tsx` junta cinco subpestañas (`roi`, `leads`, `investments`, `deliverability`, `schedule`) con trabajos distintos. Se separan en **páginas propias** y **Analítica deja de existir en el menú**. **No cambia ninguna función, Server Action ni esquema**: los componentes `MarketingRoiDashboardPanel`, `MarketingLeadsPanel`, `MarketingInvestmentsPanel` y `SendingSchedulePanel` se reutilizan, solo cambian de lugar y de presentación. Empezá por `screens/analitica-mapa.html`, que explica el reparto.

**Menú lateral nuevo** (`Navbar.tsx`; los `NavTab` internos pueden cambiar o conservarse, a tu criterio)
- Prospección: Hoy, Pipeline, Respuestas, Importar leads.
- **Comercial**: Derivados a comercial, Resultados.
- Automatización: Secuencias, **Envíos**, Recursos, Accesos.
- Sacá «Analítica».

**Cada pestaña actual pasa a:**
| Antes | Ahora | Maqueta |
|---|---|---|
| Tablero CPL & ROI | Resultados › Resumen | `resultados.html` |
| Inversiones USD | Resultados › Inversión | `resultados-inversion.html` |
| Leads Entregados | Derivados a comercial (página propia) | `derivados.html` |
| Entregabilidad & IMAP | Envíos › Salud | `envios-salud.html` |
| Agenda de Envíos (ART) | Envíos › Horarios, Bases y mercados, Pruebas | `envios-horarios.html`, `envios-bases.html`, `envios-pruebas.html` |

**Reglas comunes**
- Páginas con pestañas (Resultados tiene 2 y Envíos 4, con nombres cortos): como navegación de página (subrayado `olive` en la activa, `aria-current="page"`), no el selector segmentado. Cada pestaña puede tener su propia ruta o estado, pero conservá el filtro de período entre Resumen e Inversión.
- Carga de datos de `getAnalyticsDashboard` y `getMarketingRoiOverview`: pedí solo lo que cada página necesita (Resultados e Inversión usan ROI; Envíos usa el dashboard de entregabilidad; Derivados usa `marketingLeads`). Si hoy se cargan todos juntos y separarlos es simple, hacelo; si no, dejá la carga compartida y avisame.
- Textos sin jerga: «Tanda» y «Dry Run» pasan a «Simular tanda» y «Enviar tanda ahora»; «Entregabilidad & IMAP» se explica con palabras (Salud, Casilla de respuestas); cifras en es-AR (1.240, 1,4 %, USD 4.820).
- Mismas reglas de estilo de las fases anteriores: lima solo de relleno, sin botones negros, vidrio solo en indicadores (tarjetas métricas) y en el panel lateral de Derivados; tablas y formularios sólidos; solo tokens.

**Resultados › Resumen**: filtros (Desde, Hasta, Fuente, atajos de período, «Actualizar datos»), cinco indicadores (Inversión, Leads a comercial, Costo por lead, Ventas cerradas y, destacado en lima, Retorno de la inversión con el costo por venta debajo), «Del contacto a la venta» (barras horizontales con el porcentaje de paso entre etapas, usando `funnel`), «Rendimiento por fuente» (`sourceBreakdown`, retorno con badge y check) y «Equipo comercial» (`salesRepBreakdown`). Las barras usan `olive`, nunca `brand` solo.

**Resultados › Inversión**: formulario fijo a la izquierda (concepto, monto, fecha, categoría, fuente vinculada con la ayuda «Si el gasto es de una sola fuente, vinculalo…») y lista a la derecha con el total del período y eliminar por fila (con confirmación).

**Derivados a comercial**: botón primario «Registrar lead manual» y secundario «Copiar enlace para comercial». Filtros por etapa como chips con conteos (Todos, Derivados, En gestión, Cotizados, Ganados, Perdidos, No califican), búsqueda y filtros de vendedor, fuente y canal. Tabla compacta (lead y agencia, origen y canal, derivado a, etapa, monto) **sin columna de acciones**: al elegir una fila se abre el panel lateral «Actualizar avance» (etapa, monto, referencia de Odoo, comentarios, «Guardar cambios», «Cerrar» y «Copiar enlace público para el vendedor»). Mapeá las etapas a los badges: Derivado = info, En gestión = warning, Cotizado = info, Ganado = success, Perdido = danger, No califica = neutral. El modal actual «Registrar lead manual» sigue siendo modal.

**Envíos › Salud**: tarjeta de estado con badge y botón «Pausar envíos» (alterna a «Reanudar envíos»), barra de envíos del día contra el tope, cinco indicadores (Enviados, Entregados, Aperturas con aclaración de que es orientativo, Clics, Rebotes con el límite configurado), «Envíos con error» y «Casilla de respuestas» (IMAP: estado, última revisión, «Revisar casilla ahora» y la lista de lo detectado con badges Respuesta humana / Fuera de oficina / Rebote, enlace a Respuestas). Si IMAP no está configurado, mostrá el aviso con las variables que faltan.

**Envíos tiene cuatro pestañas: Salud | Horarios | Bases y mercados | Pruebas.** «Agenda por base o mercado» y «Probar una tanda» **no van apiladas debajo del horario general**: son pestañas propias, porque tienen otro propósito.
- **Horarios** (`envios-horarios.html`): solo la agenda general. Nada debajo del botón «Guardar agenda general».
- **Bases y mercados** (`envios-bases.html`, `envios-bases-editar.html`): tabla con nombre y, debajo, «N leads · N en secuencia» (es lo que ya muestra hoy), badge de horario general/propio, días, ventana y estado ahora. «Nueva base» es el botón primario de la pestaña y «Editar» abre un modal: nombre, selector «Usar horario general / Horario propio», días, desde/hasta (aviso si pasa la medianoche) e interruptor «Pausar los envíos de esta base». Renombrá la sección «Agenda por base o mercado» a **«Bases y mercados»**.
- **Pruebas** (`envios-pruebas.html`): renombrá «Probar una tanda» a **«Pruebas»** y separala en tres bloques: «Simular tanda» (botón primario, y **mostrá el resultado en una tabla**: lead, secuencia y paso, asunto, base y si «Se enviaría», «Fuera de horario» o «Base pausada»; hoy solo se ve un conteo de omitidos), «Enviar tanda ahora» (secundario, con aviso de que los correos salen de verdad, el interruptor «Sin espera entre correos» apagado y confirmación antes de enviar) y «Tarea automática del servidor» (cada 30 minutos, con la última ejecución en lugar del desplegable actual).
- El aviso de hora Argentina se repite en Horarios, Bases y Pruebas.

**Envíos › Horarios (detalle)**: aviso fijo de que todo es hora Argentina (con la hora actual), «Agenda general» (remitente, desde/hasta, días como chips, tope diario, correos por tanda, minutos entre tandas, pausa entre correos, interruptores de texto plano y pie de baja), «Agenda por base o mercado» (tabla con badge de horario general/propio y estado ahora, «Editar», «Nueva base») y «Probar una tanda» al final, con la advertencia de que enviar manda correos reales. «Guardar agenda general» es el único botón primario. Pedí confirmación al salir con cambios sin guardar.

**Datos de ejemplo**: todas las cifras y nombres de las maquetas son inventados; usá los reales. El texto «Costo por venta» (CAC) y «Promedio de cierre» solo se muestran si el dato existe.

## Fase 8: «Recursos» y «Accesos» (`screens/recursos-*.html` y `screens/accesos-*.html`)

Rediseño de `ResourcesView.tsx` y `AccessControlView.tsx`. **No cambia lógica, Server Actions ni esquema** (`createResource`, `deleteResource`, `createUserAccount`, `updateUserAccount`, `resetUserPassword`, `deleteUserAccount`, `changeOwnPassword`). Las dos secciones están en el grupo «Automatización» del menú.

**Recursos › Biblioteca** (`recursos-biblioteca.html`)
- Título «Recursos», subtítulo que dice para qué sirven («…que podés enviar dentro de una secuencia») y un único botón primario «Añadir recurso».
- Chips de categoría con conteo (Todos + `CATEGORIES`) y búsqueda por título o descripción. Hoy no hay ningún filtro.
- Tarjetas sólidas en grilla de tres columnas: badge de categoría (`brand-soft` con texto `brand-ink`, en sentence case, no en mayúsculas), título, descripción de dos líneas, estado de uso, dominio del enlace, fecha corta («Agregado el 3 dic»), «Abrir» (secundario, con ícono de enlace externo) y botón de ícono para copiar el enlace.
- **Eliminar sale del primer plano**: va en el menú «Más acciones» de la tarjeta, no como tacho suelto. La confirmación debe nombrar el recurso y avisar si se usa en secuencias.
- **«Usado en N secuencias» / «Sin usar»**: se calcula contando `cadence_steps.resource_id`. Hoy `ResourcesView` no recibe ese dato; sumá la consulta si es simple. Si no, ocultá el badge y avisame. Es lo que evita borrar un recurso que está en uso.
- Estado vacío: ilustración simple, texto «Todavía no cargaste recursos» y botón «Añadir recurso».

**Recursos › Añadir** (`recursos-nuevo.html`): el modal sigue siendo modal (formulario corto). Radio de 24px, fondo oscuro difuminado, título, subtítulo, campos con etiqueta visible y ayuda: la del enlace dice «Pegá un enlace de PDF, Drive o web. Comprobá que abra sin iniciar sesión: es el que va a recibir el lead» y la de la descripción aclara que no se muestra al lead. Pie con «Cancelar» y «Guardar recurso». Foco inicial en el título, cierre con Esc.

**Accesos › Usuarios** (`accesos-usuarios.html`)
- Título «Accesos», botones «Cambiar mi contraseña» (secundario) y «Nuevo usuario» (primario). Pestañas de página **Usuarios | Actividad** (la bitácora deja de ir apilada debajo de la tabla).
- Cuatro tarjetas de vidrio: Administradores, Operadores, Solo lectura (con una línea que explica el rol, y reemplazan a la «matriz de roles» actual) e Intentos fallidos (en rojo si es mayor que cero).
- Tabla: avatar con iniciales + nombre + correo (badge «Vos» en la fila propia), selector de rol, estado con palabra y check, último acceso en formato corto, acciones «Restablecer clave», «Suspender/Activar» y menú «Más acciones» con **Eliminar** (confirmación: «Se borra el usuario y su acceso. Suspender conserva su historial»). Quitá la columna «Clave» con botón suelto.
- Roles con nombres en sentence case: Administrador, Operador, Solo lectura (no «Solo Lectura»).

**Accesos › Actividad** (`accesos-actividad.html`): filtros por evento y persona, tabla Fecha / Evento / Quién / Sobre / Detalle. Nombres de evento en lenguaje claro, mapeados desde `ACTION_BADGES`: Inicio de sesión (success), Intento fallido (danger), Cierre de sesión (neutral), Usuario creado (info), Estado cambiado (warning), Contraseña actualizada (info), Usuario eliminado (danger), Administrador inicial (info). Si decidís mostrar `ip_address` (el modelo lo tiene y hoy no se ve), ponelo en «Detalle».

**Accesos › Nuevo usuario** (`accesos-nuevo.html`): modal con nombre, correo, contraseña inicial (ayuda «Mínimo 8 caracteres» y «Pedile que la cambie en su primer ingreso») y el **rol como tres opciones con descripción** (radio con `role="radiogroup"`), no un `<select>` con texto largo. Operador viene preseleccionado. Los modales de «Cambiar mi contraseña» y «Restablecer clave» siguen este mismo molde.

**Reglas comunes**: mismas de las fases anteriores (lima solo de relleno, sin botones negros, vidrio solo en tarjetas métricas, tablas y formularios sólidos, solo tokens, voseo, sentence case). Todos los iconos con `aria-label` si van solos, foco visible, y cada modal con `role="dialog"`, `aria-modal="true"` y foco atrapado. Los datos de las maquetas (nombres, correos, direcciones IP, conteos) son inventados.

## Fase 9: pantalla «Respuestas» (`screens/respuestas-bandeja.html` y `screens/respuestas-derivada.html`)

Rediseño de `app/components/RepliesInboxView.tsx` y de cómo `DashboardClient.tsx` la envuelve. Es la única pantalla que sigue en el estilo anterior (botones violeta, correos en monoespaciada, columna de indicadores arriba). **No cambia lógica ni Server Actions** (`getReplyInboxOverview`, `getLeadConversation`, `forwardLeadConversationToSales`).

**Estructura de la página**
- Pasa al contenedor de las demás pantallas (`isBosqueTab`): agregá `replies` a esa lista y que scrollee con la página, sin la altura fija con `overflow-hidden`.
- **Sacá la franja de seis indicadores de arriba** (Total contactos, En calentamiento, etc.) solo en esta pantalla: no sirven para decidir qué responder y le quitan ~90px a la lista. Los conteos útiles pasan a los chips.
- Encabezado: «Respuestas», subtítulo «Lo que contestaron los leads. Revisá el hilo y derivalo a comercial cuando haya interés.», botón secundario «Revisar casilla ahora» (antes «Revisar Casilla (IMAP)») y botón de ícono «Actualizar bandeja» con `aria-label`.
- Chips con conteo: **Todas, Por derivar, Derivadas** (el estado `"all" | "pending" | "forwarded"` que ya existe).

**Lista de conversaciones** (columna de 360px, tarjeta sólida)
- Cabecera con el título y conteo, un selector «Tipo» (Todas / Personas / Automáticas, usando `latest_reply_type`) y la búsqueda.
- Cada fila: nombre de la agencia en negrita (o el contacto si no hay), fecha corta, **correo en fuente normal y gris** (no monoespaciada), asunto en `brand-ink` semibold, vista previa de dos líneas, y debajo el estado: «Pendiente de derivar» (warning), «Derivada a …» (success con check) o el tipo automático («Fuera de oficina» info, «Rebote» danger), más «N enviado · N resp.».
- Fila activa: fondo `brand-soft` y barra izquierda de 4px en `olive`; navegable con teclado (`aria-current`).
- **Quitá el prefijo «Re:» y el texto citado** de las vistas previas: mostrá la primera línea del mensaje nuevo, no «El vie, 4 de dic de 2026… escribió:».

**Conversación**
- Cabecera: nombre y agencia, correo, chips (idioma, base, país), badge de estado y enlace «Ver en Pipeline».
- Mensajes como dos tipos de tarjeta: **enviado por nosotros** (fondo `surface-muted`, alineado a la izquierda) y **respuesta del lead** (fondo `surface`, borde `olive`, desplazada a la derecha). Cada una con etiqueta, fecha legible («Jue 4 dic, 12:30»), asunto en negrita y cuerpo de 14/22.
- **El texto citado se oculta** detrás de un botón «Mostrar texto citado» (detectá líneas que empiezan con `>` y los encabezados «El … escribió:» / «On … wrote:»). Es el cambio que más acorta la lectura.
- Fechas en hora Argentina, formato corto, sin segundos.

**Derivar a comercial** (barra inferior de la tarjeta, sobre `surface-muted`)
- Título «Derivar a comercial» y una línea: «Reenviamos el hilo completo al vendedor. Él puede responderle directo al cliente.» (reemplaza el texto técnico sobre `Reply-To`).
- Campos: **Vendedor** (selector con los correos de comercial ya usados y «Otro correo…»; hoy es un input libre) y **Nota para el vendedor**.
- Casillas: «Contabilizar como lead y marcarlo “Derivado a comercial”» e «Incluir botones para que el vendedor reporte con un clic (Odoo o venta en USD)». Ambas vienen marcadas como hoy.
- Botón primario único «Reenviar hilo y derivar».
- **Estado ya derivada**: la barra se reemplaza por un aviso `success-bg` con check: «Derivada a … · fecha · por quién · nota» y el botón «Ver en Derivados a comercial». No se vuelve a mostrar el formulario (si hace falta rederivar, un enlace «Derivar de nuevo»).

**Estados a cubrir**: bandeja vacía («Todavía no hay respuestas. Cuando un lead conteste, aparece acá»), cargando (esqueleto de filas), error de IMAP con el mensaje legible y sin conversación elegida («Elegí una conversación de la izquierda»).

Reglas de estilo, tokens y accesibilidad: las mismas de las fases anteriores. Los nombres, correos y fechas de las maquetas son inventados.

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
