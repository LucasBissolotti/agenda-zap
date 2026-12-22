import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import { BASIC_CASES, EVAL_CASES } from '../../src/eval/cases'
import { renderReport } from '../../src/eval/report'
import { runCase, summarize, type CaseResult } from '../../src/eval/run'

let results: CaseResult[]

beforeAll(async () => {
  results = []
  for (const c of EVAL_CASES) results.push(await runCase(c))
})

describe('prova', () => {
  it('tem 40 casos ou mais, sem ids repetidos', () => {
    expect(EVAL_CASES.length).toBeGreaterThanOrEqual(40)
    expect(BASIC_CASES).toHaveLength(15)
    expect(new Set(EVAL_CASES.map((c) => c.id)).size).toBe(EVAL_CASES.length)
  })

  // Trava de regressão. Os casos p39, p42 e p43 são limites conhecidos e hoje falham.
  it('só falha nos limites conhecidos', () => {
    expect(results.filter((r) => !r.aprovado).map((r) => r.caso.id)).toEqual([
      'p39',
      'p42',
      'p43',
    ])
    expect(summarize(results).geral).toEqual({ certos: results.length - 3, total: results.length })
  })

  it('a tabela mostra o conteúdo que não conferiu', () => {
    expect(renderReport(results)).toContain('contém "de Mel", contém "de Thor": não conferiu')
  })

  it('é determinística', async () => {
    const again = await runCase(EVAL_CASES[0]!)
    expect(again).toEqual(results[0])
  })

  it('a tabela do README está em dia (atualize com `npm run prova`)', () => {
    const readme = readFileSync('README.md', 'utf8').replace(/\r\n/g, '\n')
    expect(readme).toContain(renderReport(results))
  })
})
