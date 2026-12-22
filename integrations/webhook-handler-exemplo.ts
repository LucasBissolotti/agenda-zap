/**
 * EXEMPLO de handler de webhook para a WhatsApp Cloud API.
 *
 * Testado somente com requisições simuladas (tests/unit/webhook.test.ts).
 * Não foi testado ligado à Meta nem a um n8n real. O estado fica em memória e se perde
 * ao reiniciar; em produção ele precisa de banco de dados.
 *
 * Uso: VERIFY_TOKEN=... APP_SECRET=... npx tsx integrations/webhook-handler-exemplo.ts
 */
import { createHmac, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { pathToFileURL } from 'node:url'
import { handleMessage, newConversation, type EngineDeps } from '../src/core/engine'
import { createRuleInterpreter } from '../src/core/ruleInterpreter'
import { createAgenda } from '../src/core/scheduling'
import { createDefaultBase } from '../src/core/seed'
import { wallClock } from '../src/core/time'
import type { Appointment, Conversation } from '../src/core/types'
import { parseWebhook } from '../src/core/webhook'

export interface HandlerConfig {
  verifyToken: string
  appSecret: string
  deps: EngineDeps
}

export interface WebhookRequest {
  method: string
  url: string
  headers: Record<string, string | undefined>
  body: string
}

export interface WebhookResponse {
  status: number
  body: string
}

export function sign(body: string, secret: string): string {
  return `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`
}

function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}

export function createHandler({ verifyToken, appSecret, deps }: HandlerConfig) {
  if (!verifyToken || !appSecret) throw new Error('VERIFY_TOKEN e APP_SECRET são obrigatórios')
  const conversations = new Map<string, Conversation>()
  let appointments: Appointment[] = []
  let processed: string[] = []
  // Uma mensagem por vez: duas pessoas não podem pegar o mesmo horário.
  let queue: Promise<unknown> = Promise.resolve()

  async function receive(body: string): Promise<WebhookResponse> {
    let payload: unknown
    try {
      payload = JSON.parse(body)
    } catch {
      return { status: 400, body: 'JSON inválido' }
    }
    const parsed = parseWebhook(payload)
    if (!parsed.ok) return { status: 400, body: parsed.erro }

    const respostas: { para: string; texto: string }[] = []
    for (const message of parsed.mensagens) {
      const conversa =
        conversations.get(message.de) ?? newConversation(message.de, message.de, message.nome)
      const result = await handleMessage(
        { conversa, agendamentos: appointments, idsProcessados: processed },
        message,
        deps,
      )
      conversations.set(message.de, result.estado.conversa)
      appointments = result.estado.agendamentos
      processed = result.estado.idsProcessados
      respostas.push(...result.respostas.map((r) => ({ para: message.de, texto: r.texto })))
    }
    // Aqui entraria o envio pela Graph API. O exemplo só devolve o que enviaria.
    return { status: 200, body: JSON.stringify({ respostas }) }
  }

  return async function handle(request: WebhookRequest): Promise<WebhookResponse> {
    const url = new URL(request.url, 'http://localhost')
    if (request.method === 'GET') {
      const ok =
        url.searchParams.get('hub.mode') === 'subscribe' &&
        sameText(url.searchParams.get('hub.verify_token') ?? '', verifyToken)
      return ok
        ? { status: 200, body: url.searchParams.get('hub.challenge') ?? '' }
        : { status: 403, body: 'token inválido' }
    }
    if (request.method !== 'POST') return { status: 405, body: 'método não suportado' }
    const signature = request.headers['x-hub-signature-256'] ?? ''
    if (!sameText(signature, sign(request.body, appSecret))) {
      return { status: 401, body: 'assinatura inválida' }
    }
    const result = queue.then(() => receive(request.body))
    queue = result.catch(() => undefined)
    return result
  }
}

function main(): void {
  const base = createDefaultBase()
  const handle = createHandler({
    verifyToken: process.env.VERIFY_TOKEN ?? '',
    appSecret: process.env.APP_SECRET ?? '',
    deps: {
      relogio: () => wallClock(new Date(), base.negocio.fuso),
      agenda: createAgenda(base),
      base,
      interprete: createRuleInterpreter(),
    },
  })
  createServer((req, res) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > 1_000_000) req.destroy()
      else chunks.push(chunk)
    })
    req.on('end', () => {
      const headers = Object.fromEntries(
        Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
      )
      handle({
        method: req.method ?? 'GET',
        url: req.url ?? '/',
        headers,
        body: Buffer.concat(chunks).toString('utf8'),
      })
        .then(({ status, body }) => res.writeHead(status).end(body))
        .catch(() => res.writeHead(500).end('erro interno'))
    })
  }).listen(Number(process.env.PORT ?? 3000))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
