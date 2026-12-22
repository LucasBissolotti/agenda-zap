import { handleMessage, newConversation, type EngineDeps } from '../../src/core/engine'
import { createRuleInterpreter } from '../../src/core/ruleInterpreter'
import { createAgenda } from '../../src/core/scheduling'
import { createDefaultBase, createEvalAppointments, DEMO_CUSTOMER, EVAL_NOW } from '../../src/core/seed'
import type { Base, EngineState, Message, ToolCall } from '../../src/core/types'

export function setup({ base = createDefaultBase(), now = EVAL_NOW }: { base?: Base; now?: Date } = {}) {
  const deps: EngineDeps = {
    relogio: () => now,
    agenda: createAgenda(base),
    base,
    interprete: createRuleInterpreter(),
  }
  let state: EngineState = {
    conversa: newConversation('t', DEMO_CUSTOMER.telefone, DEMO_CUSTOMER.nome),
    agendamentos: createEvalAppointments(base),
    idsProcessados: [],
  }
  let counter = 0
  const tools: ToolCall[] = []

  async function say(texto: string, id = `m${++counter}`): Promise<string> {
    const result = await handleMessage(
      state,
      { id, de: DEMO_CUSTOMER.telefone, nome: DEMO_CUSTOMER.nome, texto },
      deps,
    )
    state = result.estado
    tools.push(...result.chamadasDeFerramenta)
    return result.respostas.map((r: Message) => r.texto).join('\n')
  }

  return {
    say,
    deps,
    tools,
    state: () => state,
    setState: (next: EngineState) => {
      state = next
    },
    mine: () =>
      state.agendamentos.filter(
        (a) => a.telefone === DEMO_CUSTOMER.telefone && a.status !== 'cancelado',
      ),
  }
}
