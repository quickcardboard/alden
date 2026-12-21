// Tailwind is compiled at build time (scripts/build.mjs) instead of in the
// browser. It scans every source file for class names, so class names must
// appear whole in the source: write 'text-red-500', never 'text-' + color.
module.exports = {
  content: ['./src/**/*.{html,js}'],
  darkMode: 'media',
  theme: { extend: {} },
  plugins: [],
};
