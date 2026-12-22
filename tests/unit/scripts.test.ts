/** Os botões de roteiro precisam funcionar em qualquer dia e hora em que alguém abrir a demo. */
import { describe, expect, it } from 'vitest'
import { scriptMessages, type ScriptId } from '../../src/app/scripts'
import { createDemoStore } from '../../src/app/store'
import { holidayName } from '../../src/core/holidays'

async function play(id: ScriptId, now: Date, before: ScriptId[] = []) {
  const store = createDemoStore({ realNow: () => now })
  for (const script of [...before, id]) {
    store.newConversation()
    for (const message of scriptMessages(script, store.getState(), store.now())) {
      await store.send(message)
    }
  }
  const state = store.getState()
  // Em nenhuma data a demonstração marca ou mostra atendimento em feriado.
  expect(state.agendamentos.filter((a) => holidayName(a.inicio))).toEqual([])
  return {
    store,
    state,
    tools: state.turnos.flatMap((t) => t.chamadas.map((c) => c.nome)),
    said: state.mensagens.filter((m) => m.autor === 'atendente').map((m) => m.texto).join('\n'),
  }
}

/** Duas semanas em três horários, mais viradas de mês e de ano. */
const MOMENTS = [
  ...Array.from({ length: 14 }, (_, i) => [7, 13, 23].map((h) => new Date(Date.UTC(2026, 2, 8 + i, h + 3)))).flat(),
  new Date(Date.UTC(2026, 11, 31, 15)),
  new Date(Date.UTC(2027, 0, 1, 2)),
  new Date(Date.UTC(2026, 3, 30, 22)),
  // Fim de ano: Natal e Ano-Novo caem dentro das próximas datas.
  ...[22, 24, 25, 31].flatMap((day) => [7, 13, 23].map((h) => new Date(Date.UTC(2026, 11, day, h + 3)))),
]

describe.each(MOMENTS.map((m) => [m.toISOString(), m] as const))('roteiros em %s', (_label, now) => {
  it('marcar termina com reserva criada', async () => {
    const { tools, state } = await play('marcar', now)
    expect(tools).toContain('criar_agendamento')
    expect(state.conversa.emAtendimentoHumano).toBe(false)
  })

  it('remarcar muda o horário, mesmo sem reserva anterior', async () => {
    expect((await play('remarcar', now)).tools).toContain('remarcar_agendamento')
    const after = await play('remarcar', now, ['remarcar'])
    expect(after.tools).toContain('remarcar_agendamento')
  })

  it('horário ocupado recusa o conflito e reserva uma alternativa', async () => {
    const { said, tools } = await play('ocupado', now)
    expect(said).toContain('já está ocupado')
    expect(tools).toContain('criar_agendamento')
  })

  it('pergunta fora da base e urgência terminam com uma pessoa', async () => {
    expect((await play('fora', now)).state.conversa.motivoPassagem).toBe('falhas')
    expect((await play('urgencia', now)).state.conversa.motivoPassagem).toBe('urgencia')
  })

  it('o lembrete da véspera encontra a reserva da cliente', async () => {
    const { store } = await play('marcar', now)
    expect(store.advanceToEve()).toBe('enviado')
    expect(store.getState().conversa.etapa).toBe('confirmando_lembrete')
    expect(store.releaseUnconfirmed()).toBe(true)
  })
})
