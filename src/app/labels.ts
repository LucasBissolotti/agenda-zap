import type { Intent } from '../core/types'

/** Nome de cada intenção na tela; no código ela continua sem acento. */
export const INTENT_LABELS: Record<Intent, string> = {
  agendar: 'agendar',
  remarcar: 'remarcar',
  cancelar: 'cancelar',
  confirmar: 'confirmar',
  preco: 'preço',
  endereco: 'endereço',
  horario: 'horário',
  preparo: 'preparo',
  pergunta: 'pergunta',
  pessoa: 'pessoa',
  urgencia: 'urgência',
  fora_de_escopo: 'fora do escopo',
}
