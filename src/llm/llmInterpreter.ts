/**
 * Interpretador opcional com modelo de linguagem, para uso apenas em Node
 * (`npm run prova:llm`). Nunca é importado pelo site: a chave não vai para o navegador.
 *
 * O modelo só extrai intenção e campos. Datas, agenda, conflitos e respostas
 * continuam no código. Não há teste contra a API real: só com resposta simulada.
 */
import { z } from 'zod'
import { parseDateTime } from '../core/dates'
import type { InterpretContext, Interpretation, Interpreter } from '../core/interpreter'
import { normalize } from '../core/text'
import { INTENTS } from '../core/types'

const extractionSchema = z.object({
  intencao: z.enum(INTENTS).nullable(),
  servicoId: z.string().nullable(),
  /** Trecho com a data, como o cliente escreveu; quem calcula o dia é o código. */
  dataTexto: z.string().nullable(),
  horaTexto: z.string().nullable(),
  pet: z.string().nullable(),
  afirmacao: z.boolean(),
  negacao: z.boolean(),
  saudacao: z.boolean(),
  escolha: z.number().int().min(1).max(3).nullable(),
  orientacaoMedica: z.boolean(),
  assuntoForaDaBase: z.boolean(),
})

export interface LlmOptions {
  apiKey: string
  model: string
  fetchImpl?: typeof fetch
}

function systemPrompt({ base, conversa }: InterpretContext): string {
  return [
    'Você extrai dados de mensagens de clientes de uma clínica veterinária. Não responda ao cliente.',
    `Devolva apenas JSON com as chaves: ${Object.keys(extractionSchema.shape).join(', ')}.`,
    `intencao é uma destas ou null (quando a mensagem só completa um pedido): ${INTENTS.join(', ')}.`,
    `Serviços (servicoId): ${base.servicos.map((s) => `${s.id} = ${s.nome}`).join('; ')}.`,
    'dataTexto e horaTexto: copie o trecho da mensagem; não calcule datas.',
    `Etapa atual da conversa: ${conversa.etapa}.`,
  ].join('\n')
}

const NOTHING: Interpretation = {
  compreendido: false,
  campos: {},
  diasCitados: [],
  afirmacao: false,
  negacao: false,
  saudacao: false,
  orientacaoMedica: false,
  assunto: [],
}

export function createLlmInterpreter({ apiKey, model, fetchImpl = fetch }: LlmOptions): Interpreter {
  return {
    nome: `llm:${model}`,
    async interpretar(texto, contexto) {
      const response = await fetchImpl('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt(contexto) },
            { role: 'user', content: texto },
          ],
        }),
      })
      if (!response.ok) throw new Error(`API respondeu ${response.status}`)

      const body = (await response.json()) as { choices?: { message?: { content?: string } }[] }
      let raw: unknown
      try {
        raw = JSON.parse(body.choices?.[0]?.message?.content ?? '')
      } catch {
        return NOTHING
      }
      const parsed = extractionSchema.safeParse(raw)
      if (!parsed.success) return NOTHING

      const data = parsed.data
      const when = parseDateTime(
        normalize(`${data.dataTexto ?? ''} ${data.horaTexto ?? ''}`),
        contexto.agora,
      )
      const service = contexto.base.servicos.find((s) => s.id === data.servicoId)

      const result: Interpretation = {
        compreendido: true,
        campos: {
          ...(service ? { servicoId: service.id } : {}),
          ...(when.data ? { data: when.data } : {}),
          ...(when.hora ? { hora: when.hora } : {}),
          ...(when.periodo ? { periodo: when.periodo } : {}),
          ...(data.pet ? { pet: data.pet } : {}),
        },
        diasCitados: [],
        afirmacao: data.afirmacao,
        negacao: data.negacao,
        saudacao: data.saudacao,
        orientacaoMedica: data.orientacaoMedica,
        assunto: data.assuntoForaDaBase ? ['fora'] : [],
      }
      if (data.intencao) result.intencao = data.intencao
      if (data.escolha) result.escolha = data.escolha
      if (when.ambigua) result.dataAmbigua = when.ambigua
      if (when.invalida) result.dataInvalida = when.invalida
      return result
    },
  }
}
