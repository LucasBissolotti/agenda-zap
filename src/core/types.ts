export const INTENTS = [
  'agendar',
  'remarcar',
  'cancelar',
  'confirmar',
  'preco',
  'endereco',
  'horario',
  'preparo',
  'pergunta',
  'pessoa',
  'urgencia',
  'fora_de_escopo',
] as const
export type Intent = (typeof INTENTS)[number]

export const OUTCOMES = ['responde', 'recusa', 'passa', 'agenda'] as const
export type Outcome = (typeof OUTCOMES)[number]

/** Faixa de horário em um dia da semana (0 = domingo). */
export interface Shift {
  dia: number
  inicio: string
  fim: string
}

export interface Business {
  nome: string
  fuso: string
  /** Folga obrigatória entre dois atendimentos do mesmo profissional. */
  intervaloMin: number
  expediente: Shift[]
}

export interface Service {
  id: string
  nome: string
  duracaoMin: number
  precoCentavos: number
  preparo: string
  /** Palavras que o cliente usa para se referir ao serviço. */
  termos: string[]
}

export interface Professional {
  id: string
  nome: string
  servicoIds: string[]
  turnos: Shift[]
  pausas: Shift[]
}

export type AppointmentStatus = 'pendente' | 'confirmado' | 'cancelado'

export interface Appointment {
  id: string
  servicoId: string
  profissionalId: string
  /** Horário local do negócio, formato yyyy-MM-ddTHH:mm. */
  inicio: string
  fim: string
  status: AppointmentStatus
  cliente: string
  pet: string
  telefone: string
  mensagemOrigemId: string
}

export interface Slot {
  servicoId: string
  profissionalId: string
  inicio: string
  fim: string
}

export interface KnowledgeItem {
  id: string
  topico: string
  pergunta: string
  resposta: string
  termos: string[]
}

export interface Base {
  negocio: Business
  servicos: Service[]
  profissionais: Professional[]
  conhecimento: KnowledgeItem[]
}

export type Period = 'manha' | 'tarde'

export type FlowIntent = 'agendar' | 'remarcar' | 'cancelar' | 'confirmar'

export interface Fields {
  intencao?: FlowIntent
  servicoId?: string
  /** Serviços possíveis quando a frase é ambígua (ex.: "vacina"). */
  opcoesServico?: string[]
  data?: string
  hora?: string
  periodo?: Period
  pet?: string
  /** Nome lido de uma resposta solta, ainda sem o sim do cliente. */
  petSugerido?: string
  /** O dia ou a hora vieram com ressalva: só grava depois de um sim. */
  conferir?: boolean
  /** Profissional pedido pelo cliente. */
  profissionalId?: string
  agendamentoId?: string
  ofertas?: Slot[]
  /** Horários já mostrados, para "outro horário" não repetir. */
  vistos?: string[]
  opcoesReserva?: string[]
  dataSugerida?: string
}

export type Stage =
  | 'livre'
  | 'coletando'
  | 'pedindo_pet'
  | 'oferecendo'
  | 'confirmando_data'
  | 'confirmando_cancelamento'
  | 'escolhendo_reserva'
  | 'confirmando_lembrete'
  | 'com_atendente'

export type HandoffReason = 'pedido' | 'urgencia' | 'falhas'

export interface Conversation {
  id: string
  telefone: string
  cliente: string
  etapa: Stage
  campos: Fields
  falhas: number
  emAtendimentoHumano: boolean
  motivoPassagem?: HandoffReason
}

export type ReplyKind =
  | 'saudacao'
  | 'resposta'
  | 'recusa'
  | 'pergunta'
  | 'oferta'
  | 'acao'
  | 'passagem'
  | 'lembrete'

export interface Message {
  id: string
  autor: 'cliente' | 'atendente'
  texto: string
  em: string
  tipo?: ReplyKind
  /** Onde a informação da resposta está cadastrada. */
  fontes?: string[]
}

export interface ToolCall {
  nome: string
  entrada: unknown
  saida: unknown
}

export interface EngineState {
  conversa: Conversation
  agendamentos: Appointment[]
  idsProcessados: string[]
}

export interface IncomingMessage {
  id: string
  de: string
  nome: string
  texto: string
}

export interface EvalCase {
  id: string
  turnos: string[]
  esperado: {
    intencao: Intent
    desfecho: Outcome
    deveConter: string[]
    naoDeveConter: string[]
  }
  /** "basico": só intenção e desfecho. "detalhado": também o conteúdo da resposta. */
  grupo: 'basico' | 'detalhado'
}
