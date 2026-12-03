# Cardinal Bosque

Sistema de diseño para Lead Warm Manager, la herramienta de prospección y calentamiento de agencias emisivas de Latincoming. Lima, crema y marrón casi negro, con destellos de vidrio esmerilado: cálido, claro y actual. Es un sistema nuevo e independiente: no deriva ni reemplaza a Cardinal Content Manager.

Versión actual: tema **claro**. Los nombres de token están pensados para sumar un tema oscuro sin tocar las pantallas: usá siempre `var(--token)`, nunca el valor.

## Principios

1. **Calma primero.** La herramienta se usa todo el día. Fondo crema, mucho aire, una sola jerarquía por pantalla: un título, una acción primaria, un bloque principal.
2. **El vidrio es un destello, no la base.** Se usa en capas que flotan (sidebar, tarjeta protagonista, panel de resumen, drawers) y nunca en tablas, formularios ni donde se lee mucho. Pocas capas por vista: el sidebar, un panel lateral de resumen y, como mucho, una tarjeta protagonista.
3. **El color significa algo.** Marrón oscuro = texto y menú lateral; lima = acciones, destacado y selección; crema = fondo. El marrón nunca va en botones: menú marrón y botones oscuros a la vez pesan demasiado. Los estados (éxito, aviso, error, info) tienen su par `*-bg` / `*-fg` y siempre llevan palabra o ícono.
4. **Legible antes que lindo.** El texto se mide contra el peor fondo posible, también sobre vidrio. Si el contraste no da, esa capa pasa a `surface` sólida.

## Contenido y tono

- Español rioplatense con voseo, directo y cálido: “Revisá antes de importar”, “Marcalos al terminar”.
- **Sentence case en todo**: navegación, botones, badges, títulos. MAYÚSCULAS solo en `overline`.
- Botones con verbo y objeto concreto: “Importar 982 leads”, “Derivar a comercial”. Nada de “OK” ni “Aceptar” sueltos.
- Decí qué va a pasar antes de pedir una acción irreversible (“Todavía no se guardó nada”).
- Números en formato es-AR: miles con punto (1.240), decimales con coma (1,2 %), cifras con `font-variant-numeric: tabular-nums`.
- Fechas largas en encabezados (“Jueves 3 de diciembre”), cortas en tablas (“Jue 3 dic”), relativas en listas (“Hace 25 min”).
- Sin emojis en la interfaz.

## Color

Todos los colores son tokens. Se usan por nombre.

| Rol | Tokens | Cuándo |
|---|---|---|
| Fondo y superficies | `bg`, `surface`, `surface-muted` | `bg` detrás de todo; `surface` en tablas, formularios e inputs; `surface-muted` en hover y encabezados de tabla |
| Texto | `ink`, `ink-muted`, `ink-subtle` | Principal, secundario, metadatos. `ink-subtle` solo sobre `bg` y `surface` |
| Marca y selección | `brand`, `brand-hover`, `brand-soft`, `brand-ink`, `on-brand`, `olive` | `brand` (lima) rellena el botón primario, el ítem activo, chips y la tarjeta protagonista, siempre con texto `ink`. Links y texto verde: `brand-ink`. Bordes del botón primario, barras y series: `olive` |
| Vidrio | `glass-fill`, `glass-fill-strong`, `glass-border`, `glass-dark`, `on-dark` | Ver “Vidrio” abajo |
| Aurora | `aurora-lime`, `aurora-sand`, `aurora-olive` | Manchas difuminadas del fondo. Solo decoración |
| Estados | `success-*`, `warning-*`, `danger-*`, `info-*`, `neutral-*` | Pares `-bg` / `-fg`. El `-fg` va sobre su `-bg` o sobre `surface` |
| Gráficos | `chart-1` a `chart-4` | En ese orden; una sola serie = `chart-1` |

Reglas:

