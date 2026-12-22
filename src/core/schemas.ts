/** Validação dos dados que o usuário edita e que são lidos do localStorage. */
import { z } from 'zod'

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'use o formato 00:00')
const stamp = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
const required = z.string().trim().min(1, 'preencha este campo')

const shiftSchema = z
  .object({ dia: z.number().int().min(0).max(6), inicio: time, fim: time })
  .refine((s) => s.inicio < s.fim, { message: 'o fim precisa ser depois do início', path: ['fim'] })

export const baseSchema = z.object({
  negocio: z.object({
    nome: required,
    fuso: required,
    intervaloMin: z.number().int().min(0, 'mínimo 0').max(60, 'máximo 60'),
    expediente: z.array(shiftSchema),
  }),
  servicos: z
    .array(
      z.object({
        id: required,
        nome: required,
        duracaoMin: z.number().int('use minutos inteiros').min(5, 'mínimo 5 min').max(480, 'máximo 480 min'),
        precoCentavos: z.number().int('preço inválido').min(0, 'preço inválido').max(10_000_000),
        preparo: z.string().max(500),
        termos: z.array(z.string()),
      }),
    )
    .min(1),
  profissionais: z.array(
    z.object({
      id: required,
      nome: required,
      servicoIds: z.array(z.string()),
      turnos: z.array(shiftSchema),
      pausas: z.array(shiftSchema),
    }),
  ),
  conhecimento: z.array(
    z.object({
      id: required,
      topico: required,
      pergunta: required,
      resposta: required,
      termos: z.array(z.string()).min(1, 'informe ao menos um termo'),
    }),
  ),
})

export const appointmentSchema = z.object({
  id: z.string(),
  servicoId: z.string(),
  profissionalId: z.string(),
  inicio: stamp,
  fim: stamp,
  status: z.enum(['pendente', 'confirmado', 'cancelado']),
  cliente: z.string(),
  pet: z.string(),
  telefone: z.string(),
  mensagemOrigemId: z.string(),
})
