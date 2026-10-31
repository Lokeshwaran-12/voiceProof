/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        serif: ['"DM Serif Display"', 'Georgia', 'serif'],
        sans:  ['"Inter"', 'system-ui', 'sans-serif'],
      },
      colors: {
        cream:  '#f9f8f6',
        ink:    '#0a0a0a',
        muted:  '#6b6560',
        border: '#e2ded7',
        pass:   '#16a34a',
        block:  '#dc2626',
        vp: {
          orange: '#f97316',
          violet: '#7c3aed',
          peach:  '#fde8d0',
          lavender: '#f3e8ff',
        },
      },
      animation: {
        'fade-in':   'fadeIn 0.5s ease forwards',
        'slide-up':  'slideUp 0.45s ease forwards',
        'pulse-dot': 'pulseDot 2s ease-in-out infinite',
        'spin-slow': 'spin 2.5s linear infinite',
        'fill-bar':  'fillBar 1s ease forwards',
      },
      keyframes: {
        fadeIn:  { '0%': { opacity: 0 }, '100%': { opacity: 1 } },
        slideUp: { '0%': { opacity: 0, transform: 'translateY(18px)' }, '100%': { opacity: 1, transform: 'translateY(0)' } },
        pulseDot: { '0%,100%': { transform: 'scale(1)', opacity: 1 }, '50%': { transform: 'scale(1.5)', opacity: 0.5 } },
        fillBar:  { '0%': { width: '0%' }, '100%': { width: 'var(--bar-w)' } },
      },
    },
  },
  plugins: [],
}

