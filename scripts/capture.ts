/**
 * Gera as imagens de docs/ a partir do site compilado: `npm run capturas`.
 * O relógio do navegador é fixado para as imagens saírem iguais em qualquer dia.
 */
import { writeFileSync } from 'node:fs'
import { chromium, type Page } from '@playwright/test'
import gifenc from 'gifenc'
import { PNG } from 'pngjs'
import { preview } from 'vite'

const { GIFEncoder, quantize, applyPalette } = gifenc
const NOW = new Date('2026-03-11T10:20:00-03:00')

async function open(page: Page, url: string): Promise<void> {
  await page.clock.setFixedTime(NOW)
  await page.goto(url)
}

/** Espera o roteiro terminar: o número de mensagens do atendente para de mudar. */
async function settle(page: Page, replies: number): Promise<void> {
  await page.locator('[role="log"] > div').nth(replies - 1).waitFor()
  await page.waitForTimeout(400)
}

async function main(): Promise<void> {
  const server = await preview({ preview: { port: 4311, strictPort: true } })
  const url = 'http://localhost:4311/agenda-zap/'
  const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' })
  const context = (width: number, height: number) =>
    browser.newContext({
      viewport: { width, height },
      locale: 'pt-BR',
      timezoneId: 'America/Sao_Paulo',
    })

  try {
    const desktop = await (await context(1366, 800)).newPage()
    await open(desktop, url)
    await desktop.getByRole('button', { name: 'Horário ocupado' }).click()
    await settle(desktop, 4)
    await desktop.screenshot({ path: 'docs/atendimento.png' })

    await desktop.getByRole('link', { name: 'Prova do robô' }).click()
    await desktop.getByRole('button', { name: 'Aplicar a prova' }).click()
    await desktop.getByText('Nota geral').waitFor()
    await desktop.screenshot({ path: 'docs/prova.png' })

    const phone = await (await context(390, 780)).newPage()
    await open(phone, url)
    await phone.getByRole('button', { name: 'Urgência' }).click()
    await phone.getByRole('alert').waitFor()
    await phone.waitForTimeout(300)
    await phone.screenshot({ path: 'docs/celular.png' })

    // GIF: um quadro a cada mensagem do roteiro "Marcar".
    const small = await (await context(1120, 740)).newPage()
    await open(small, url)
    const gif = GIFEncoder()
    const frame = async (delay: number) => {
      const png = PNG.sync.read(await small.screenshot())
      const rgba = new Uint8Array(png.data)
      const palette = quantize(rgba, 128)
      gif.writeFrame(applyPalette(rgba, palette), png.width, png.height, { palette, delay })
    }
    await frame(1200)
    await small.getByRole('button', { name: 'Marcar', exact: true }).click()
    for (let messages = 1; messages <= 8; messages += 1) {
      await small.locator('[role="log"] > div').nth(messages - 1).waitFor()
      await small.waitForTimeout(150)
      await frame(messages === 8 ? 4000 : messages % 2 ? 700 : 1500)
    }
    gif.finish()
    writeFileSync('docs/demo.gif', gif.bytes())
  } finally {
    await browser.close()
    await new Promise<void>((resolve) => server.httpServer.close(() => resolve()))
  }
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
