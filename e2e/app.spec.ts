import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

/** Quarta-feira, 11/03/2026, 10:20 em São Paulo: deixa a agenda igual em qualquer execução. */
const NOW = new Date('2026-03-11T10:20:00-03:00')

let problems: string[]

test.beforeEach(async ({ page }) => {
  problems = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`)
  })
  await page.clock.setFixedTime(NOW)
  await page.goto('./')
})

test.afterEach(() => {
  // Pega, entre outras coisas, arquivo pedido fora do caminho /agenda-zap/.
  expect(problems).toEqual([])
})

const chat = (page: Page) => page.getByRole('log', { name: 'Mensagens' })
const agenda = (page: Page) => page.getByRole('region', { name: 'Horários da semana' })

async function send(page: Page, text: string) {
  await page.getByLabel('Mensagem do cliente').fill(text)
  await page.getByRole('button', { name: 'Enviar' }).click()
}

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([])
}

test('marca um horário pela conversa e ele aparece na agenda', async ({ page }) => {
  await expect(page.getByText('Demonstração: nenhuma mensagem real é enviada')).toBeVisible()
  await send(page, 'quero marcar uma consulta amanhã às 16h para o Faro')

  await expect(chat(page)).toContainText('Marcado: Consulta veterinária de Faro')
  await expect(agenda(page)).toContainText('Faro')
  await expect(page.getByRole('region', { name: 'Registro do atendente' })).toContainText('criar_agendamento')

  await page.reload()
  await expect(agenda(page)).toContainText('Faro')
})

test('recusa horário ocupado e reserva uma alternativa', async ({ page }) => {
  await page.getByRole('button', { name: 'Horário ocupado' }).click()

  await expect(chat(page)).toContainText('Esse horário já está ocupado')
  await expect(chat(page)).toContainText('3)')
  await expect(chat(page)).toContainText('Marcado: Banho de Mel')
})

test('passa para uma pessoa depois de duas perguntas fora da base', async ({ page }) => {
  await page.getByRole('button', { name: 'Pergunta fora da base' }).click()

  const notice = page.getByRole('alert')
  await expect(notice).toContainText('duas falhas seguidas')
  await expect(notice).toContainText('Resumo para a equipe')
  await expectAccessible(page)
})

test('envia o lembrete da véspera e confirma', async ({ page }) => {
  await page.getByRole('button', { name: 'Avançar para a véspera' }).click()
  await expect(chat(page)).toContainText('Lembrete:')
  await page.getByRole('button', { name: 'Responder SIM' }).click()
  await expect(chat(page)).toContainText('Sim, está confirmado')
})

test('hesitação não cancela e o lembrete não se repete', async ({ page }) => {
  await send(page, 'cancela a consulta do Thor')
  await send(page, 'claro que não')
  await expect(chat(page)).toContainText('mantive o horário')
  await expect(chat(page)).not.toContainText('Cancelado:')

  const advance = page.getByRole('button', { name: 'Avançar para a véspera' })
  await advance.click()
  await advance.click()
  await expect(page.getByText('O lembrete já foi enviado')).toBeVisible()
  await expect(chat(page).getByText('Lembrete:', { exact: false })).toHaveCount(1)
  await send(page, 'não entendi')
  await expect(chat(page)).toContainText('Não mudei nada na sua reserva')
})

test('aplica a prova e mostra as falhas com a conversa', async ({ page }) => {
  await page.getByRole('link', { name: 'Prova do robô' }).click()
  await page.getByRole('button', { name: 'Aplicar a prova' }).click()

  await expect(page.getByText('Nota geral')).toBeVisible()
  await expect(page.getByText('58 de 58 casos')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Falhas (3)' })).toBeVisible()
  await expect(page.getByText('quero marcar uma consuta quinta de manhã').first()).toBeVisible()
  await expectAccessible(page)
})

test('a mudança na base reflete no chat', async ({ page }) => {
  await page.getByRole('link', { name: 'Base do negócio' }).click()
  await page.getByRole('group', { name: 'Banho', exact: true }).getByLabel('Preço (R$)').fill('83,50')
  await page.getByRole('button', { name: 'Salvar alterações' }).click()
  await expect(page.getByText('Salvo. O atendente já usa a nova base.')).toBeVisible()

  await page.getByRole('link', { name: 'Atendimento' }).click()
  await send(page, 'quanto custa o banho?')
  await expect(chat(page)).toContainText('83,50')
})

for (const [hash, heading] of [
  ['#/atendimento', 'Atendimento'],
  ['#/prova', 'Prova do robô'],
  ['#/base', 'Base do negócio'],
  ['#/como-funciona', 'Como funciona'],
] as const) {
  test(`sem violações de acessibilidade em ${hash}`, async ({ page }) => {
    await page.goto(`./${hash}`)
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeAttached()
    await expectAccessible(page)
  })
}

test.describe('no celular', () => {
  test.use({ viewport: { width: 375, height: 740 }, hasTouch: true })

  test('a tabela da prova não parte palavras ao meio', async ({ page }) => {
    await page.goto('./#/prova')
    // Fonte mais larga, como a de quem não tem as fontes do Windows.
    await page.addStyleTag({ content: '* { font-family: Verdana, sans-serif !important; line-height: 1.55 !important; }' })
    await page.getByRole('button', { name: 'Aplicar a prova' }).click()
    await page.getByRole('button', { name: 'Falhas (3)' }).waitFor()

    const broken = await page.locator('table th, table td').evaluateAll((cells) =>
      cells.flatMap((cell) => {
        const node = cell.firstChild
        if (!(node instanceof Text)) return []
        return [...node.data.matchAll(/[^\s-]+/g)].flatMap((word) => {
          const range = document.createRange()
          range.setStart(node, word.index)
          range.setEnd(node, word.index + word[0].length)
          return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1 ? [word[0]] : []
        })
      }),
    )
    expect(broken).toEqual([])
  })

  test('usa abas e não rola para os lados', async ({ page }) => {
    const noSideScroll = () =>
      expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth))
        .toBeLessThanOrEqual(0)

    await expect(chat(page)).toBeVisible()
    // O campo de mensagem aparece sem rolar a página.
    await expect(page.getByLabel('Mensagem do cliente')).toBeInViewport({ ratio: 1 })
    await expect(agenda(page)).toBeHidden()
    await noSideScroll()

    await page.getByRole('button', { name: 'Marcar', exact: true }).click()
    await expect(chat(page)).toContainText('Marcado')

    await page.getByRole('button', { name: 'Agenda', exact: true }).click()
    await expect(agenda(page)).toContainText('Bidu')
    await expect(chat(page)).toBeHidden()
    await noSideScroll()
    await expectAccessible(page)

    await page.getByRole('button', { name: 'O que o atendente fez' }).click()
    await expect(page.getByRole('region', { name: 'Registro do atendente' })).toBeVisible()
    await noSideScroll()

    for (const name of ['Prova do robô', 'Base do negócio', 'Como funciona']) {
      await page.getByRole('link', { name }).click()
      await noSideScroll()
    }
    await page.getByRole('link', { name: 'Base do negócio' }).click()
    await noSideScroll()
    await expectAccessible(page)
  })
})
