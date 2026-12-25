/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // ニュートラルな無彩色グレー（青みスレートを排した実用品トーン）
        slate: {
          50: '#fafafa',
          100: '#f4f4f5',
          200: '#e4e4e7',
          300: '#d4d4d8',
          400: '#a1a1aa',
          500: '#71717a',
          600: '#52525b',
          700: '#3f3f46',
          800: '#27272a',
          900: '#18181b',
          950: '#09090b',
        },
        dark: {
          950: '#070708',
          900: '#0b0b0d',
          850: '#131316',
          800: '#1a1a1f',
          750: '#222228',
          700: '#2b2b33',
          600: '#3e3e48',
        },
        brand: {
          neon: '#34d399',     // 落ち着いたエメラルド（完了・ステータス用）
          accent: '#10b981',   // 控えめなグリーンアクセント
          dim: 'rgba(52, 211, 153, 0.12)',
        }
      },
      spacing: {
        'safe-top': 'env(safe-area-inset-top)',
        'safe-bottom': 'env(safe-area-inset-bottom)',
      }
    },
  },
  plugins: [],
}
