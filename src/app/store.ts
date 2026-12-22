/** Estado da demonstração: fica no navegador (localStorage) e passa sempre pelo núcleo. */
import { differenceInCalendarDays } from 'date-fns'
import { z } from 'zod'
import { handleMessage, newConversation, upcomingFor } from '../core/engine'
import type { Interpretation, Interpreter } from '../core/interpreter'
import {
  advanceToEve,
  releaseUnconfirmed,
  reminderPending,
  type ReminderResult,
} from '../core/reminders'
import { createRuleInterpreter } from '../core/ruleInterpreter'
import { createAgenda } from '../core/scheduling'
import { appointmentSchema, baseSchema } from '../core/schemas'
import { createDefaultBase, createDemoAppointments, DEMO_CUSTOMER } from '../core/seed'
import { parseStamp, toDayKey, wallClock } from '../core/time'
import type { Appointment, Base, Conversation, Message, ToolCall } from '../core/types'
import { buildWebhook, parseWebhook, type WebhookPayload } from '../core/webhook'

export const STORAGE_KEY = 'agenda-zap:v1'

export interface TurnLog {
  id: string
  texto: string
  interpretacao: Interpretation | null
  chamadas: ToolCall[]
  webhook?: WebhookPayload
}

export interface DemoState {
  versao: 1
  base: Base
  agendamentos: Appointment[]
  conversa: Conversation
  mensagens: Message[]
  idsProcessados: string[]
  turnos: TurnLog[]
  /** Quanto o relógio da demonstração está adiantado. */
  deslocamentoMs: number
  sequencia: number
  /** Dia em que a agenda de exemplo foi gerada (yyyy-MM-dd). */
  geradoEm: string
  /** Reserva mexida por último, para a agenda mostrar a semana dela. */
  destaqueId?: string
}

const storedSchema = z.looseObject({
  versao: z.literal(1),
  base: baseSchema,
  agendamentos: z.array(appointmentSchema),
  conversa: z.looseObject({
    id: z.string(),
    telefone: z.string(),
    cliente: z.string(),
    etapa: z.string(),
    campos: z.looseObject({}),
    falhas: z.number(),
    emAtendimentoHumano: z.boolean(),
  }),
  mensagens: z.array(z.looseObject({ id: z.string(), autor: z.string(), texto: z.string() })),
  idsProcessados: z.array(z.string()),
  turnos: z.array(z.looseObject({ id: z.string(), chamadas: z.array(z.unknown()) })),
  deslocamentoMs: z.number(),
  sequencia: z.number(),
  geradoEm: z.string(),
})

/** Depois disso a agenda de exemplo envelheceu e é refeita. */
const STALE_AFTER_DAYS = 6

export interface StoreOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  realNow?: () => Date
  /** Trocado nos testes para controlar quando a resposta chega. */
  interpreter?: Interpreter
}

export type AdvanceResult = 'enviado' | 'ja_enviado' | 'sem_reserva'

function freshConversation(sequence: number): Conversation {
  return newConversation(`conversa-${sequence}`, DEMO_CUSTOMER.telefone, DEMO_CUSTOMER.nome)
}

