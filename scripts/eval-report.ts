/** Roda a prova e atualiza a tabela do README. */
import { readFileSync, writeFileSync } from 'node:fs'
import { EVAL_CASES } from '../src/eval/cases'
import { REPORT_END, REPORT_START, renderReport } from '../src/eval/report'
import { runCase } from '../src/eval/run'

async function main() {
  const results = []
  for (const c of EVAL_CASES) results.push(await runCase(c))
  const report = renderReport(results)
  const readme = readFileSync('README.md', 'utf8')
  const start = readme.indexOf(REPORT_START)
  const end = readme.indexOf(REPORT_END)
  if (start < 0 || end < 0) throw new Error('marcadores da prova não encontrados no README')
  writeFileSync('README.md', readme.slice(0, start) + report + readme.slice(end + REPORT_END.length))
  console.log(report)
}

main().catch((error: unknown) => {
  console.error(error)
  process.exit(1)
})
