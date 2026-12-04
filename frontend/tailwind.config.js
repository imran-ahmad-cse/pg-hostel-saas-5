const c = (v) => `rgb(var(--${v}) / <alpha-value>)`;
/** Danger Red theme: every colour is a CSS variable (see src/index.css) so light/dark share one palette. */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { sans: ['Figtree', 'ui-sans-serif', 'system-ui', 'Segoe UI', 'Roboto', 'sans-serif'] },
      colors: {
        brand: { 50: c('brand-50'), 100: c('brand-100'), 500: c('brand-500'), 600: c('brand-600'), 700: c('brand-700'), 800: c('brand-800') },
        bg: c('bg'), surface: c('surface'), line: c('line'), ink: c('ink'), muted: c('muted'),
      },
    },
  },
  plugins: [],
};
