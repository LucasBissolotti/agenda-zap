// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { App } from '../../src/app/App'
import { parsePrice } from '../../src/app/screens/BaseEditor'
import { createDemoStore, STORAGE_KEY } from '../../src/app/store'

const NOW = new Date('2026-03-11T13:20:00Z')
const newStore = () => createDemoStore({ storage: window.localStorage, realNow: () => NOW })

beforeEach(() => {
  window.localStorage.clear()
  window.location.hash = ''
})
afterEach(cleanup)

async function send(text: string) {
  await userEvent.type(screen.getByLabelText('Mensagem do cliente'), `${text}{Enter}`)
}

const chat = () => within(screen.getByRole('log'))

describe('tela de atendimento', () => {
  it('responde no chat e registra o que o atendente fez', async () => {
    render(<App store={newStore()} scriptDelayMs={0} />)
    await send('quanto custa a consulta?')
    await chat().findByText(/Consulta veterinária: R\$/)
    expect(chat().getByText(/Fonte: Serviços e preços/)).toBeInTheDocument()
    const panel = screen.getByRole('region', { name: 'Registro do atendente' })
    expect(within(panel).getByText('intenção: preço')).toBeInTheDocument()
    expect(within(panel).getByText('consultar_base')).toBeInTheDocument()
  })

  it('o roteiro de urgência mostra o aviso com resumo', async () => {
    render(<App store={newStore()} scriptDelayMs={0} />)
    await userEvent.click(screen.getByRole('button', { name: 'Urgência' }))
    const notice = await screen.findByRole('alert')
    expect(notice).toHaveTextContent('urgência')
    expect(notice).toHaveTextContent('Resumo para a equipe')
  })

  it('preserva a conversa ao recarregar e zera no reinício', async () => {
    const first = render(<App store={newStore()} />)
    await send('qual o endereço?')
    await chat().findByText(/Rua das Amostras/)
    first.unmount()

    render(<App store={newStore()} />)
    expect(chat().getByText(/Rua das Amostras/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Reiniciar demo' }))
    expect(chat().getByText(/Nenhuma mensagem ainda/)).toBeInTheDocument()
  })

  it('ignora armazenamento corrompido', () => {
    for (const bad of ['{', '{"versao":1}', 'null']) {
      window.localStorage.setItem(STORAGE_KEY, bad)
      expect(newStore().getState().mensagens).toEqual([])
    }
  })

  it('avisa quando não há o que lembrar', async () => {
    const store = newStore()
    await store.send('cancelar a consulta do Thor')
    await store.send('sim')
    render(<App store={store} />)
    await userEvent.click(screen.getByRole('button', { name: 'Avançar para a véspera' }))
    expect(screen.getByText(/Não há reserva pendente/)).toBeInTheDocument()
  })

  it('avisa que o lembrete já foi, anuncia a quem vem de outra aba e limpa na conversa nova', async () => {
    render(<App store={newStore()} />)
    const advance = () =>
      userEvent.click(screen.getByRole('button', { name: 'Avançar para a véspera' }))
    const announced = () => screen.queryAllByRole('status').map((node) => node.textContent)

    await advance()
    expect(screen.getByRole('button', { name: 'Sem resposta: liberar horário' })).toBeInTheDocument()

    await advance()
    expect(chat().getByText(/O lembrete já foi enviado/)).toBeInTheDocument()
    expect(announced().join('')).toBe('')

    await userEvent.click(screen.getByRole('button', { name: 'Agenda' }))
    await advance()
    expect(announced().join('')).toMatch(/O lembrete já foi enviado/)

    await userEvent.click(screen.getByRole('button', { name: 'Nova conversa' }))
    expect(chat().queryByText(/O lembrete já foi enviado/)).not.toBeInTheDocument()
    expect(announced().join('')).toBe('')
  })
})

describe('agenda em semana de feriado', () => {
  it('mostra o dia como fechado', () => {
    const store = createDemoStore({ realNow: () => new Date('2026-12-22T13:00:00Z') })
    render(<App store={store} />)
    const week = within(screen.getByRole('region', { name: 'Horários da semana' }))
    const christmas = week.getByRole('heading', { name: /25\/12/ }).parentElement!
    expect(christmas).toHaveTextContent('Feriado Natal: fechado')
    expect(christmas).not.toHaveTextContent('sem horários marcados')
    expect(within(christmas).queryAllByRole('listitem')).toEqual([])
  })
})

describe('base do negócio', () => {
  it('o preço salvo aparece no chat', async () => {
    window.location.hash = '#/base'
    render(<App store={newStore()} />)
    const group = screen.getByRole('group', { name: 'Consulta veterinária' })
    const price = within(group).getByLabelText('Preço (R$)')
    await userEvent.clear(price)
    await userEvent.type(price, '189,90')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(screen.getByText('Salvo. O atendente já usa a nova base.')).toBeInTheDocument()

    window.location.hash = '#/atendimento'
    await waitFor(() => screen.getByLabelText('Mensagem do cliente'))
    await send('quanto custa a consulta?')
    await chat().findByText(/189,90/)
  })

  it('uma pergunta nova passa a ser respondida', async () => {
    window.location.hash = '#/base'
    const store = newStore()
    render(<App store={store} />)
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar pergunta' }))
    const group = within(screen.getByRole('group', { name: 'Nova pergunta' }))
    await userEvent.type(group.getByLabelText('Assunto'), 'Estacionamento')
    const added = within(screen.getByRole('group', { name: 'Estacionamento' }))
    await userEvent.type(added.getByLabelText('Pergunta'), 'Tem estacionamento?')
    await userEvent.type(added.getByLabelText('Resposta'), 'Há duas vagas na porta.')
    await userEvent.type(added.getByLabelText(/Palavras que acionam/), 'estacionamento, vaga na porta')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    await store.send('tem estacionamento?')
    expect(store.getState().mensagens.at(-1)?.texto).toBe('Há duas vagas na porta.')
  })

  it('refaz a agenda antiga sem perder a base editada', async () => {
    const first = newStore()
    const base = structuredClone(first.getState().base)
    base.servicos[0]!.precoCentavos = 12345
    first.updateBase(base)

    const later = createDemoStore({
      storage: window.localStorage,
      realNow: () => new Date('2026-04-15T13:00:00Z'),
    })
    expect(later.getState().base.servicos[0]!.precoCentavos).toBe(12345)
    expect(later.getState().agendamentos.some((a) => a.inicio > '2026-04-15')).toBe(true)
  })

  it('não perde a edição não salva ao trocar de tela', async () => {
    window.location.hash = '#/base'
    render(<App store={newStore()} />)
    const price = () =>
      within(screen.getByRole('group', { name: 'Banho' })).getByLabelText('Preço (R$)')
    await userEvent.clear(price())
    await userEvent.type(price(), '99')
    expect(screen.getByText('Há alterações não salvas.')).toBeInTheDocument()

    window.location.hash = '#/atendimento'
    await waitFor(() => screen.getByLabelText('Mensagem do cliente'))
    window.location.hash = '#/base'
    await waitFor(() => screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(price()).toHaveValue('99')

    await userEvent.click(screen.getByRole('button', { name: 'Reiniciar demo' }))
    expect(price()).toHaveValue('70,00')
  })

  it('não salva valor inválido', async () => {
    window.location.hash = '#/base'
    const store = newStore()
    render(<App store={store} />)
    const group = screen.getByRole('group', { name: 'Banho' })
    await userEvent.clear(within(group).getByLabelText('Preço (R$)'))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Banho, preço: preço inválido')
    expect(store.getState().base.servicos.find((s) => s.id === 'banho')?.precoCentavos).toBe(7000)
  })

  it.each([
    ['150', 15000],
    ['150,5', 15050],
    ['R$ 1.234,56', 123456],
    ['', -1],
    ['12.5', -1],
    ['abc', -1],
  ])('lê o preço "%s"', (text, cents) => {
    expect(parsePrice(text)).toBe(cents)
  })
})

describe('prova e explicação', () => {
  it('aplica a prova e abre as falhas com a conversa', async () => {
    window.location.hash = '#/prova'
    render(<App store={newStore()} />)
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar a prova' }))
    await screen.findByText('Nota geral', {}, { timeout: 15000 })
    expect(screen.getByText('p39')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Todos/ }))
    expect(screen.getAllByText('só intenção e desfecho', { selector: '.badge' })).toHaveLength(15)
  }, 20000)

  it('explica o que é simulado', () => {
    window.location.hash = '#/como-funciona'
    render(<App store={newStore()} />)
    expect(screen.getByRole('heading', { name: 'O que é simulado' })).toBeInTheDocument()
  })
})
