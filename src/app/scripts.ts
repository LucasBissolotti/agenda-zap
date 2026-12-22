/** Roteiros prontos. As datas são calculadas a partir da agenda atual, para sempre fazer sentido. */
import { addDays } from 'date-fns'
import { upcomingFor } from '../core/engine'
import { createAgenda } from '../core/scheduling'
import { parseStamp, toDayKey } from '../core/time'
import type { DemoState } from './store'

export const SCRIPT_IDS = ['marcar', 'remarcar', 'ocupado', 'fora', 'urgencia'] as const
export type ScriptId = (typeof SCRIPT_IDS)[number]

export const SCRIPT_LABELS: Record<ScriptId, string> = {
  marcar: 'Marcar',
  remarcar: 'Remarcar',
  ocupado: 'Horário ocupado',
  fora: 'Pergunta fora da base',
  urgencia: 'Urgência',
}

const dayMonth = (stamp: string) => `${stamp.slice(8, 10)}/${stamp.slice(5, 7)}`

export function scriptMessages(id: ScriptId, state: DemoState, now: Date): string[] {
  const agenda = createAgenda(state.base)
  const tomorrow = toDayKey(addDays(now, 1))
  const freeSlot = (servicoId: string, data: string, hora: string) =>
    agenda.buscarHorarios({
      servicoId,
      agora: now,
      agendamentos: state.agendamentos,
      data,
      hora,
      quantidade: 1,
    })[0]

  switch (id) {
    case 'marcar': {
      const slot = freeSlot('consulta', tomorrow, '09:00')
      const day = slot ? dayMonth(slot.inicio) : 'amanhã'
      return [
        'oi, bom dia!',
        'quero marcar uma consulta para o Bidu',
        `pode ser ${day} de manhã?`,
        'a primeira opção',
      ]
    }
    case 'remarcar': {
      const mine = upcomingFor(state.agendamentos, state.conversa.telefone, now).find(
        (a) => a.servicoId === 'consulta' && a.pet === 'Thor',
      )
      const setup: string[] = []
      let current = mine?.inicio
      if (!current) {
        const slot = freeSlot('consulta', tomorrow, '10:00')
        if (slot) {
          current = slot.inicio
          setup.push(`quero marcar uma consulta para o Thor ${dayMonth(current)} às ${current.slice(11)}`)
        }
      }
      const after = current ? toDayKey(addDays(parseStamp(current), 1)) : tomorrow
      const target = freeSlot('consulta', after, '15:00')
      return [
        ...setup,
        'preciso remarcar a consulta do Thor',
        `dá para passar para ${target ? dayMonth(target.inicio) : 'amanhã'}?`,
        'a opção 1',
      ]
    }
    case 'ocupado': {
      const taken = state.agendamentos
        // Horário de outro cliente: o da própria Marina seria "já está marcado".
        .filter(
          (a) =>
            a.status !== 'cancelado' &&
            a.profissionalId === 'nina' &&
            a.inicio.slice(0, 10) >= tomorrow &&
            a.telefone !== state.conversa.telefone,
        )
        .sort((a, b) => a.inicio.localeCompare(b.inicio))[0]
      const when = taken ? `${dayMonth(taken.inicio)} às ${taken.inicio.slice(11)}` : 'no domingo'
      return [`tem horário para banho ${when} para a Mel?`, 'a primeira opção']
    }
    case 'fora':
      return ['quanto custa o banho?', 'vocês têm hotel para cachorro?', 'e fazem castração?']
    case 'urgencia':
      return ['socorro, meu cachorro foi atropelado e está sangrando!']
  }
}
