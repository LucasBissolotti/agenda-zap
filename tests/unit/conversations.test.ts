import { describe, expect, it } from 'vitest'
import { advanceToEve, releaseUnconfirmed } from '../../src/core/reminders'
import { createDefaultBase, EVAL_NOW } from '../../src/core/seed'
import { setup } from './helpers'

describe('marcar', () => {
  it('coleta serviço, dia, horário e nome do pet antes de reservar', async () => {
    const t = setup()
    expect(await t.say('quero marcar um horário')).toContain('Qual serviço')
    expect(await t.say('consulta')).toContain('Para qual dia')
    expect(await t.say('quinta de manhã')).toContain('1)')
    expect(await t.say('a segunda opção')).toContain('nome do pet')
    expect(t.mine()).toHaveLength(3)
    expect(await t.say('é o Faro')).toContain('O nome do pet é Faro?')
    expect(t.mine()).toHaveLength(3)
    expect(await t.say('sim')).toContain('Marcado')
    expect(t.mine()).toHaveLength(4)
    expect(t.mine().at(-1)).toMatchObject({ pet: 'Faro', status: 'pendente', servicoId: 'consulta' })
    expect(t.state().conversa.etapa).toBe('livre')
  })

  it('não reserva horário ocupado e oferece três alternativas', async () => {
    const t = setup()
    const reply = await t.say('tem horário para consulta quarta às 9h para o Faro?')
    expect(reply).toContain('já está ocupado')
    expect(reply).toContain('3)')
    expect(t.mine()).toHaveLength(3)
    expect(await t.say('a primeira')).toContain('Marcado')
  })

  it('duas conversas não ficam com o mesmo horário e profissional', async () => {
    const t = setup()
    for (let i = 0; i < 4; i++) await t.say('quero banho sexta às 10h para a Mel')
    const nina = t.state().agendamentos.filter((a) => a.inicio === '2026-03-13T10:00')
    expect(nina).toHaveLength(1)
  })

  it('pergunta antes de usar uma data ambígua', async () => {
    const t = setup()
    expect(await t.say('quero marcar uma consulta segunda às 10h para o Thor')).toContain(
      'segunda-feira, 09/03',
    )
    expect(t.mine()).toHaveLength(3)
    expect(await t.say('isso')).toContain('Marcado')
    expect(t.mine().some((a) => a.inicio === '2026-03-09T10:00')).toBe(true)
  })

  it('avisa quando a data não existe', async () => {
    const t = setup()
    expect(await t.say('quero marcar consulta dia 31/02')).toContain('31/02')
  })
})

describe('remarcar, cancelar e confirmar', () => {
  it('remarca a reserva certa e libera o horário antigo', async () => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    expect(await t.say('sexta às 10h')).toContain('Remarcado')
    expect(t.mine().find((a) => a.servicoId === 'banho')?.inicio).toBe('2026-03-13T10:00')
    expect(t.mine()).toHaveLength(3)
  })

  it('pergunta qual quando há mais de uma reserva', async () => {
    const t = setup()
    expect(await t.say('quero cancelar um horário')).toContain('Qual delas')
    expect(await t.say('2')).toContain('Confirma o cancelamento')
    expect(await t.say('sim')).toContain('Cancelado')
    expect(t.mine()).toHaveLength(2)
  })

  it('só cancela depois do sim', async () => {
    const t = setup()
    expect(await t.say('cancela a consulta do Thor')).toContain('Confirma o cancelamento')
    expect(t.mine()).toHaveLength(3)
    expect(await t.say('não')).toContain('mantive')
    expect(t.mine()).toHaveLength(3)
  })

  it('confirma a reserva e muda o status', async () => {
    const t = setup()
    expect(await t.say('confirma o exame do Bidu?')).toContain('confirmado')
    expect(t.mine().find((a) => a.pet === 'Bidu')?.status).toBe('confirmado')
  })
})

describe('respostas factuais', () => {
  it('mostra a fonte do que afirma', async () => {
    const t = setup()
    await t.say('quanto custa a consulta?')
    const call = t.tools.at(-1)
    expect(call).toMatchObject({
      nome: 'consultar_base',
      saida: { encontrado: true, fontes: ['Serviços e preços › Consulta veterinária'] },
    })
  })

  it('usa a base editada', async () => {
    const base = createDefaultBase()
    base.servicos[0]!.precoCentavos = 19990
    const t = setup({ base })
    expect(await t.say('quanto custa a consulta?')).toContain('199,90')
  })

  it('diz que não sabe o que não está cadastrado', async () => {
    const t = setup()
    const reply = await t.say('quanto custa a castração?')
    expect(reply).toContain('Não sei responder')
    expect(reply).not.toContain('R$')
  })

  it('pergunta o serviço quando o preparo não diz qual', async () => {
    const t = setup()
    expect(await t.say('precisa de jejum?')).toContain('De qual serviço')
  })
})

