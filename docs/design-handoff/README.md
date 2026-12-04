# Traspaso de diseño: Cardinal Bosque

Rediseño visual de Lead Warm Manager (Latincoming) con dos pantallas nuevas y un sistema de diseño propio. Esta carpeta es **solo documentación y referencia**: no modifica nada de la app.

## Qué hay acá

| Ruta | Qué es |
|---|---|
| `IMPLEMENTATION.md` | **Empezá por acá.** Cómo llevar el diseño a esta app (Next.js 15, Tailwind 3, lucide-react) |
| `design-system/README.md` | Guía de marca del sistema: tono, color, vidrio, tipografía, accesibilidad |
| `design-system/tokens.json` | Fuente de verdad de los tokens (colores, tipografía, espaciado, radios, sombras) |
| `design-system/tokens.css` | Los mismos tokens como variables CSS, listas para importar |
| `design-system/tailwind.theme.snippet.ts` | Mapeo de los tokens a clases de Tailwind |
| `screens/hoy.html` | Maqueta navegable de la pantalla **Hoy** (cola de trabajo diaria) |
| `screens/importar.html` | Maqueta navegable de **Importar leads: revisión previa** |
| `screens/pipeline-tablero.html` | Maqueta de **Pipeline**, vista tablero (Kanban) |
| `screens/pipeline-tabla.html` | Maqueta de **Pipeline**, vista tabla con selección y acciones masivas |
| `screens/secuencias-lista.html` | Maqueta de **Secuencias**, listado |
| `screens/secuencias-editor.html` | Maqueta de **Secuencias**, editor de pasos (página completa) |
| `screens/analitica-mapa.html` | **Mapa de estructura**: cómo se reparte «Analítica» |
| `screens/resultados.html`, `resultados-inversion.html` | **Resultados**: resumen e inversión |
| `screens/derivados.html` | **Derivados a comercial** |
| `screens/envios-salud.html`, `envios-horarios.html`, `envios-bases.html`, `envios-bases-editar.html`, `envios-pruebas.html` | **Envíos**: salud, horarios, bases y mercados, y pruebas |
| `screens/recursos-biblioteca.html`, `recursos-nuevo.html` | **Recursos**: biblioteca y alta |
| `screens/accesos-usuarios.html`, `accesos-actividad.html`, `accesos-nuevo.html` | **Accesos**: usuarios, actividad y nuevo usuario |
| `screens/respuestas-bandeja.html`, `respuestas-derivada.html` | **Respuestas**: bandeja, derivación y conversación ya derivada |

Las maquetas son HTML autocontenido: se abren con doble clic en el navegador. Los datos que muestran son de ejemplo.

## Prompt sugerido para Antigravity

> Leé `docs/design-handoff/README.md` e `IMPLEMENTATION.md`. Implementá el diseño por fases, en el orden que indica el documento. Usá `design-system/tokens.css` como única fuente de colores, radios y sombras: no hardcodees valores. Tomá `screens/hoy.html` y `screens/importar.html` como referencia visual y de estructura; el comportamiento y los datos salen de las Server Actions existentes. No cambies lógica de negocio ni el esquema de base de datos sin avisarme. Al terminar cada fase, listá qué archivos tocaste y qué quedó pendiente.

## Cómo se generó

Diseñado en un lienzo de Claude con el sistema «Cardinal Bosque». Si el diseño cambia, estas copias se regeneran desde allí.
