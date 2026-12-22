/** Feriados nacionais de data fixa: o atendente não oferece nem marca, e explica o motivo. */
import { describe, expect, it } from 'vitest'
import { HOLIDAY_DATES, holidayName } from '../../src/core/holidays'
import { createAgenda, freeSlotsOfDay } from '../../src/core/scheduling'
import { createDefaultBase, createDemoAppointments, openDaysFrom } from '../../src/core/seed'
import { toDayKey } from '../../src/core/time'
import { setup } from './helpers'

const base = createDefaultBase()
const agenda = createAgenda(base)
const DATES = ['01/01', '21/04', '01/05', '07/09', '12/10', '02/11', '15/11', '20/11', '25/12']
/** "25/12" em 2026 vira "2026-12-25". */
const dayKey = (date: string, year = 2026) => `${year}-${date.slice(3)}-${date.slice(0, 2)}`

/** Terça, 22/12/2026, 10:00, sem nada marcado. */
function december(day = 22, hour = 10) {
  const t = setup({ now: new Date(2026, 11, day, hour) })
  t.setState({ ...t.state(), agendamentos: [] })
  return t
}

const NOTICE = 'Não atendemos em sexta-feira, 25/12: é feriado (Natal).'

describe('calendário', () => {
  it('tem as datas fixas e só elas', () => {
    expect([...HOLIDAY_DATES].sort()).toEqual([...DATES].sort())
    const found = Array.from({ length: 365 }, (_, i) => toDayKey(new Date(2026, 0, 1 + i))).filter(holidayName)
    expect(found).toEqual(DATES.map((d) => dayKey(d)).sort())
  })

  it.each(DATES)('%s não tem horário livre nem aceita reserva', (date) => {
    const day = dayKey(date, 2027)
    const agora = new Date(2026, 11, 1)
    for (const service of base.servicos) {
      expect(freeSlotsOfDay(base, service, day, agora, [])).toEqual([])
    }
    expect(
      agenda.verificar({ servicoId: 'consulta', inicio: `${day}T10:00`, agora, agendamentos: [] }),
    ).toEqual({ livre: false, motivo: 'feriado' })
  })

  it('a busca pula o feriado', () => {
    const slots = agenda.buscarHorarios({
      servicoId: 'consulta',
      agora: new Date(2026, 11, 24, 10),
      agendamentos: [],
      data: '2026-12-25',
    })
    expect(slots).toHaveLength(3)
    expect(slots.every((s) => s.inicio > '2026-12-26')).toBe(true)
  })

  it('a agenda de exemplo não tem atendimento em feriado em nenhum dia do ano', () => {
    for (let offset = 0; offset < 366; offset++) {
      const now = new Date(2026, 0, 1 + offset, 12)
      const all = createDemoAppointments(base, now)
      expect(all.filter((a) => holidayName(a.inicio)).map((a) => a.inicio)).toEqual([])
      expect(all.some((a) => a.id === 'seed-cliente')).toBe(true)
    }
    expect(openDaysFrom(base, new Date(2026, 11, 24), 2)).toEqual(['2026-12-24', '2026-12-26'])
  })
})

describe('na conversa', () => {
  it.each([
    'quero marcar uma consulta dia 25/12 às 10h para o Thor',
    'quero marcar um banho na sexta para a Mel',
    'tem horário para consulta dia 25/12?',
  ])('"%s" explica o feriado e oferece outro dia', async (text) => {
    const t = december()
    const reply = await t.say(text)
    expect(reply).toContain(NOTICE)
    expect(reply).not.toContain('Marcado')
    expect(t.mine()).toEqual([])
    const offers = t.state().conversa.campos.ofertas!
    expect(offers.every((s) => !holidayName(s.inicio))).toBe(true)
  })

  it('avisa antes de saber o serviço', async () => {
    const t = december()
    const reply = await t.say('quero marcar um horário dia 25/12')
    expect(reply).toContain(NOTICE)
    expect(reply).toContain('Qual serviço')
    expect(await t.say('consulta')).toContain('Para qual dia')
  })

  it('não remarca para o feriado', async () => {
    const t = december()
    await t.say('quero marcar uma consulta dia 23/12 às 10h para o Thor')
    const reply = await t.say('quero remarcar a consulta do Thor para 25/12')
    expect(reply).toContain(NOTICE)
    expect(reply).not.toContain('Remarcado')
    expect(t.mine().map((a) => a.inicio)).toEqual(['2026-12-23T10:00'])
  })

  it.each(['vocês abrem dia 25/12?', 'vocês atendem dia 25/12?', 'vocês abrem sexta?'])(
    '"%s" diz que é feriado',
    async (text) => {
      expect(await december().say(text)).toContain(NOTICE)
    },
  )

  it('com dois dias citados, lembra que feriado não abre', async () => {
    expect(await december().say('vocês abrem quinta e sexta?')).toContain(
      'Feriados nacionais de data fixa: fechado.',
    )
  })

  it('avisa que o dia de amanhã ou o de hoje é feriado', async () => {
    expect(await december(24).say('vocês abrem amanhã?')).toContain(NOTICE)
    expect(await december(25).say('vocês estão abertos agora?')).toContain(NOTICE)
  })

  it.each(['vocês atendem no natal?', 'atendem em feriado?', 'vocês abrem nos feriados?'])(
    '"%s" lista as datas e diz o que fica de fora',
    async (text) => {
      const reply = await december().say(text)
      expect(reply).toContain('01/01, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11, 25/12')
      expect(reply).toContain('feriados móveis')
    },
  )

  it('o resumo do expediente cita os feriados', async () => {
    expect(await december().say('que horas vocês abrem?')).toContain(
      'Feriados nacionais de data fixa: fechado.',
    )
  })

  it('em urgência no feriado indica um hospital 24 horas', async () => {
    expect(await december(25).say('socorro, meu cachorro foi atropelado')).toContain('24 horas')
  })
})
