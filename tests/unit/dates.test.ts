import { describe, expect, it } from 'vitest'
import { parseDateTime } from '../../src/core/dates'
import { normalize } from '../../src/core/text'

/** Segunda-feira, 09/03/2026. */
const MONDAY = new Date(2026, 2, 9, 9, 0)
/** Sexta-feira, 13/03/2026. */
const FRIDAY = new Date(2026, 2, 13, 9, 0)
/** Último dia de um mês de 31 dias. */
const END_OF_MARCH = new Date(2026, 2, 31, 9, 0)
/** Segunda-feira, 28/12/2026. */
const END_OF_YEAR = new Date(2026, 11, 28, 9, 0)
const NEW_YEARS_EVE = new Date(2026, 11, 31, 9, 0)
const APRIL = new Date(2026, 3, 10, 9, 0)

const parse = (text: string, now = MONDAY) => parseDateTime(normalize(text), now)

describe('datas em português', () => {
  it.each<[string, string, Date?]>([
    ['pode ser hoje?', '2026-03-09'],
    ['amanhã', '2026-03-10'],
    ['depois de amanhã', '2026-03-11'],
    ['quarta', '2026-03-11'],
    ['na sexta-feira', '2026-03-13'],
    ['sábado', '2026-03-14'],
    ['domingo', '2026-03-15'],
    ['terça que vem', '2026-03-17', FRIDAY],
    ['segunda que vem', '2026-03-16'],
    ['segunda que vem', '2026-03-16', FRIDAY],
    ['sexta da semana que vem', '2026-03-20'],
    ['dia 12', '2026-03-12'],
    ['dia 2', '2026-04-02'],
    ['dia 9', '2026-03-09'],
    ['dia 5', '2026-04-05', END_OF_MARCH],
    ['dia 31', '2026-05-31', APRIL],
    ['amanhã', '2026-04-01', END_OF_MARCH],
    ['amanhã', '2027-01-01', NEW_YEARS_EVE],
    ['dia 2', '2027-01-02', END_OF_YEAR],
    ['12/01', '2027-01-12'],
    ['05/01', '2027-01-05', END_OF_YEAR],
    ['30/12', '2026-12-30', END_OF_YEAR],
    ['sábado', '2027-01-02', END_OF_YEAR],
    ['12/04/2027', '2027-04-12'],
    ['dia 3 de abril', '2026-04-03'],
    ['10 de fevereiro', '2027-02-10'],
  ])('%s -> %s', (text, expected, now) => {
    expect(parse(text, now).data).toBe(expected)
  })

  it.each<[string, string]>([
    ['15h', '15:00'],
    ['15:30', '15:30'],
    ['15h30', '15:30'],
    ['3 da tarde', '15:00'],
    ['3 e meia da tarde', '15:30'],
    ['9 da manhã', '09:00'],
    ['8 da noite', '20:00'],
    ['às 10', '10:00'],
    ['às 3', '15:00'],
    ['umas 10h', '10:00'],
    ['meio-dia', '12:00'],
    ['meio dia e meia', '12:30'],
    ['14 horas', '14:00'],
  ])('%s -> %s', (text, expected) => {
    expect(parse(text).hora).toBe(expected)
  })

  it.each<[string, 'manha' | 'tarde' | undefined]>([
    ['quarta de manhã', 'manha'],
    ['sexta à tarde', 'tarde'],
    ['amanhã', undefined],
    ['boa tarde, tudo bem?', undefined],
  ])('período de "%s": %s', (text, expected) => {
    expect(parse(text).periodo).toBe(expected)
  })

  it('combina data e hora', () => {
    expect(parse('amanhã de manhã às 9')).toMatchObject({
      data: '2026-03-10',
      hora: '09:00',
      periodo: 'manha',
    })
    expect(parse('12/03 às 14:30')).toMatchObject({ data: '2026-03-12', hora: '14:30' })
  })

  it.each<[string, string[], Date?]>([
    ['segunda', ['2026-03-09', '2026-03-16']],
    ['sexta que vem', ['2026-03-13', '2026-03-20']],
    ['quarta ou quinta', ['2026-03-11', '2026-03-12']],
    ['no fim de semana', ['2026-03-14', '2026-03-15']],
    ['semana que vem', []],
  ])('data ambígua: %s', (text, candidates, now) => {
    const result = parse(text, now)
    expect(result.data).toBeUndefined()
    expect(result.ambigua?.candidatos).toEqual(candidates)
  })

  it.each(['31/02', '12/13', 'dia 45', 'às 25h'])('recusa o que não existe: %s', (text) => {
    expect(parse(text).invalida).toBeDefined()
  })

  it('não confunde "segunda opção" com segunda-feira', () => {
    expect(parse('a segunda opção')).toEqual({ periodo: undefined })
  })

  it('não lê o jejum como horário', () => {
    expect(parse('são 8 horas de jejum?').hora).toBeUndefined()
  })
})