describe('frases comuns de quem está testando', () => {
  it.each([
    ['qual o horário de vocês?', '08:00 às 19:00'],
    ['vocês estão abertos agora?', '08:00 às 19:00'],
    ['quais serviços vocês têm?', 'Exame de sangue: R$'],
    ['quanto tempo dura o banho?', '60 min'],
    ['aceitam pix?', 'Pix'],
  ])('%s', async (text, expected) => {
    const reply = await setup().say(text)
    expect(reply.replace(/\s/g, ' ')).toContain(expected)
  })

  it('agradecimento e despedida não contam como falha', async () => {
    const t = setup()
    await t.say('obrigado!')
    await t.say('valeu, até mais')
    expect(t.state().conversa).toMatchObject({ falhas: 0, emAtendimentoHumano: false })
  })
})

describe('passagem para pessoa', () => {
  it('passa depois de duas falhas seguidas e então fica em silêncio', async () => {
    const t = setup()
    await t.say('vocês têm hotel para cachorro?')
    expect(t.state().conversa.emAtendimentoHumano).toBe(false)
    expect(await t.say('e fazem castração?')).toContain('pessoa da equipe')
    expect(t.state().conversa).toMatchObject({ emAtendimentoHumano: true, motivoPassagem: 'falhas' })
    expect(await t.say('oi?')).toBe('')
  })

  it('zera a contagem quando volta a entender', async () => {
    const t = setup()
    await t.say('xpto blah')
    await t.say('qual o endereço?')
    await t.say('xpto blah')
    expect(t.state().conversa.emAtendimentoHumano).toBe(false)
  })

  it('passa a pedido, com resumo do que já foi dito', async () => {
    const t = setup()
    await t.say('quero marcar um banho')
    await t.say('quero falar com uma pessoa')
    const call = t.tools.at(-1)!
    expect(call.nome).toBe('passar_para_atendente')
    expect((call.saida as { resumo: string }).resumo).toMatch(/Serviço: Banho[\s\S]*falar com uma pessoa/)
    expect((call.saida as { resumo: string }).resumo).toContain('(00) 90000-0001')
  })

  it('em urgência passa na hora, sem orientação médica', async () => {
    const t = setup()
    const reply = await t.say('meu cachorro foi atropelado')
    expect(reply).toContain('Não dou orientação médica')
    expect(reply).toContain('Rua das Amostras')
    expect(t.state().conversa.motivoPassagem).toBe('urgencia')
  })

  it('fora do expediente indica um hospital 24 horas', async () => {
    const t = setup({ now: new Date(2026, 2, 15, 22, 0) })
    expect(await t.say('socorro, minha gata engasgou e está desmaiada')).toContain('24 horas')
  })

  it('não trata exame de sangue como urgência', async () => {
    const t = setup()
    await t.say('quero marcar um exame de sangue')
    expect(t.state().conversa.emAtendimentoHumano).toBe(false)
  })
})

describe('lembrete da véspera', () => {
  it('pede confirmação e confirma com SIM', async () => {
    const t = setup()
    const reminder = advanceToEve(t.state(), t.deps.base, EVAL_NOW)!
    expect(reminder.respostas[0]?.texto).toContain('Lembrete')
    expect(reminder.agora).toEqual(new Date(2026, 2, 9, 18, 0))
    t.setState(reminder.estado)
    expect(await t.say('sim')).toContain('confirmado')
    expect(t.state().agendamentos.find((a) => a.id === reminder.agendamento.id)?.status).toBe(
      'confirmado',
    )
  })

  it('libera o horário com NÃO', async () => {
    const t = setup()
    t.setState(advanceToEve(t.state(), t.deps.base, EVAL_NOW)!.estado)
    expect(await t.say('não')).toContain('liberei')
    expect(t.mine()).toHaveLength(2)
  })

  it('libera o horário sem resposta', () => {
    const t = setup()
    const reminder = advanceToEve(t.state(), t.deps.base, EVAL_NOW)!
    const released = releaseUnconfirmed(reminder.estado, t.deps.base, reminder.agora)!
    expect(released.agendamento.status).toBe('cancelado')
    expect(releaseUnconfirmed(released.estado, t.deps.base, reminder.agora)).toBeNull()
  })

  it('aceita remarcar em resposta ao lembrete', async () => {
    const t = setup()
    t.setState(advanceToEve(t.state(), t.deps.base, EVAL_NOW)!.estado)
    expect(await t.say('preciso remarcar para sexta às 11h')).toContain('Remarcado')
  })

  it('não há lembrete sem reserva pendente', () => {
    const t = setup()
    expect(advanceToEve({ ...t.state(), agendamentos: [] }, t.deps.base, EVAL_NOW)).toBeNull()
  })
})
