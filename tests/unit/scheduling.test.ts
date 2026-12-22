import { describe, expect, it } from 'vitest'
import { createAgenda, overlaps } from '../../src/core/scheduling'
import { createDefaultBase, createDemoAppointments, openDaysFrom } from '../../src/core/seed'
import type { Appointment } from '../../src/core/types'

const base = createDefaultBase()
const agenda = createAgenda(base)
/** Segunda-feira, 09/03/2026, 09:00. */
const agora = new Date(2026, 2, 9, 9, 0)

function booked(
  profissionalId: string,
  inicio: string,
  fim: string,
  extra: Partial<Appointment> = {},
): Appointment {
  return {
    id: `${profissionalId}-${inicio}`,
    servicoId: 'banho',
    profissionalId,
    inicio,
    fim,
    status: 'confirmado',
    cliente: 'Cliente',
    pet: 'Pet',
    telefone: '5500900000099',
    mensagemOrigemId: 'x',
    ...extra,
  }
}

const bath = booked('nina', '2026-03-10T10:00', '2026-03-10T11:00')
const check = (servicoId: string, inicio: string, agendamentos: Appointment[] = [bath]) =>
  agenda.verificar({ servicoId, inicio, agora, agendamentos })

describe('conflito e intervalo', () => {
  it('bloqueia o mesmo horário e sobreposições parciais', () => {
    for (const inicio of ['2026-03-10T10:00', '2026-03-10T10:30', '2026-03-10T09:30']) {
      expect(check('banho', inicio)).toEqual({ livre: false, motivo: 'ocupado' })
    }
  })

  it('respeita a folga de 10 minutos antes e depois', () => {
    expect(check('banho', '2026-03-10T11:00').livre).toBe(false)
    expect(check('banho', '2026-03-10T11:10').livre).toBe(false) // passaria do almoço
    const consulta = booked('aurora', '2026-03-14T09:00', '2026-03-14T09:30')
    expect(check('consulta', '2026-03-14T09:30', [consulta]).livre).toBe(false)
    expect(check('consulta', '2026-03-14T09:40', [consulta]).livre).toBe(true)
    expect(check('consulta', '2026-03-14T08:30', [consulta]).livre).toBe(false)
    expect(check('consulta', '2026-03-14T08:20', [consulta]).livre).toBe(true)
  })

  it('usa outro profissional quando o primeiro está ocupado', () => {
    const busy = booked('aurora', '2026-03-10T11:00', '2026-03-10T11:30')
    const result = check('consulta', '2026-03-10T11:00', [busy])
    expect(result).toMatchObject({ livre: true, slot: { profissionalId: 'bento' } })
  })

  it('não considera cancelados nem a própria reserva em remarcação', () => {
    expect(check('banho', '2026-03-10T10:00', [{ ...bath, status: 'cancelado' }]).livre).toBe(true)
    expect(
      agenda.verificar({
        servicoId: 'banho',
        inicio: '2026-03-10T10:30',
        agora,
        agendamentos: [bath],
        ignorarId: bath.id,
      }).livre,
    ).toBe(true)
  })

  it('overlaps trata a folga como parte do atendimento', () => {
    const a = { inicio: '2026-03-10T10:00', fim: '2026-03-10T11:00' }
    const b = { inicio: '2026-03-10T11:00', fim: '2026-03-10T12:00' }
    expect(overlaps(a, b, 0)).toBe(false)
    expect(overlaps(a, b, 5)).toBe(true)
  })
})

describe('expediente', () => {
  it('aceita o que termina no fim do expediente e recusa o que passa', () => {
    expect(check('consulta', '2026-03-14T13:30', []).livre).toBe(true)
    expect(check('consulta', '2026-03-14T13:45', [])).toEqual({
      livre: false,
      motivo: 'fora_do_expediente',
    })
    expect(check('banho-tosa', '2026-03-14T13:00', []).livre).toBe(false)
  })

  it('respeita a pausa, o domingo e o passado', () => {
    expect(check('banho', '2026-03-10T11:30', [])).toEqual({
      livre: false,
      motivo: 'fora_do_expediente',
    })
    expect(check('consulta', '2026-03-15T10:00', [])).toEqual({ livre: false, motivo: 'fechado' })
    expect(check('consulta', '2026-03-09T08:30', [])).toEqual({ livre: false, motivo: 'passado' })
  })
})

describe('alternativas', () => {
  const search = (extra: object, agendamentos: Appointment[] = [bath]) =>
    agenda.buscarHorarios({ servicoId: 'banho', agora, agendamentos, ...extra })

  it('oferece três horários livres próximos do pedido, em ordem', () => {
    const slots = search({ data: '2026-03-10', hora: '10:00' })
    expect(slots).toHaveLength(3)
    expect(slots.map((s) => s.inicio)).toEqual([...slots.map((s) => s.inicio)].sort())
    for (const slot of slots) {
      expect(slot.inicio.startsWith('2026-03-10')).toBe(true)
      expect(check('banho', slot.inicio).livre).toBe(true)
    }
  })

  it('respeita o período pedido', () => {
    for (const slot of search({ data: '2026-03-10', periodo: 'tarde' })) {
      expect(slot.inicio.slice(11) >= '12:00').toBe(true)
    }
  })

  it('segue para os próximos dias quando o dia não tem vaga', () => {
    const slots = search({ data: '2026-03-15' })
    expect(slots[0]?.inicio.startsWith('2026-03-16')).toBe(true)
  })

  it('devolve vazio para serviço sem profissional', () => {
    const none = createAgenda({ ...base, profissionais: [] })
    expect(none.buscarHorarios({ servicoId: 'banho', agora, agendamentos: [] })).toEqual([])
  })
})

describe('agenda de exemplo', () => {
  it('não nasce com conflito em nenhum dia do ano', () => {
    for (let offset = 0; offset < 366; offset++) {
      const now = new Date(2026, 0, 1 + offset, 12, 0)
      const all = createDemoAppointments(base, now)
      expect(all.length).toBeGreaterThan(20)
      expect(all.some((a) => a.id === 'seed-cliente' && a.status === 'pendente')).toBe(true)
      for (const [i, a] of all.entries()) {
        for (const b of all.slice(i + 1)) {
          if (a.profissionalId === b.profissionalId) {
            expect(overlaps(a, b, base.negocio.intervaloMin), `${a.inicio} x ${b.inicio}`).toBe(false)
          }
        }
      }
    }
  })

  it('pula os dias fechados', () => {
    expect(openDaysFrom(base, new Date(2026, 2, 14), 2)).toEqual(['2026-03-14', '2026-03-16'])
  })
})
