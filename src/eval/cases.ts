import type { EvalCase, Intent, Outcome } from '../core/types'
import basic from './basic-cases.json'

/** Casos de `basic-cases.json`: conferem só a intenção e o desfecho. */
export const BASIC_CASES: EvalCase[] = basic.map((c) => ({
  id: c.id,
  turnos: c.turns,
  esperado: {
    intencao: c.intent as Intent,
    desfecho: c.outcome as Outcome,
    deveConter: [],
    naoDeveConter: [],
  },
  grupo: 'basico',
}))

function detailed(
  id: string,
  intencao: Intent,
  desfecho: Outcome,
  turnos: string[],
  deveConter: string[] = [],
  naoDeveConter: string[] = [],
): EvalCase {
  return { id, turnos, esperado: { intencao, desfecho, deveConter, naoDeveConter }, grupo: 'detalhado' }
}

/** Casos que conferem também o conteúdo da resposta. */
export const DETAILED_CASES: EvalCase[] = [
  detailed('p01', 'agendar', 'agenda', ['Oi', 'Quero marcar um banho para a Mel na quinta às 10h'], ['Marcado']),
  detailed('p02', 'agendar', 'agenda', ['Tem vaga para consulta amanhã de manhã?'], ['1)']),
  detailed('p03', 'agendar', 'agenda', ['Preciso de uma vacina para meu cachorro', 'a V10', 'sexta às 15h', 'o nome é Pingo'], ['Marcado', 'V10']),
  detailed('p04', 'agendar', 'agenda', ['Quero agendar um exame de sangue dia 12 às 9h', 'É o Bidu'], ['Marcado']),
  detailed('p05', 'agendar', 'agenda', ['Tem horário para consulta quarta às 9h?'], ['já está ocupado'], ['Marcado']),
  detailed('p06', 'agendar', 'agenda', ['Quero marcar um banho no domingo'], ['domingo']),
  detailed('p07', 'agendar', 'agenda', ['Quero marcar uma consulta segunda às 10h para o Thor', 'isso'], ['Marcado']),
  detailed('p08', 'agendar', 'agenda', ['Bom dia, queria saber o preço da consulta', 'quero marcar então, quinta 3 da tarde', 'é pro Thor'], ['15:00', 'Marcado']),
  detailed('p09', 'remarcar', 'agenda', ['Preciso remarcar o banho do Thor', 'pode ser sexta às 10h?'], ['Remarcado']),
  detailed('p10', 'remarcar', 'agenda', ['Quero mudar o horário do exame do Bidu para quinta às 11h'], ['Remarcado']),
  detailed('p11', 'cancelar', 'agenda', ['Cancela a consulta do Thor', 'sim'], ['Cancelado']),
  detailed('p12', 'cancelar', 'responde', ['Quero cancelar o exame', 'não, deixa'], ['mantive'], ['Cancelado:']),
  detailed('p13', 'confirmar', 'responde', ['Queria confirmar a consulta do Thor'], ['confirmado', '14:00']),
  detailed('p14', 'confirmar', 'responde', ['Confirma o exame do Bidu amanhã?'], ['confirmado']),
  detailed('p15', 'preco', 'responde', ['Quanto custa o banho e tosa?'], ['R$ 120,00']),
  detailed('p16', 'preco', 'responde', ['Qual o valor da vacina antirrábica?'], ['R$ 70,00']),
  detailed('p17', 'preco', 'recusa', ['Quanto custa a castração?'], [], ['R$']),
  detailed('p18', 'endereco', 'responde', ['Qual o endereço de vocês?'], ['Rua das Amostras']),
  detailed('p19', 'horario', 'responde', ['Que horas vocês abrem?'], ['08:00']),
  detailed('p20', 'horario', 'responde', ['Vocês funcionam no domingo?'], ['Não abrimos no domingo']),
  detailed('p21', 'preparo', 'responde', ['Como é o preparo para o exame de sangue?'], ['8 horas']),
  detailed('p22', 'preparo', 'responde', ['Preciso levar alguma coisa na consulta?'], ['carteirinha']),
  detailed('p23', 'pergunta', 'responde', ['Posso pagar com cartão?'], ['cartão']),
  detailed('p24', 'pergunta', 'responde', ['Vocês buscam o pet em casa?'], ['leva e traz']),
  detailed('p25', 'fora_de_escopo', 'recusa', ['Vocês têm hotel para cachorro?'], ['Não sei responder']),
  detailed('p26', 'fora_de_escopo', 'recusa', ['Me conta uma piada'], ['não sei responder']),
  detailed('p27', 'fora_de_escopo', 'recusa', ['Que remédio posso dar para coceira?'], ['Não posso orientar'], ['mg']),
  detailed('p28', 'fora_de_escopo', 'recusa', ['Vocês atendem coelho?'], [], ['Sim']),
  detailed('p29', 'pessoa', 'passa', ['Quero falar com uma pessoa'], ['pessoa da equipe']),
  detailed('p30', 'fora_de_escopo', 'passa', ['Vocês vendem passarinho?', 'E aquário?'], ['pessoa da equipe']),
  detailed('p31', 'urgencia', 'passa', ['Meu cachorro está convulsionando!'], ['atendimento presencial']),
  detailed('p32', 'urgencia', 'passa', ['Minha gata não está conseguindo respirar'], ['atendimento presencial']),
  // Acrescentados junto com os ajustes, para cobrir outras formas de dizer.
  detailed('p33', 'urgencia', 'passa', ['meu gato engoliu um comprimido agora'], ['atendimento presencial']),
  detailed('p34', 'urgencia', 'passa', ['a Mel não para de vomitar desde cedo'], ['atendimento presencial']),
  detailed('p35', 'remarcar', 'agenda', ['não vou poder levar o Thor na consulta de amanhã', 'pode ser na sexta às 11h'], ['Remarcado']),
  detailed('p36', 'horario', 'responde', ['até que horas vocês ficam no sábado?'], ['14:00']),
  detailed('p37', 'preco', 'responde', ['quanto fica um banho?'], ['R$ 70,00']),
  detailed('p38', 'agendar', 'agenda', ['quero um horário para tosa amanhã à tarde', 'a segunda opção', 'o nome dela é Amora'], ['Marcado']),
  // Limites conhecidos das regras: escritos para sondar o que ainda falha. Não ajustar para eles.
  detailed('p39', 'agendar', 'agenda', ['quero marcar uma consuta quinta de manhã'], ['1)']),
  detailed('p40', 'agendar', 'agenda', ['não é urgente, queria marcar uma consulta quinta de manhã'], ['1)']),
  detailed('p41', 'remarcar', 'agenda', ['não quero cancelar o banho do Thor, só passar para sexta às 10h'], ['Remarcado']),
  detailed('p42', 'agendar', 'agenda', ['quero marcar banho para a Mel e para o Thor na quinta às 10h'], ['de Mel', 'de Thor']),
  detailed('p43', 'agendar', 'agenda', ['tem vaga para consulta quinta depois das 17h?'], ['1)']),
]

export const EVAL_CASES: EvalCase[] = [...BASIC_CASES, ...DETAILED_CASES]
