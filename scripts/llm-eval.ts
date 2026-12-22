/** Roda a prova com o interpretador opcional de modelo de linguagem. */
import { EVAL_CASES } from '../src/eval/cases'
import { percent, runCase, summarize, type CaseResult } from '../src/eval/run'
import { createLlmInterpreter } from '../src/llm/llmInterpreter'

const apiKey = process.env.OPENAI_API_KEY
if (!apiKey) {
  console.error('Defina OPENAI_API_KEY no ambiente. A chave nunca vai para o navegador.')
  process.exit(1)
}

const interpreter = createLlmInterpreter({ apiKey, model: process.env.OPENAI_MODEL ?? 'gpt-4o-mini' })

async function main() {
  const results: CaseResult[] = []
  for (const c of EVAL_CASES) {
    const result = await runCase(c, interpreter)
    results.push(result)
    console.log(`${result.aprovado ? 'ok  ' : 'FALHA'} ${c.id}`)
  }
  const summary = summarize(results)
  console.log(`Nota geral: ${percent(summary.geral)} (${summary.geral.certos}/${summary.geral.total})`)
  console.log(`Intenção correta: ${summary.intencao.certos}/${summary.intencao.total}`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
