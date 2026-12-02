/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        paper: v('paper'),
        surface: v('surface'),
        'surface-2': v('surface-2'),
        'surface-3': v('surface-3'),
        thumb: v('thumb'),
        accent: v('accent-ink'),
        bone: v('bone'),
        ash: v('ash'),
        slate: Object.fromEntries(
          [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((n) => [n, v(`slate-${n}`)])
        ),
        cardinal: {
          50: v('cardinal-50'),
          100: v('cardinal-100'),
          200: v('cardinal-200'),
          500: '#9E1B22',
          600: '#8F161D',
          700: '#701116',
          800: '#5C0D12',
          900: '#42090C',
        },
        gold: {
          400: '#F59E0B',
          500: '#D97706',
          600: '#C98204',
        },
        hig: {
          accent: 'var(--hig-accent)',
          'accent-hover': 'var(--hig-accent-hover)',
          'accent-fill': 'var(--hig-accent-fill)',
          'accent-tint': 'var(--hig-accent-tint)',
          gold: 'var(--hig-gold)',
          'gold-tint': 'var(--hig-gold-tint)',
          blue: 'var(--hig-blue)',
          green: 'var(--hig-green)',
          orange: 'var(--hig-orange)',
          red: 'var(--hig-red)',
          bg: 'var(--hig-bg-primary)',
          grouped: 'var(--hig-bg-grouped)',
          elevated: 'var(--hig-bg-elevated)',
          secondary: 'var(--hig-bg-secondary)',
          tertiary: 'var(--hig-bg-tertiary)',
          label: 'var(--hig-label-primary)',
          'label-secondary': 'var(--hig-label-secondary)',
          'label-tertiary': 'var(--hig-label-tertiary)',
          separator: 'var(--hig-separator)',
          glass: 'var(--hig-glass-bg)',
        },
        amber: {
          50: v('amber-50'),
          200: v('amber-200'),
          700: v('amber-700'),
          800: v('amber-800'),
          900: v('amber-900'),
        },
        rose: {
          50: v('rose-50'),
          200: v('rose-200'),
          700: v('rose-700'),
          800: v('rose-800'),
        },
        emerald: {
          50: v('emerald-50'),
          100: v('emerald-100'),
          200: v('emerald-200'),
          700: v('emerald-700'),
          800: v('emerald-800'),
          900: v('emerald-900'),
        },
        red: {
          50: v('red-50'),
          200: v('red-200'),
          600: v('red-600'),
          700: v('red-700'),
        },
      },
      fontFamily: {
        sans: ['var(--hig-font-text)', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
        display: ['var(--hig-font-display)', '-apple-system', 'BlinkMacSystemFont', 'system-ui', 'sans-serif'],
        mono: ['var(--hig-font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        '4xl': '28px',
        'hig-xs': 'var(--hig-radius-xs)',
        'hig-sm': 'var(--hig-radius-sm)',
        'hig-md': 'var(--hig-radius-md)',
        'hig-lg': 'var(--hig-radius-lg)',
        'hig-xl': 'var(--hig-radius-xl)',
        'hig-pill': 'var(--hig-radius-pill)',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        lift: 'var(--shadow-lift)',
        thumb: 'var(--shadow-thumb)',
        'hig-glass': 'var(--hig-glass-specular), var(--hig-glass-shadow)',
        'hig-card': 'var(--hig-shadow-card)',
        'hig-card-hover': 'var(--hig-shadow-card-hover)',
        'hig-sheet': 'var(--hig-shadow-sheet)',
      },
      minHeight: {
        touch: 'var(--hig-touch-min)',
      },
      minWidth: {
        touch: 'var(--hig-touch-min)',
      },
      transitionTimingFunction: {
        DEFAULT: 'cubic-bezier(0.22, 1, 0.36, 1)',
        apple: 'cubic-bezier(0.22, 1, 0.36, 1)',
        'hig-spring': 'var(--hig-ease-spring)',
        'hig-snappy': 'var(--hig-ease-snappy)',
      },
      transitionDuration: {
        DEFAULT: '220ms',
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(6px)' },
          to: { opacity: '1', transform: 'translateY(0)' },
        },
        'overlay-in': {
          from: { opacity: '0' },
          to: { opacity: '1' },
        },
        'sheet-in': {
          from: { opacity: '0', transform: 'translateY(20px) scale(0.985)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'toast-in': {
          from: { opacity: '0', transform: 'translateY(14px) scale(0.97)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'trail-drift': {
          '0%, 100%': { transform: 'translate3d(0, 0, 0) scale(1)' },
          '50%': { transform: 'translate3d(10px, -6px, 0) scale(1.02)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 320ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'overlay-in': 'overlay-in 220ms ease-out both',
        'sheet-in': 'sheet-in 380ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'toast-in': 'toast-in 340ms cubic-bezier(0.22, 1, 0.36, 1) both',
        'trail-drift': 'trail-drift 16s ease-in-out infinite',
      },
    },
  },
  plugins: [],
};