- `brand` (#BDD97F) es solo relleno y siempre lleva texto `ink` (12:1). Sobre fondos claros mide 1.4:1: nunca para texto, líneas, barras ni íconos. Para eso están `brand-ink` (texto) y `olive` (barras y series).
- El botón primario es lima con texto `ink` y un borde de 1px en `olive`: el texto da 12:1 y el borde (4:1) delimita la forma sobre el crema. El marrón oscuro es el color del texto y del menú lateral; no se usa en botones.
- El éxito y la marca son ambos verdosos: distinguí el estado con su palabra o con un ícono de check, nunca solo con el color.
- Las series de un gráfico difieren en luminosidad (oliva, ámbar, marrón oscuro, lima), no solo en tono.

## Vidrio

El destello de glassmorphism sale de cinco ingredientes juntos. Si falta uno, deja de parecer vidrio.

1. **Un fondo con color detrás**: el aurora (abajo). Sobre `bg` liso el vidrio no se nota.
2. **Relleno translúcido**: `glass-fill` (o `glass-fill-strong` si hay mucho texto).
3. **Desenfoque**: `backdrop-filter: blur(var(--blur-md)) saturate(140%)`.
4. **Canto iluminado**: `border: 1px solid var(--glass-border)`.
5. **Sombra suave con luz arriba**: `box-shadow: var(--shadow-glass)`.

```css
.glass {
  background: var(--glass-fill);
  -webkit-backdrop-filter: blur(var(--blur-md)) saturate(140%);
  backdrop-filter: blur(var(--blur-md)) saturate(140%);
  border: 1px solid var(--glass-border);
  box-shadow: var(--shadow-glass);
  border-radius: var(--radius-xl);
}

.glass-dark { background: var(--glass-dark); color: var(--on-dark); }

.aurora {
  background-color: var(--bg);
  background-image:
    radial-gradient(520px 420px at 8% 6%, var(--aurora-sand), transparent 70%),
    radial-gradient(640px 520px at 92% 10%, var(--aurora-lime), transparent 70%),
    radial-gradient(560px 460px at 70% 96%, var(--aurora-olive), transparent 70%);
}
```

Dónde sí: sidebar (`glass-dark` con `blur-lg`), tarjeta métrica protagonista, panel lateral de resumen, drawers, menús flotantes.
Dónde no: tablas, formularios, inputs, filas de listas largas, texto corrido. Ahí va `surface` sólida con `border` y `shadow-sm`.
Texto sobre vidrio: `ink` y `ink-muted`; `ink-subtle` no, porque sobre el lima del aurora no llega a 4.5:1.
Si el navegador no soporta `backdrop-filter`, el relleno sube a `glass-fill-strong` y el panel sigue legible.

## Tipografía

Dos familias de Google Fonts: **Outfit** (display) para títulos y cifras, **DM Sans** para todo el texto. Outfit aporta geometría y calidez; DM Sans mantiene la lectura cómoda en tablas y formularios.

- `display` 40/44 — saludo de inicio. Uno por vista y solo en pantallas de inicio.
- `page-title` 28/34 — título de página (h1).
- `section-title` 20/28 — secciones y paneles (h2).
- `card-title` 16/24 — tarjetas y filas destacadas.
- `body` 14/20, `body-strong`, `small` 13/18, `caption` 12/16.
- `overline` 11/16 mayúsculas +0.08em — etiquetas de grupo y métricas.
- `metric` 36/40 y `metric-sm` 18/26 — cifras, siempre tabulares.

## Espaciado, radios y sombras

- Escala de 4px: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 48. Nada fuera de la escala.
- Radios generosos: `radius-md` 12 en controles, `radius-lg` 16 en tarjetas sólidas, `radius-xl` 24 en vidrio y modales, `radius-2xl` 32 en el contenedor principal, `radius-full` en avatares y píldoras.
- Controles: alto 40 por defecto, 32 en filtros y filas, 44 en la acción principal y en todo lo táctil.
- Layout: sidebar flotante de 264px con 16px de margen; contenido con 32px de padding y máximo 1320px; 24px entre bloques.
- Sombras: `shadow-sm` + borde en tarjetas sólidas; `shadow-glass` en vidrio; `shadow-md` en flotantes; `shadow-lg` en modales. Nunca sombras de color.

## Estados de interacción

- Hover: superficies a `surface-muted`; botón primario y superficies lima a `brand-hover`; vidrio a `glass-fill-strong`.
- Foco de teclado: outline sólido de 2px en `focus-ring` con 2px de separación. Nunca se quita.
- Deshabilitado: opacidad 45 % y cursor `not-allowed`.
- Transiciones: 150 ms ease en color, fondo y sombra. Sin animaciones de entrada en tablas. Respetá `prefers-reduced-motion`.

## Componentes

Botón primario (`brand`, texto `ink`, borde `olive`, radio `radius-md`), secundario (`surface`, borde `border-strong`), fantasma (texto `brand-ink`). Badge: relleno suave `*-bg`, texto `*-fg`, sin borde, `radius-sm`, sentence case. Tarjeta sólida: `surface`, `border`, `radius-lg`, `shadow-sm`. Tarjeta de vidrio: receta de arriba. Navegación activa: píldora `brand` (lima) con texto `ink` sobre el sidebar de vidrio oscuro (`glass-dark`).

## Iconografía

Lucide, trazo de 1.75–2px, `currentColor`. 16px en botones y badges; 20px en navegación y tarjetas métricas. El ícono acompaña al texto; solo va solo en botones con `aria-label`.

## Accesibilidad

- Texto 4.5:1 (3:1 desde 24px), bordes de control y foco 3:1, medidos contra el fondo real, también sobre vidrio.
- Objetivos táctiles de 44px.
- El color nunca es el único portador de información.
- Respetá `prefers-reduced-transparency`: pasá todo el vidrio a `surface` sólida.
