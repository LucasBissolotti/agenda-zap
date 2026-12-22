/** Dados fictícios: a base padrão do negócio e uma agenda de exemplo relativa a uma data. */
import { addDays, startOfDay } from 'date-fns'
import { holidayName } from './holidays'
import { createAgenda } from './scheduling'
import { toDayKey } from './time'
import type { Appointment, AppointmentStatus, Base, Shift } from './types'

export const DEMO_CUSTOMER = { nome: 'Marina Exemplo', telefone: '5500900000001' }

const shifts = (days: number[], inicio: string, fim: string): Shift[] =>
  days.map((dia) => ({ dia, inicio, fim }))

const WEEKDAYS = [1, 2, 3, 4, 5]

export function createDefaultBase(): Base {
  return {
    negocio: {
      nome: 'Clínica Veterinária Patas de Exemplo',
      fuso: 'America/Sao_Paulo',
      intervaloMin: 10,
      expediente: [...shifts(WEEKDAYS, '08:00', '19:00'), ...shifts([6], '08:00', '14:00')],
    },
    servicos: [
      {
        id: 'consulta',
        nome: 'Consulta veterinária',
        duracaoMin: 30,
        precoCentavos: 15000,
        preparo:
          'Leve a carteirinha de vacinação e exames anteriores. Gatos vêm em caixa de transporte e cães na guia.',
        termos: ['consulta', 'consultas', 'consultar'],
      },
      {
        id: 'vacina-v10',
        nome: 'Vacina V10',
        duracaoMin: 20,
        precoCentavos: 11000,
        preparo: 'Leve a carteirinha de vacinação.',
        termos: ['vacina', 'vacinar', 'vacinacao', 'v10'],
      },
      {
        id: 'vacina-v4',
        nome: 'Vacina V4 felina',
        duracaoMin: 20,
        precoCentavos: 12000,
        preparo: 'Leve a carteirinha de vacinação e traga o gato em caixa de transporte.',
        termos: ['vacina', 'vacinar', 'vacinacao', 'v4', 'vacina v4', 'quadrupla'],
      },
      {
        id: 'vacina-antirrabica',
        nome: 'Vacina antirrábica',
        duracaoMin: 20,
        precoCentavos: 7000,
        preparo: 'Leve a carteirinha de vacinação.',
        termos: ['vacina', 'vacinar', 'vacinacao', 'antirrabica', 'anti-rabica', 'raiva'],
      },
      {
        id: 'banho',
        nome: 'Banho',
        duracaoMin: 60,
        precoCentavos: 7000,
        preparo: 'Avise se o pet tem alergia a algum produto. Traga na guia ou em caixa de transporte.',
        termos: ['banho'],
      },
      {
        id: 'banho-tosa',
        nome: 'Banho e tosa',
        duracaoMin: 90,
        precoCentavos: 12000,
        preparo: 'Diga qual corte você prefere e avise se há nós no pelo ou alergia a produtos.',
        termos: ['tosa', 'tosar', 'banho e tosa', 'banho com tosa'],
      },
      {
        id: 'exame-sangue',
        nome: 'Exame de sangue',
        duracaoMin: 20,
        precoCentavos: 9500,
        preparo: 'Jejum de comida por 8 horas. Água pode à vontade. Leve o pedido do exame, se tiver.',
        termos: ['exame', 'exames', 'exame de sangue', 'hemograma'],
      },
    ],
    profissionais: [
      {
        id: 'aurora',
        nome: 'Dra. Aurora',
        servicoIds: ['consulta', 'vacina-v10', 'vacina-v4', 'vacina-antirrabica', 'exame-sangue'],
        turnos: [...shifts(WEEKDAYS, '08:00', '18:00'), ...shifts([6], '08:00', '14:00')],
        pausas: shifts(WEEKDAYS, '12:00', '13:00'),
      },
      {
        id: 'bento',
        nome: 'Dr. Bento',
        servicoIds: ['consulta', 'vacina-v10', 'vacina-v4', 'vacina-antirrabica', 'exame-sangue'],
        turnos: shifts(WEEKDAYS, '10:00', '19:00'),
        pausas: shifts(WEEKDAYS, '14:00', '15:00'),
      },
      {
        id: 'nina',
        nome: 'Nina',
        servicoIds: ['banho', 'banho-tosa'],
        turnos: [...shifts([2, 3, 4, 5], '09:00', '18:00'), ...shifts([1, 6], '09:00', '14:00')],
        pausas: shifts(WEEKDAYS, '12:00', '13:00'),
      },
    ],
    conhecimento: [
      {
        id: 'endereco',
        topico: 'Endereço',
        pergunta: 'Onde vocês ficam?',
        resposta: 'Estamos na Rua das Amostras, 100, Bairro Modelo, Cidade Exemplo (endereço fictício).',
        termos: ['endereco', 'localizacao', 'como chegar', 'onde voces ficam'],
      },
      {
        id: 'pagamento',
        topico: 'Pagamento',
        pergunta: 'Quais são as formas de pagamento?',
        resposta: 'Aceitamos Pix, cartão de débito ou crédito e dinheiro.',
        termos: ['pagamento', 'pagar', 'cartao', 'pix', 'dinheiro', 'parcela', 'parcelam'],
      },
      {
        id: 'atraso',
        topico: 'Atraso',
        pergunta: 'E se eu me atrasar?',
        resposta: 'A tolerância é de 10 minutos. Depois disso, podemos precisar remarcar.',
        termos: [
          'atrasar',
          'me atrasar',
          'chegar atrasado',
          'chegar atrasada',
          'de atraso',
          'tolerancia',
        ],
      },
      {
        id: 'leva-e-traz',
        topico: 'Leva e traz',
        pergunta: 'Vocês buscam o pet em casa?',
        resposta: 'Não temos serviço de leva e traz. O pet precisa ser trazido até a clínica.',
        termos: ['leva e traz', 'buscam', 'buscar em casa', 'transporte do pet', 'taxi dog'],
      },
      {
        id: 'transporte-na-visita',
        topico: 'Como trazer o pet',
        pergunta: 'Como devo levar o pet?',
        resposta: 'Gatos vêm em caixa de transporte e cães na guia.',
        termos: ['caixa de transporte', 'na guia', 'coleira'],
      },
    ],
  }
}

