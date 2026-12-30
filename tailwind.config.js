/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  future: { hoverOnlyWhenSupported: true },
  content: ['./index.html', './src/**/*.{vue,ts}'],
  theme: { extend: { fontFamily: { sans: ['Inter', 'ui-sans-serif', 'system-ui', '"Noto Sans TC"', 'sans-serif'] } } },
  plugins: [],
}
