import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // O site é publicado em https://<usuario>.github.io/agenda-zap/
  base: '/agenda-zap/',
  plugins: [react()],
  test: {
    environment: 'node',
    // Os testes de tela digitam tecla a tecla: em máquina lenta passam dos 5 s padrão.
    testTimeout: 20_000,
    include: ['tests/**/*.test.{ts,tsx}'],
    css: { modules: { classNameStrategy: 'non-scoped' } },
  },
})