interface Booking {
  /** Posição do dia na agenda: 0 é o primeiro dia aberto a partir da referência. */
  dia: number
  hora: string
  servicoId: string
  profissionalId: string
  cliente: string
  pet: string
  status?: AppointmentStatus
  telefone?: string
}

function place(base: Base, days: string[], bookings: Booking[]): Appointment[] {
  const agenda = createAgenda(base)
  const placed: Appointment[] = []
  bookings.forEach((b, i) => {
    const day = days[b.dia]
    const service = base.servicos.find((s) => s.id === b.servicoId)
    if (!day || !service) return
    const inicio = `${day}T${b.hora}`
    // Referência no passado: a agenda de exemplo também tem atendimentos já realizados.
    const only = {
      ...base,
      profissionais: base.profissionais.filter((p) => p.id === b.profissionalId),
    }
    const check = (only.profissionais.length ? createAgenda(only) : agenda).verificar({
      servicoId: service.id,
      inicio,
      agora: new Date(2000, 0, 1),
      agendamentos: placed,
    })
    if (!check.livre) return
    placed.push({
      id: `seed-${i + 1}`,
      ...check.slot,
      status: b.status ?? 'confirmado',
      cliente: b.cliente,
      pet: b.pet,
      telefone: b.telefone ?? `55009000001${String(i).padStart(2, '0')}`,
      mensagemOrigemId: `seed-${i + 1}`,
    })
  })
  return placed
}

/** Os próximos dias em que o negócio abre (sem feriados), a partir da data informada (inclusive). */
export function openDaysFrom(base: Base, from: Date, count: number): string[] {
  const days: string[] = []
  for (let i = 0; days.length < count && i < count * 7; i++) {
    const date = addDays(startOfDay(from), i)
    const key = toDayKey(date)
    const open = base.negocio.expediente.some((s) => s.dia === date.getDay())
    if (open && !holidayName(key)) days.push(key)
  }
  return days
}

/**
 * Agenda de exemplo da demonstração: a semana corrente (ou a próxima, se for domingo)
 * e a seguinte, mais uma consulta futura da cliente da conversa.
 */
