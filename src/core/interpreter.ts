/**
 * Contrato entre o "entendimento" da frase e as regras da agenda.
 * Quem implementa só diz o que o cliente quer; quem decide o que acontece é `engine.ts`.
 */
import type { Base, Conversation, Intent, Period } from './types'

export interface Interpretation {
  /** Ausente quando a mensagem só completa o que já estava em andamento. */
  intencao?: Intent
  /** false quando nada na frase foi reconhecido. */
  compreendido: boolean
  campos: {
    servicoId?: string
    opcoesServico?: string[]
    data?: string
    hora?: string
    periodo?: Period
    pet?: string
    profissionalId?: string
  }
  dataAmbigua?: { motivo: string; candidatos: string[]; escolher?: boolean }
  dataInvalida?: string
  /** Dia que o cliente descartou; ajuda a achar a reserva de que ele fala. */
  dataExcluida?: string
  /** "Não quero marcar": o cliente recusou o pedido, mesmo citando dia e hora. */
  desistencia?: boolean
  /** Pergunta sobre a própria reserva ("que horas é a minha consulta?"). */
  consultaReserva?: boolean
  /** Pergunta que nenhuma regra cobre: o atendente diz que não sabe. */
  perguntaAberta?: boolean
  /** Pedido por outras opções depois de uma oferta. */
  outraOpcao?: 'tarde' | 'cedo' | 'horario' | 'dia'
  /** Dias da semana citados (0 = domingo), usados em perguntas sobre expediente. */
  diasCitados: number[]
  afirmacao: boolean
  negacao: boolean
  saudacao: boolean
  /** Opção escolhida em uma lista (1, 2 ou 3). */
  escolha?: number
  orientacaoMedica: boolean
  /** Palavras de conteúdo que sobraram: servem para saber se a base cobre o assunto. */
  assunto: string[]
}

export interface InterpretContext {
  agora: Date
  base: Base
  conversa: Conversation
  /** Nomes de pets já cadastrados para este telefone. */
  petsConhecidos: string[]
}

export interface Interpreter {
  nome: string
  interpretar(texto: string, contexto: InterpretContext): Interpretation | Promise<Interpretation>
}
