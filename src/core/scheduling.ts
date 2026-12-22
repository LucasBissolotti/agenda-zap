import { addDays } from 'date-fns'
import { holidayName } from './holidays'
import { fromMinutes, parseStamp, toDayKey, toMinutes, toStamp } from './time'
import type { Appointment, Base, Period, Professional, Service, Slot } from './types'

const GRID_MINUTES = 30
const SEARCH_DAYS = 21

export type SlotProblem = 'passado' | 'feriado' | 'fechado' | 'fora_do_expediente' | 'ocupado'

export interface FindSlotsQuery {
  servicoId: string
  agora: Date
  agendamentos: Appointment[]
  /** Dia preferido; a busca segue para os dias seguintes se faltarem opções. */
  data?: string
  /** Horário preferido: as opções são as mais próximas dele. */
  hora?: string
  periodo?: Period
  quantidade?: number
  /** Reserva que está sendo remarcada (não conta como conflito). */
  ignorarId?: string
  /** Só este profissional. */
  profissionalId?: string
  /** Intervalos em que o próprio pet já tem atendimento. */
  bloqueios?: { inicio: string; fim: string }[]
  /** Só horários depois ou antes destes. */
  depoisDe?: string
  antesDe?: string
  /** Horários de início que não devem ser repetidos. */
  excluir?: string[]
}

export interface CheckQuery {
  servicoId: string
  inicio: string
  agora: Date
  agendamentos: Appointment[]
  ignorarId?: string
  profissionalId?: string
}

export type CheckResult = { livre: true; slot: Slot } | { livre: false; motivo: SlotProblem }

export interface Agenda {
  verificar(query: CheckQuery): CheckResult
  buscarHorarios(query: FindSlotsQuery): Slot[]
}

interface Window {
  start: number
  end: number
}

/** Turnos do profissional, limitados ao expediente do negócio. */
function workingWindows(base: Base, professional: Professional, weekday: number): Window[] {
  const open = base.negocio.expediente.filter((s) => s.dia === weekday)
  const windows: Window[] = []
  for (const shift of professional.turnos.filter((s) => s.dia === weekday)) {
    for (const hours of open) {
      const start = Math.max(toMinutes(shift.inicio), toMinutes(hours.inicio))
      const end = Math.min(toMinutes(shift.fim), toMinutes(hours.fim))
      if (start < end) windows.push({ start, end })
    }
  }
  return windows
}

function fitsShift(base: Base, pro: Professional, day: string, start: number, end: number): boolean {
  const weekday = parseStamp(day).getDay()
  const inside = workingWindows(base, pro, weekday).some((w) => start >= w.start && end <= w.end)
  const onBreak = pro.pausas.some(
    (p) => p.dia === weekday && start < toMinutes(p.fim) && end > toMinutes(p.inicio),
  )
  return inside && !onBreak
}

/** Há conflito quando os intervalos se tocam considerando a folga entre atendimentos. */
export function overlaps(
  a: { inicio: string; fim: string },
  b: { inicio: string; fim: string },
  intervaloMin: number,
): boolean {
  const gap = intervaloMin * 60_000
  return (
    parseStamp(a.inicio).getTime() < parseStamp(b.fim).getTime() + gap &&
    parseStamp(b.inicio).getTime() < parseStamp(a.fim).getTime() + gap
  )
}

function isFree(
  base: Base,
  slot: Slot,
  agendamentos: Appointment[],
  ignorarId: string | undefined,
): boolean {
  return !agendamentos.some(
    (a) =>
      a.status !== 'cancelado' &&
      a.id !== ignorarId &&
      a.profissionalId === slot.profissionalId &&
      overlaps(a, slot, base.negocio.intervaloMin),
  )
}

function makeSlot(service: Service, pro: Professional, day: string, start: number): Slot {
  return {
    servicoId: service.id,
    profissionalId: pro.id,
    inicio: `${day}T${fromMinutes(start)}`,
    fim: `${day}T${fromMinutes(start + service.duracaoMin)}`,
  }
}

function professionalsFor(base: Base, servicoId: string, only?: string): Professional[] {
  return base.profissionais.filter(
    (p) => p.servicoIds.includes(servicoId) && (!only || p.id === only),
  )
}

