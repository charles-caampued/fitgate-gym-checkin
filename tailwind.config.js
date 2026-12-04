/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./views/**/*.ejs', './public/js/**/*.js', './src/config/**/*.js'],
  theme: {
    extend: {
      colors: {
        onyx: '#090909',
        charcoal: '#1c1c1c',
        graphite: '#2a2a28',
        steel: { DEFAULT: '#888888', light: '#b4b4ae' },
        offwhite: '#f5f5f0',
        volt: { DEFAULT: '#dfff00', dim: '#b8d100' },
        danger: '#ff6b5b',
      },
      fontFamily: {
        sans: ['"Archivo Variable"', 'Archivo', '"Helvetica Neue"', 'Arial', 'system-ui', 'sans-serif'],
        figure: ['"Big Shoulders Display Variable"', '"Arial Narrow"', 'sans-serif'],
      },
      borderColor: {
        rule: 'rgba(245, 245, 240, 0.14)',
      },
    },
  },
  plugins: [],
};
