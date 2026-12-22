/** Formato de webhook da WhatsApp Cloud API (subconjunto usado aqui), validado com Zod. */
import { z } from 'zod'
import type { IncomingMessage } from './types'

const messageSchema = z
  .object({
    from: z.string().regex(/^\d{8,15}$/),
    id: z.string().min(1),
    timestamp: z.string().regex(/^\d+$/),
    type: z.string().min(1),
    text: z.object({ body: z.string().min(1).max(4096) }).optional(),
  })
  .refine((m) => m.type !== 'text' || m.text !== undefined, {
    message: 'mensagem de texto sem text.body',
  })

export const webhookSchema = z.object({
  object: z.literal('whatsapp_business_account'),
  entry: z
    .array(
      z.object({
        id: z.string(),
        changes: z
          .array(
            z.object({
              field: z.literal('messages'),
              value: z.object({
                messaging_product: z.literal('whatsapp'),
                metadata: z.object({ display_phone_number: z.string(), phone_number_id: z.string() }),
                contacts: z
                  .array(z.object({ wa_id: z.string(), profile: z.object({ name: z.string() }) }))
                  .optional(),
                messages: z.array(messageSchema).optional(),
                statuses: z.array(z.unknown()).optional(),
              }),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
})

export type WebhookPayload = z.infer<typeof webhookSchema>

export type ParsedWebhook =
  | { ok: true; mensagens: IncomingMessage[]; ignoradas: number }
  | { ok: false; erro: string }

export function parseWebhook(payload: unknown): ParsedWebhook {
  const parsed = webhookSchema.safeParse(payload)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return { ok: false, erro: `${issue?.path.join('.') || 'payload'}: ${issue?.message ?? 'inválido'}` }
  }
  const mensagens: IncomingMessage[] = []
  let ignoradas = 0
  for (const change of parsed.data.entry.flatMap((e) => e.changes)) {
    const { contacts = [], messages = [] } = change.value
    for (const message of messages) {
      // Áudio, imagem e outros tipos ficam fora desta demonstração.
      if (message.type !== 'text' || !message.text) {
        ignoradas++
        continue
      }
      mensagens.push({
        id: message.id,
        de: message.from,
        nome: contacts.find((c) => c.wa_id === message.from)?.profile.name ?? message.from,
        texto: message.text.body,
      })
    }
  }
  return { ok: true, mensagens, ignoradas }
}

/** Monta o payload que a Meta enviaria para uma mensagem de texto (usado na simulação). */
export function buildWebhook(message: IncomingMessage, sentAt: Date): WebhookPayload {
  return {
    object: 'whatsapp_business_account',
    entry: [
      {
        id: '000000000000000',
        changes: [
          {
            field: 'messages',
            value: {
              messaging_product: 'whatsapp',
              metadata: { display_phone_number: '5500900000000', phone_number_id: '000000000000000' },
              contacts: [{ wa_id: message.de, profile: { name: message.nome } }],
              messages: [
                {
                  from: message.de,
                  id: message.id,
                  timestamp: String(Math.floor(sentAt.getTime() / 1000)),
                  type: 'text',
                  text: { body: message.texto },
                },
              ],
            },
          },
        ],
      },
    ],
  }
}