export function createDemoStore({
  storage,
  realNow = () => new Date(),
  interpreter = createRuleInterpreter(),
}: StoreOptions = {}) {
  const listeners = new Set<() => void>()

  function fresh(): DemoState {
    const base = createDefaultBase()
    return {
      versao: 1,
      base,
      agendamentos: createDemoAppointments(base, wallClock(realNow(), base.negocio.fuso)),
      conversa: freshConversation(1),
      mensagens: [],
      idsProcessados: [],
      turnos: [],
      deslocamentoMs: 0,
      sequencia: 1,
      geradoEm: toDayKey(wallClock(realNow(), base.negocio.fuso)),
    }
  }

  /** Quem volta dias depois recebe uma agenda nova, mantendo a base que editou. */
  function refreshed(saved: DemoState): DemoState {
    const today = wallClock(realNow(), saved.base.negocio.fuso)
    const age = differenceInCalendarDays(today, parseStamp(saved.geradoEm))
    if (age <= STALE_AFTER_DAYS) return saved
    return { ...fresh(), base: saved.base, agendamentos: createDemoAppointments(saved.base, today) }
  }

  function load(): DemoState {
    try {
      const raw = storage?.getItem(STORAGE_KEY)
      if (raw) {
        const json: unknown = JSON.parse(raw)
        if (storedSchema.safeParse(json).success) return refreshed(json as DemoState)
      }
    } catch {
      // Armazenamento corrompido ou indisponível: começa uma demonstração nova.
    }
    return fresh()
  }

  let state = load()
  /** Muda a cada reinício, para descartar respostas que ainda estavam a caminho. */
  let generation = 0
  let queue: Promise<unknown> = Promise.resolve()

  function set(next: DemoState): void {
    state = next
    try {
      storage?.setItem(STORAGE_KEY, JSON.stringify(next))
    } catch {
      // Sem espaço ou bloqueado: a demonstração segue só em memória.
    }
    listeners.forEach((listener) => listener())
  }

  const now = (): Date =>
    new Date(wallClock(realNow(), state.base.negocio.fuso).getTime() + state.deslocamentoMs)

  async function deliver(texto: string, born: number): Promise<void> {
    if (born !== generation) return
    const sequencia = state.sequencia + 1
    const id = `wamid.DEMO-${realNow().getTime().toString(36)}-${sequencia}`
    const agora = now()
    const webhook = buildWebhook(
      { id, de: state.conversa.telefone, nome: state.conversa.cliente, texto },
      realNow(),
    )
    const parsed = parseWebhook(webhook)
    if (!parsed.ok || !parsed.mensagens[0]) return

    const before = state
    const result = await handleMessage(
      {
        conversa: before.conversa,
        agendamentos: before.agendamentos,
        idsProcessados: before.idsProcessados,
      },
      parsed.mensagens[0],
      {
        relogio: () => agora,
        agenda: createAgenda(before.base),
        base: before.base,
        interprete: interpreter,
      },
    )
    if (born !== generation) return

    const changed = result.estado.agendamentos.find((a) => {
      const previous = before.agendamentos.find((p) => p.id === a.id)
      return !previous || previous.inicio !== a.inicio || previous.status !== a.status
    })
    set({
      ...state,
      ...result.estado,
      sequencia,
      destaqueId: changed?.id ?? state.destaqueId,
      mensagens: [
        ...state.mensagens,
        { id, autor: 'cliente', texto, em: webhook.entry[0]!.changes[0]!.value.messages![0]!.timestamp },
        ...result.respostas,
      ],
      turnos: [
        ...state.turnos,
        {
          id,
          texto,
          interpretacao: result.interpretacao,
          chamadas: result.chamadasDeFerramenta,
          webhook,
        },
      ],
    })
  }

  function applyReminder(result: ReminderResult, label: string): void {
    set({
      ...state,
      ...result.estado,
      sequencia: state.sequencia + 1,
      destaqueId: result.agendamento.id,
      deslocamentoMs: state.deslocamentoMs + (result.agora.getTime() - now().getTime()),
      mensagens: [...state.mensagens, ...result.respostas],
      turnos: [
        ...state.turnos,
        {
          id: result.respostas[0]!.id,
          texto: label,
          interpretacao: null,
          chamadas: result.chamadasDeFerramenta,
        },
      ],
    })
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    now,
    /** Mensagens são processadas uma de cada vez, na ordem de envio. */
    send(texto: string): Promise<void> {
      const born = generation
      const next = queue.then(() => deliver(texto, born))
      queue = next.catch(() => undefined)
      return next
    },
    advanceToEve(): AdvanceResult {
      const result = advanceToEve(state, state.base, now())
      if (!result) {
        return reminderPending(state, state.conversa.campos.agendamentoId) ? 'ja_enviado' : 'sem_reserva'
      }
      applyReminder(result, 'Relógio avançado para a véspera')
      return 'enviado'
    },
    releaseUnconfirmed(): boolean {
      const result = releaseUnconfirmed(state, state.base, now())
      if (!result) return false
      applyReminder(result, 'Prazo de confirmação encerrado sem resposta')
      return true
    },
    hasPendingAppointment(): boolean {
      return upcomingFor(state.agendamentos, state.conversa.telefone, now()).some(
        (a) => a.status === 'pendente',
      )
    },
    newConversation(): void {
      generation++
      const sequencia = state.sequencia + 1
      set({ ...state, sequencia, conversa: freshConversation(sequencia), mensagens: [], turnos: [] })
    },
    updateBase(base: Base): void {
      generation++
      // Trocar a base reinicia a conversa: ofertas antigas poderiam não valer mais.
      const sequencia = state.sequencia + 1
      set({
        ...state,
        base,
        sequencia,
        conversa: freshConversation(sequencia),
        mensagens: [],
        turnos: [],
      })
    },
    reset(): void {
      generation++
      storage?.removeItem(STORAGE_KEY)
      set(fresh())
    },
    generation: () => generation,
  }
}

export type DemoStore = ReturnType<typeof createDemoStore>
