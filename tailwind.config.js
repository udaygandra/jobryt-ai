/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './public/**/*.html',
    './public/js/**/*.js'
  ],
  theme: {
    extend: {
      backdropBlur: {
        xs: '2px'
      },
      width: {
        '4.5': '1.125rem',
        '5.5': '1.375rem',
        '84': '21rem'
      },
      height: {
        '4.5': '1.125rem',
        '5.5': '1.375rem'
      },
      padding: {
        '0.2': '0.05rem'
      },
      boxShadow: {
        xs: '0 1px 2px 0 rgba(0, 0, 0, 0.05)'
      }
    }
  },
  plugins: []
};
