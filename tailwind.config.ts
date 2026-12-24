import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        espresso: {
          950: '#24150C',
          900: '#3B2416',
          800: '#543523',
          700: '#6F4832',
        },
        amber: {
          roast: '#C46D2D',
          dark: '#A55720',
          soft: '#F5E4D3',
        },
        cream: {
          50: '#FFFCF8',
          100: '#FBF6F0',
          200: '#F1E6D8',
          300: '#E2D0BA',
        },
        sage: {
          600: '#2E6F56',
          100: '#E4F2EC',
        },
        terracotta: {
          600: '#B43E2F',
          100: '#FCE9E6',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
    },
  },
  plugins: [],
};

export default config;
