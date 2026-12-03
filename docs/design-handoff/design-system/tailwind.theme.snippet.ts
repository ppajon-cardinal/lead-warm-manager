// Fragmento para tailwind.config.ts: mapea los tokens de Cardinal Bosque a clases de Tailwind.
// Requiere haber importado design-system/tokens.css (por ejemplo desde app/globals.css).
// Ejemplos de uso: bg-brand, text-ink, border-border, rounded-xl2, shadow-glass.

const cardinalBosque = {
  colors: {
    "bg": "var(--bg)",
    "surface": "var(--surface)",
    "surface-muted": "var(--surface-muted)",
    "glass-fill": "var(--glass-fill)",
    "glass-fill-strong": "var(--glass-fill-strong)",
    "glass-border": "var(--glass-border)",
    "glass-dark": "var(--glass-dark)",
    "on-dark": "var(--on-dark)",
    "aurora-lime": "var(--aurora-lime)",
    "aurora-sand": "var(--aurora-sand)",
    "aurora-olive": "var(--aurora-olive)",
    "border": "var(--border)",
    "border-strong": "var(--border-strong)",
    "ink": "var(--ink)",
    "ink-muted": "var(--ink-muted)",
    "ink-subtle": "var(--ink-subtle)",
    "brand": "var(--brand)",
    "brand-hover": "var(--brand-hover)",
    "brand-soft": "var(--brand-soft)",
    "brand-ink": "var(--brand-ink)",
    "on-brand": "var(--on-brand)",
    "olive": "var(--olive)",
    "focus-ring": "var(--focus-ring)",
    "neutral-bg": "var(--neutral-bg)",
    "neutral-fg": "var(--neutral-fg)",
    "info-bg": "var(--info-bg)",
    "info-fg": "var(--info-fg)",
    "success-bg": "var(--success-bg)",
    "success-fg": "var(--success-fg)",
    "warning-bg": "var(--warning-bg)",
    "warning-fg": "var(--warning-fg)",
    "danger-bg": "var(--danger-bg)",
    "danger-fg": "var(--danger-fg)",
    "chart-1": "var(--chart-1)",
    "chart-2": "var(--chart-2)",
    "chart-3": "var(--chart-3)",
    "chart-4": "var(--chart-4)",
  },
  borderRadius: {
    xs: "var(--radius-xs)", sm: "var(--radius-sm)", md: "var(--radius-md)",
    lg: "var(--radius-lg)", xl: "var(--radius-xl)", "2xl": "var(--radius-2xl)",
  },
  boxShadow: {
    xs: "var(--shadow-xs)", sm: "var(--shadow-sm)", glass: "var(--shadow-glass)",
    md: "var(--shadow-md)", lg: "var(--shadow-lg)",
  },
  backdropBlur: { sm: "var(--blur-sm)", md: "var(--blur-md)", lg: "var(--blur-lg)" },
  fontFamily: { display: "var(--font-display)", sans: "var(--font-sans)" },
};

// En tailwind.config.ts:  theme: { extend: cardinalBosque }
export default cardinalBosque;
