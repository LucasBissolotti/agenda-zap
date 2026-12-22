/** Tabela da prova em Markdown, gravada no README por `npm run prova`. */
import { percent, summarize, type CaseResult, type Ratio } from './run'

export const REPORT_START = '<!-- prova:inicio -->'
export const REPORT_END = '<!-- prova:fim -->'

const cell = (ratio: Ratio) => `${percent(ratio)} (${ratio.certos}/${ratio.total})`

/** O que a resposta precisava conter (ou não) e se conferiu. */
function contentCheck({ caso, conteudoOk }: CaseResult): string {
  const { deveConter, naoDeveConter } = caso.esperado
  const required = [
    ...deveConter.map((t) => `contém "${t}"`),
    ...naoDeveConter.map((t) => `sem "${t}"`),
  ]
  if (required.length === 0) return '-'
  return `${required.join(', ')}: ${conteudoOk ? 'conferiu' : 'não conferiu'}`
}

export function renderReport(results: CaseResult[]): string {
  const s = summarize(results)
  const agenda = results.filter(
    (r) => r.caso.grupo === 'basico' && r.caso.esperado.desfecho === 'agenda',
  )
  const failures = results.filter((r) => !r.aprovado)

  return [
    REPORT_START,
    '',
    `| Todos os casos (${results.length}) | Resultado |`,
    '| --- | --- |',
    `| Nota geral | ${cell(s.geral)} |`,
    `| Acerto de intenção | ${cell(s.intencao)} |`,
    `| Recusa correta | ${cell(s.recusaCorreta)} |`,
    `| Passagem para pessoa | ${cell(s.passagem)} |`,
    `| Casos que conferem só intenção e desfecho | ${cell(s.basicos)} |`,
    `| Casos que conferem também o conteúdo | ${cell(s.detalhados)} |`,
    '',
    `Dos ${agenda.length} casos só de intenção e desfecho que esperam "agenda", ${agenda.filter((r) => r.alterouAgenda).length} terminam com a agenda alterada; nos demais o atendente para oferecendo horários.`,
    '',
    'Falhas atuais:',
    '',
    '| Caso | Primeira mensagem | Intenção esperada / obtida | Desfecho esperado / obtido | Conteúdo exigido |',
    '| --- | --- | --- | --- | --- |',
    ...failures.map(
      (r) =>
        `| ${r.caso.id} | ${r.caso.turnos[0]} | ${r.caso.esperado.intencao} / ${r.intencaoObtida} | ${r.caso.esperado.desfecho} / ${r.desfechoObtido ?? 'nenhum'} | ${contentCheck(r)} |`,
    ),
    '',
    REPORT_END,
  ].join('\n')
}
