/** Lembrete da véspera: pede confirmação e, sem resposta, libera o horário. */
import { addDays, set, startOfDay } from 'date-fns'
import { describeAppointment, newConversation, upcomingFor } from './engine'
import { toStamp } from './time'
import type { Appointment, Base, EngineState, Message, ToolCall } from './types'

export interface ReminderResult {
  estado: EngineState
  /** Novo "agora" da demonstração. */
  agora: Date
  respostas: Message[]
  chamadasDeFerramenta: ToolCall[]
  agendamento: Appointment
}

/** Há um lembrete desta reserva esperando resposta. */
export function reminderPending(estado: EngineState, id: string | undefined): boolean {
  const { etapa, campos } = estado.conversa
  return etapa === 'confirmando_lembrete' && campos.agendamentoId === id
}

/**
 * Avança até as 18h da véspera da próxima reserva pendente do telefone da conversa
 * e envia o lembrete. Devolve null se não houver reserva pendente.
 */
export function advanceToEve(estado: EngineState, base: Base, now: Date): ReminderResult | null {
  const { telefone, cliente, id } = estado.conversa
  const next = upcomingFor(estado.agendamentos, telefone, now).find((a) => a.status === 'pendente')
  if (!next) return null
  // Lembrete já enviado e ainda sem resposta: não repete a mensagem.
  if (reminderPending(estado, next.id)) return null

  const eve = set(addDays(startOfDay(new Date(`${next.inicio.slice(0, 10)}T12:00`)), -1), {
    hours: 18,
  })
  const agora = eve > now ? eve : now
  const texto = `Lembrete: ${describeAppointment(base, next)}. Você confirma? Responda SIM para confirmar ou NÃO para liberar o horário.`
  const conversa = {
    ...newConversation(id, telefone, cliente),
    etapa: 'confirmando_lembrete' as const,
    campos: { agendamentoId: next.id, pet: next.pet },
  }
  return {
    estado: { ...estado, conversa },
    agora,
    agendamento: next,
    respostas: [
      { id: `lembrete-${next.id}-${toStamp(agora)}`, autor: 'atendente', texto, em: toStamp(agora), tipo: 'lembrete' },
    ],
    chamadasDeFerramenta: [{ nome: 'enviar_lembrete', entrada: { id: next.id }, saida: { texto } }],
  }
}

/** O cliente não respondeu ao lembrete: o horário volta para a agenda. */
export function releaseUnconfirmed(
  estado: EngineState,
  base: Base,
  now: Date,
): ReminderResult | null {
  if (estado.conversa.etapa !== 'confirmando_lembrete') return null
  const target = estado.agendamentos.find(
    (a) => a.id === estado.conversa.campos.agendamentoId && a.status === 'pendente',
  )
  if (!target) return null

  const released: Appointment = { ...target, status: 'cancelado' }
  const texto = `Como não recebi a confirmação, liberei o horário: ${describeAppointment(base, target)}. Se quiser, é só escrever para marcar outro.`
  return {
    estado: {
      ...estado,
      agendamentos: estado.agendamentos.map((a) => (a.id === released.id ? released : a)),
      conversa: { ...estado.conversa, etapa: 'livre', campos: { pet: target.pet } },
    },
    agora: now,
    agendamento: released,
    respostas: [
      { id: `liberado-${target.id}-${toStamp(now)}`, autor: 'atendente', texto, em: toStamp(now), tipo: 'lembrete' },
    ],
    chamadasDeFerramenta: [
      { nome: 'liberar_horario', entrada: { id: target.id, motivo: 'sem confirmação' }, saida: released },
    ],
  }
}
