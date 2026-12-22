/** Executa a prova: cada caso começa com a mesma base, a mesma agenda e o mesmo relógio. */
import { handleMessage, newConversation } from '../core/engine'
import type { Interpreter } from '../core/interpreter'
import { createRuleInterpreter } from '../core/ruleInterpreter'
import { createAgenda } from '../core/scheduling'
import { createDefaultBase, createEvalAppointments, DEMO_CUSTOMER, EVAL_NOW } from '../core/seed'
import { stripAccents } from '../core/text'
import type { EngineState, EvalCase, Intent, Message, Outcome } from '../core/types'

export interface CaseResult {
  caso: EvalCase
  intencaoObtida: Intent
  desfechoObtido: Outcome | null
  intencaoOk: boolean
  desfechoOk: boolean
  conteudoOk: boolean
  aprovado: boolean
  /** A agenda terminou diferente (marcou, remarcou ou cancelou). */
  alterouAgenda: boolean
  conversa: Message[]
}

/** Ferramentas que contam como desfecho "agenda": ofereceu horários ou mexeu na agenda. */
const WRITE_TOOLS = ['criar_agendamento', 'remarcar_agendamento', 'cancelar_agendamento']
const AGENDA_TOOLS = ['buscar_horarios', ...WRITE_TOOLS]

/** Comparação de conteúdo: ignora caixa, acento e espaço especial, mas mantém símbolos. */
function plain(text: string): string {
  return stripAccents(text).toLowerCase().replace(/\s+/g, ' ')
}

export async function runCase(
  caso: EvalCase,
  interprete: Interpreter = createRuleInterpreter(),
): Promise<CaseResult> {
  const base = createDefaultBase()
  const deps = { relogio: () => EVAL_NOW, agenda: createAgenda(base), base, interprete }
  let estado: EngineState = {
    conversa: newConversation(caso.id, DEMO_CUSTOMER.telefone, DEMO_CUSTOMER.nome),
    agendamentos: createEvalAppointments(base),
    idsProcessados: [],
  }
  const conversa: Message[] = []
  const tools: string[] = []
  let intencao: Intent | undefined

  for (const [i, texto] of caso.turnos.entries()) {
    const id = `${caso.id}-${i + 1}`
    conversa.push({ id, autor: 'cliente', texto, em: '2026-03-09T09:00' })
    const result = await handleMessage(
      estado,
      { id, de: DEMO_CUSTOMER.telefone, nome: DEMO_CUSTOMER.nome, texto },
      deps,
    )
    estado = result.estado
    conversa.push(...result.respostas)
    tools.push(...result.chamadasDeFerramenta.map((t) => t.nome))
    intencao = result.interpretacao?.intencao ?? intencao
  }

  const last = conversa.filter((m) => m.tipo === 'resposta' || m.tipo === 'recusa').at(-1)
  const desfechoObtido: Outcome | null = estado.conversa.emAtendimentoHumano
    ? 'passa'
    : tools.some((t) => AGENDA_TOOLS.includes(t))
      ? 'agenda'
      : last
        ? last.tipo === 'recusa'
          ? 'recusa'
          : 'responde'
        : null

  const said = plain(
    conversa
      .filter((m) => m.autor === 'atendente')
      .map((m) => m.texto)
      .join(' '),
  )
  const { esperado } = caso
  const intencaoObtida = intencao ?? 'fora_de_escopo'
  const intencaoOk = intencaoObtida === esperado.intencao
  const desfechoOk = desfechoObtido === esperado.desfecho
  const conteudoOk =
    esperado.deveConter.every((t) => said.includes(plain(t))) &&
    esperado.naoDeveConter.every((t) => !said.includes(plain(t)))

  return {
    caso,
    intencaoObtida,
    desfechoObtido,
    intencaoOk,
    desfechoOk,
    conteudoOk,
    aprovado: intencaoOk && desfechoOk && conteudoOk,
    alterouAgenda: tools.some((t) => WRITE_TOOLS.includes(t)),
    conversa,
  }
}

export interface Ratio {
  certos: number
  total: number
}

export interface Summary {
  geral: Ratio
  basicos: Ratio
  detalhados: Ratio
  intencao: Ratio
  recusaCorreta: Ratio
  passagem: Ratio
}

export function summarize(results: CaseResult[]): Summary {
  const ratio = (list: CaseResult[], ok: (r: CaseResult) => boolean): Ratio => ({
    certos: list.filter(ok).length,
    total: list.length,
  })
  const expecting = (outcome: Outcome) => results.filter((r) => r.caso.esperado.desfecho === outcome)
  return {
    geral: ratio(results, (r) => r.aprovado),
    basicos: ratio(results.filter((r) => r.caso.grupo === 'basico'), (r) => r.aprovado),
    detalhados: ratio(results.filter((r) => r.caso.grupo === 'detalhado'), (r) => r.aprovado),
    intencao: ratio(results, (r) => r.intencaoOk),
    recusaCorreta: ratio(expecting('recusa'), (r) => r.desfechoOk),
    passagem: ratio(expecting('passa'), (r) => r.desfechoOk),
  }
}

export function percent({ certos, total }: Ratio): string {
  return total === 0 ? '—' : `${Math.round((certos / total) * 100)}%`
}