/** Todos os horários livres de um serviço em um dia, um profissional por horário. */
export function freeSlotsOfDay(
  base: Base,
  service: Service,
  day: string,
  agora: Date,
  agendamentos: Appointment[],
  ignorarId?: string,
  profissionalId?: string,
): Slot[] {
  if (holidayName(day)) return []
  const weekday = parseStamp(day).getDay()
  const byStart = new Map<string, Slot>()
  for (const pro of professionalsFor(base, service.id, profissionalId)) {
    for (const window of workingWindows(base, pro, weekday)) {
      const first = Math.ceil(window.start / GRID_MINUTES) * GRID_MINUTES
      for (let start = first; start + service.duracaoMin <= window.end; start += GRID_MINUTES) {
        const slot = makeSlot(service, pro, day, start)
        if (slot.inicio <= toStamp(agora)) continue
        if (byStart.has(slot.inicio)) continue
        if (!fitsShift(base, pro, day, start, start + service.duracaoMin)) continue
        if (!isFree(base, slot, agendamentos, ignorarId)) continue
        byStart.set(slot.inicio, slot)
      }
    }
  }
  return [...byStart.values()].sort((a, b) => a.inicio.localeCompare(b.inicio))
}

function inPeriod(slot: Slot, periodo: Period | undefined): boolean {
  if (!periodo) return true
  const minutes = toMinutes(slot.inicio.slice(11))
  return periodo === 'manha' ? minutes < 12 * 60 : minutes >= 12 * 60
}

/** Escolhe opções variadas: as mais próximas do horário pedido ou espalhadas pelo dia. */
function pick(slots: Slot[], count: number, hora: string | undefined): Slot[] {
  if (slots.length <= count) return slots
  if (hora) {
    const wanted = toMinutes(hora)
    return [...slots]
      .sort(
        (a, b) =>
          Math.abs(toMinutes(a.inicio.slice(11)) - wanted) -
          Math.abs(toMinutes(b.inicio.slice(11)) - wanted),
      )
      .slice(0, count)
      .sort((a, b) => a.inicio.localeCompare(b.inicio))
  }
  const step = (slots.length - 1) / Math.max(1, count - 1)
  return Array.from({ length: count }, (_, i) => slots[Math.round(i * step)]!)
}

export function createAgenda(base: Base): Agenda {
  const serviceById = (id: string) => base.servicos.find((s) => s.id === id)

  return {
    verificar({ servicoId, inicio, agora, agendamentos, ignorarId, profissionalId }) {
      const service = serviceById(servicoId)
      const day = inicio.slice(0, 10)
      const weekday = parseStamp(day).getDay()
      if (inicio <= toStamp(agora)) return { livre: false, motivo: 'passado' }
      if (holidayName(day)) return { livre: false, motivo: 'feriado' }
      if (!service || !base.negocio.expediente.some((s) => s.dia === weekday)) {
        return { livre: false, motivo: 'fechado' }
      }
      const start = toMinutes(inicio.slice(11))
      const able = professionalsFor(base, servicoId, profissionalId).filter((pro) =>
        fitsShift(base, pro, day, start, start + service.duracaoMin),
      )
      if (able.length === 0) return { livre: false, motivo: 'fora_do_expediente' }
      for (const pro of able) {
        const slot = makeSlot(service, pro, day, start)
        if (isFree(base, slot, agendamentos, ignorarId)) return { livre: true, slot }
      }
      return { livre: false, motivo: 'ocupado' }
    },

    buscarHorarios(query) {
      const { servicoId, agora, agendamentos, data, hora, periodo, quantidade = 3 } = query
      const { ignorarId, profissionalId, bloqueios = [], depoisDe, antesDe, excluir = [] } = query
      const wanted = (s: Slot) =>
        inPeriod(s, periodo) &&
        (!depoisDe || s.inicio > depoisDe) &&
        (!antesDe || s.inicio < antesDe) &&
        !excluir.includes(s.inicio) &&
        !bloqueios.some((b) => s.inicio < b.fim && b.inicio < s.fim)
      const service = serviceById(servicoId)
      if (!service) return []
      const first = data && data >= toDayKey(agora) ? data : toDayKey(agora)
      const found: Slot[] = []
      for (let offset = 0; offset < SEARCH_DAYS && found.length < quantidade; offset++) {
        const day = toDayKey(addDays(parseStamp(first), offset))
        const free = freeSlotsOfDay(
          base,
          service,
          day,
          agora,
          agendamentos,
          ignorarId,
          profissionalId,
        ).filter(wanted)
        found.push(...pick(free, quantidade - found.length, hora))
      }
      return found
    },
  }
}
