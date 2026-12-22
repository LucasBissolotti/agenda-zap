import { describe, expect, it } from 'vitest'
import flow from '../../integrations/n8n-fluxo-exemplo.json'
import { createHandler, sign } from '../../integrations/webhook-handler-exemplo'
import { buildWebhook, parseWebhook } from '../../src/core/webhook'
import { setup } from './helpers'

const message = (texto: string, id = 'wamid.1') => ({
  id,
  de: '5500900000001',
  nome: 'Marina Exemplo',
  texto,
})
const payload = (texto: string, id?: string) => buildWebhook(message(texto, id), new Date(0))
const BOOKING = 'quero marcar um banho sexta às 10h para a Mel'

describe('payload no formato da Cloud API', () => {
  it('extrai a mensagem de texto', () => {
    expect(parseWebhook(payload('oi'))).toEqual({
      ok: true,
      ignoradas: 0,
      mensagens: [message('oi')],
    })
  })

  it.each([
    ['nulo', null],
    ['texto solto', 'oi'],
    ['objeto de outro produto', { ...payload('oi'), object: 'page' }],
    ['sem entradas', { object: 'whatsapp_business_account', entry: [] }],
    ['texto sem corpo', JSON.parse(JSON.stringify(payload('oi')).replace(',"text":{"body":"oi"}', ''))],
    ['telefone inválido', JSON.parse(JSON.stringify(payload('oi')).replaceAll('5500900000001', 'abc'))],
  ])('rejeita %s', (_name, input) => {
    expect(parseWebhook(input)).toMatchObject({ ok: false })
  })

  it('ignora tipos que não são texto', () => {
    const audio = JSON.parse(
      JSON.stringify(payload('oi')).replace('"type":"text","text":{"body":"oi"}', '"type":"audio"'),
    )
    expect(parseWebhook(audio)).toEqual({ ok: true, ignoradas: 1, mensagens: [] })
  })
})

describe('idempotência', () => {
  it('a mesma mensagem entregue duas vezes reserva uma vez só', async () => {
    const t = setup()
    expect(await t.say(BOOKING, 'wamid.A')).toContain('Marcado')
    const before = t.state().agendamentos
    expect(await t.say(BOOKING, 'wamid.A')).toBe('')
    expect(t.state().agendamentos).toEqual(before)
    expect(t.tools.at(-1)?.nome).toBe('ignorar_mensagem_repetida')
  })
})

describe('handler de exemplo (requisições simuladas)', () => {
  const create = () =>
    createHandler({ verifyToken: 'token-de-teste', appSecret: 'segredo-de-teste', deps: setup().deps })
  const post = (body: string, signature = sign(body, 'segredo-de-teste')) => ({
    method: 'POST',
    url: '/webhook',
    headers: { 'x-hub-signature-256': signature },
    body,
  })
  const get = (token: string) => ({
    method: 'GET',
    url: `/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=123`,
    headers: {},
    body: '',
  })

  it('responde ao desafio de verificação só com o token certo', async () => {
    expect(await create()(get('token-de-teste'))).toEqual({ status: 200, body: '123' })
    expect((await create()(get('errado'))).status).toBe(403)
  })

  it('recusa assinatura, JSON, formato e método inválidos', async () => {
    const handle = create()
    expect((await handle(post('{}', 'sha256=00'))).status).toBe(401)
    expect((await handle(post('{'))).status).toBe(400)
    expect((await handle(post('{}'))).status).toBe(400)
    expect((await handle({ ...post('{}'), method: 'DELETE' })).status).toBe(405)
  })

  it('processa a mensagem e não repete na reentrega', async () => {
    const handle = create()
    const body = JSON.stringify(payload(BOOKING))
    const [first, second] = await Promise.all([handle(post(body)), handle(post(body))])
    expect(first.body).toContain('Marcado')
    expect(JSON.parse(second.body)).toEqual({ respostas: [] })
  })

  it('exige os segredos', () => {
    expect(() => createHandler({ verifyToken: '', appSecret: '', deps: setup().deps })).toThrow()
  })
})

describe('fluxo n8n de exemplo', () => {
  it('só liga nós que existem', () => {
    const names = new Set(flow.nodes.map((n) => n.name))
    for (const [source, outputs] of Object.entries(flow.connections)) {
      expect(names.has(source)).toBe(true)
      for (const link of outputs.main.flat()) expect(names.has(link.node)).toBe(true)
    }
  })
})
