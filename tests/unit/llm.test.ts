import { describe, expect, it, vi } from 'vitest'
import { handleMessage } from '../../src/core/engine'
import { createLlmInterpreter } from '../../src/llm/llmInterpreter'
import { setup } from './helpers'

const answer = (content: string) =>
  vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] })))

const extraction = {
  intencao: 'agendar',
  servicoId: 'banho',
  dataTexto: 'sexta',
  horaTexto: 'às 10h',
  pet: 'Mel',
  afirmacao: false,
  negacao: false,
  saudacao: false,
  escolha: null,
  orientacaoMedica: false,
  assuntoForaDaBase: false,
}

async function run(fetchImpl: typeof fetch, texto = 'qualquer frase') {
  const t = setup()
  const interprete = createLlmInterpreter({ apiKey: 'chave-de-teste', model: 'modelo', fetchImpl })
  return handleMessage(
    t.state(),
    { id: 'a', de: '5500900000001', nome: 'Marina', texto },
    { ...t.deps, interprete },
  )
}

describe('interpretador com modelo (API simulada)', () => {
  it('usa o que o modelo extraiu, mas a agenda é decidida pelo código', async () => {
    const fetchImpl = answer(JSON.stringify(extraction))
    const result = await run(fetchImpl, 'quero marcar banho sexta às 10h para a Mel')
    expect(result.chamadasDeFerramenta.map((c) => c.nome)).toContain('criar_agendamento')
    expect(result.estado.agendamentos.at(-1)?.inicio).toBe('2026-03-13T10:00')
    expect(fetchImpl).toHaveBeenCalledOnce()
  })

  it('não grava só porque o modelo disse que é um pedido', async () => {
    const result = await run(answer(JSON.stringify(extraction)), 'sexta às 10h é muito cedo para a Mel')
    expect(result.chamadasDeFerramenta.map((c) => c.nome)).not.toContain('criar_agendamento')
  })

  it('ignora serviço que não existe na base', async () => {
    const result = await run(answer(JSON.stringify({ ...extraction, servicoId: 'cirurgia' })))
    expect(result.respostas[0]?.texto).toContain('Qual serviço')
  })

  it('trata resposta fora do formato como não entendida', async () => {
    for (const content of ['não é JSON', '{"intencao":"inventada"}']) {
      const result = await run(answer(content))
      expect(result.interpretacao?.compreendido).toBe(false)
    }
  })

  it('propaga erro da API', async () => {
    await expect(run(vi.fn(async () => new Response('', { status: 500 })))).rejects.toThrow('500')
  })
})