export function createDemoAppointments(base: Base, now: Date): Appointment[] {
  const today = startOfDay(now)
  const monday = addDays(today, today.getDay() === 0 ? 1 : 1 - today.getDay())
  const week = openDaysFrom(base, monday, 12)
  const pattern: Omit<Booking, 'dia'>[][] = [
    [
      { hora: '08:30', servicoId: 'consulta', profissionalId: 'aurora', cliente: 'Paulo', pet: 'Bolota' },
      { hora: '09:00', servicoId: 'banho-tosa', profissionalId: 'nina', cliente: 'Rita', pet: 'Pipoca' },
      { hora: '11:00', servicoId: 'vacina-v10', profissionalId: 'bento', cliente: 'Davi', pet: 'Faísca' },
      { hora: '15:00', servicoId: 'consulta', profissionalId: 'aurora', cliente: 'Lia', pet: 'Nino', status: 'pendente' },
    ],
    [
      { hora: '09:00', servicoId: 'exame-sangue', profissionalId: 'aurora', cliente: 'Caio', pet: 'Tobias' },
      { hora: '10:00', servicoId: 'banho', profissionalId: 'nina', cliente: 'Bia', pet: 'Amora' },
      { hora: '14:30', servicoId: 'consulta', profissionalId: 'aurora', cliente: 'Otávio', pet: 'Zeca', status: 'pendente' },
    ],
    [
      { hora: '10:00', servicoId: 'consulta', profissionalId: 'bento', cliente: 'Sara', pet: 'Frida' },
      { hora: '13:00', servicoId: 'banho-tosa', profissionalId: 'nina', cliente: 'Hugo', pet: 'Paçoca' },
      { hora: '16:00', servicoId: 'vacina-antirrabica', profissionalId: 'aurora', cliente: 'Elisa', pet: 'Mingau', status: 'pendente' },
    ],
  ]
  const bookings = week.flatMap((day, dia) =>
    // Quanto mais longe, mais vazia a agenda.
    pattern[dia % pattern.length]!
      .slice(0, dia < 7 ? 4 : 2)
      .map((b) => ({ ...b, dia, status: day > toDayKey(today) ? b.status : 'confirmado' }) as Booking),
  )
  const others = place(base, week, bookings)

  const future = openDaysFrom(base, addDays(today, 1), 3)
  const own = place(
    base,
    future,
    ['10:00', '11:00', '16:00'].map((hora) => ({
      dia: 1,
      hora,
      servicoId: 'consulta',
      profissionalId: 'aurora',
      cliente: DEMO_CUSTOMER.nome,
      pet: 'Thor',
      status: 'pendente' as const,
      telefone: DEMO_CUSTOMER.telefone,
    })),
  )
    .filter((a) => !others.some((o) => o.profissionalId === a.profissionalId && o.inicio < a.fim && a.inicio < o.fim))
    .slice(0, 1)
    .map((a) => ({ ...a, id: 'seed-cliente', mensagemOrigemId: 'seed-cliente' }))

  return [...others, ...own]
}

/** Relógio fixo da prova: segunda-feira, 09/03/2026, 09:00. */
export const EVAL_NOW = new Date(2026, 2, 9, 9, 0)

/**
 * Agenda fixa da prova. A cliente de teste já tem três horários, para que remarcar,
 * cancelar e confirmar tenham o que encontrar.
 */
export function createEvalAppointments(base: Base): Appointment[] {
  const days = openDaysFrom(base, EVAL_NOW, 6)
  const mine = { cliente: DEMO_CUSTOMER.nome, telefone: DEMO_CUSTOMER.telefone, status: 'pendente' as const }
  return place(base, days, [
    { dia: 1, hora: '14:00', servicoId: 'consulta', profissionalId: 'aurora', pet: 'Thor', ...mine },
    { dia: 5, hora: '12:00', servicoId: 'banho', profissionalId: 'nina', pet: 'Thor', ...mine },
    { dia: 1, hora: '09:00', servicoId: 'exame-sangue', profissionalId: 'aurora', pet: 'Bidu', ...mine },
    { dia: 2, hora: '09:00', servicoId: 'consulta', profissionalId: 'aurora', cliente: 'Paulo', pet: 'Bolota' },
    { dia: 4, hora: '14:00', servicoId: 'banho', profissionalId: 'nina', cliente: 'Rita', pet: 'Pipoca' },
  ])
}
