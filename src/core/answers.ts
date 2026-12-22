/**
 * Leitura estrita de "sim", "não" e "deixa pra lá".
 *
 * A mensagem inteira precisa ser formada por expressões conhecidas: uma palavra
 * a mais ("ok, vou pensar", "claro que não", "sim, não sei") e a resposta deixa de
 * valer. O que mexe na agenda só acontece com uma resposta sem dúvida; no resto,
 * o atendente pergunta de novo.
 *
 * Vale o mesmo para pedidos com dia e hora (`isClearRequest`): uma palavra fora do
 * vocabulário de pedido ("às 10h é muito cedo") e o atendente pergunta antes de gravar.
 */
import { splitExcluded } from './dates'
import { normalize } from './text'

const YES = [
  'sim', 's', 'isso', 'isso mesmo', 'isso ai', 'pode', 'pode sim', 'claro', 'claro que sim',
  'com certeza', 'confirmo', 'positivo', 'quero', 'quero sim',
]
/** Concordâncias fracas: servem para aceitar uma data ou um horário, nunca para cancelar. */
const WEAK_YES = [
  'ok', 'okay', 'beleza', 'certo', 'combinado', 'fechado', 'perfeito', 'otimo', 'pode ser',
  'esta bom', 'esta otimo', 'tudo bem', 'confirmado',
]
const POLITE = ['por favor', 'obrigado', 'obrigada', 'entao', 'mesmo', 'ai', 'la', 'ah', 'e']

const CANCEL = [
  'cancela', 'cancelar', 'pode cancelar', 'quero cancelar', 'vou cancelar', 'preciso cancelar',
  'desmarca', 'desmarcar', 'pode desmarcar', 'quero desmarcar', 'preciso desmarcar', 'libera',
  'liberar', 'pode liberar', 'confirmo o cancelamento',
]
/** Motivo dado junto com o cancelamento: não muda o sentido da resposta. */
const REASONS = [
  'surgiu um imprevisto', 'tive um imprevisto', 'aqui', 'infelizmente', 'nao vou conseguir ir',
  'nao vou poder ir', 'nao poderei ir',
]

const KEEP = [
  'nao', 'melhor nao', 'nao quero', 'nao precisa', 'nao obrigado', 'nao obrigada', 'claro que nao',
  'isso nao', 'de jeito nenhum', 'nao cancela', 'nao cancele', 'nao cancelar', 'nao quero cancelar',
  'nao precisa cancelar', 'nao desmarca', 'nao quero desmarcar', 'deixa', 'deixa como esta',
  'deixa assim', 'deixa para la', 'deixa quieto', 'pode deixar', 'esquece', 'esquece isso',
  'mantem', 'manter', 'mantenha', 'pode manter', 'quero manter', 'deixa marcado',
]
const PAUSE = ['espera', 'pera', 'perai', 'calma', 'na verdade']

const REMINDER_CONFIRM = [
  'confirma', 'confirmar', 'confirmo sim', 'pode confirmar', 'vou', 'vou sim', 'vamos', 'vamos sim',
  'estarei la', 'vou estar la', 'estarei ai', 'vou estar ai', 'confirmo presenca', 'confirmo minha presenca',
]

const GIVE_UP = [
  'esquece', 'esquece isso', 'deixa', 'deixa para la', 'deixa quieto', 'deixa como esta',
  'deixa assim', 'deixa isso', 'pode deixar', 'desisto', 'desisti', 'nao quero', 'nao quero mais',
  'nao preciso', 'nao preciso mais', 'nao precisa', 'nao quero marcar', 'nao quero mais marcar',
  'nao vou marcar', 'nao quero remarcar', 'nao quero mais remarcar', 'nao quero mudar',
  'melhor nao', 'cancela isso', 'nenhum', 'nenhuma', 'sair',
]

/**
 * Verdadeiro se o texto inteiro se divide em expressões das listas e ao menos uma
 * delas é do grupo principal.
 */
function madeOf(text: string, core: string[], extra: string[]): boolean {
  const words = normalize(text).split(' ').filter(Boolean)
  const coreSet = new Set(core)
  const extraSet = new Set(extra)
  // best[i]: as i primeiras palavras foram cobertas; o valor diz se já houve expressão principal.
  const best: (boolean | undefined)[] = [false]
  for (let i = 0; i < words.length; i++) {
    const state = best[i]
    if (state === undefined) continue
    for (let j = i + 1; j <= Math.min(words.length, i + 6); j++) {
      const phrase = words.slice(i, j).join(' ')
      const isCore = coreSet.has(phrase)
      if (!isCore && !extraSet.has(phrase)) continue
      best[j] = best[j] || state || isCore
    }
  }
  return words.length > 0 && best[words.length] === true
}

const isQuestion = (text: string) => text.includes('?')

/** Só estes sinais acompanham um sim; "sim 👎" e "pode 🤔" não são um sim. */
const FRIENDLY_EMOJI = /[👍✅🙏😊🙂😀😄😉❤♥🐶🐱🐾]/gu
const hasDoubtfulEmoji = (text: string) =>
  /\p{Extended_Pictographic}/u.test(text.replace(FRIENDLY_EMOJI, ''))

/** Pergunta, sinal de dúvida ou promessa de confirmar depois: não é uma resposta. */
const isUnsure = (text: string) =>
  isQuestion(text) || hasDoubtfulEmoji(text) || /\bvou confirmar\b/.test(normalize(text))

const NEGATED_CANCEL =
  /\bnao (?:pode |quero |precisa |preciso |vai |vou )?(?:cancel|desmarc|liber)[a-z]*/g

/**
 * Tira do texto o cancelamento negado ("não pode cancelar"). A pontuação separa:
 * em "não, pode cancelar" o pedido continua valendo.
 */
export function withoutNegatedCancel(text: string): string {
  return text
    .split(/[,.;!?]+/)
    .map((part) => normalize(part).replace(NEGATED_CANCEL, ' ').trim())
    .filter(Boolean)
    .join(' ')
}

function negatesCancel(text: string): boolean {
  return withoutNegatedCancel(text) !== normalize(text)
}

/** "Confirma o cancelamento?": só um sim sem dúvida cancela. */
export function confirmsCancel(text: string): boolean {
  if (isUnsure(text) || negatesCancel(text)) return false
  return madeOf(text, [...YES, ...CANCEL], [...WEAK_YES, ...POLITE, ...REASONS])
}

/** "Confirma o cancelamento?": resposta que manda manter o horário. */
export function keepsAppointment(text: string): boolean {
  if (isQuestion(text)) return false
  return madeOf(text, KEEP, [...POLITE, ...PAUSE, ...WEAK_YES])
}

/** Resposta ao lembrete: confirma a presença. */
export function confirmsReminder(text: string): boolean {
  if (isUnsure(text)) return false
  return madeOf(text, [...YES, ...REMINDER_CONFIRM, 'confirmado'], [...WEAK_YES, ...POLITE])
}

/** Resposta ao lembrete: libera o horário. */
export function releasesAppointment(text: string): boolean {
  if (isUnsure(text) || negatesCancel(text)) return false
  // "Cancela não" é o jeito falado de dizer "não cancela".
  const words = REASONS.reduce((rest, reason) => rest.replace(reason, ' '), normalize(text))
  if (/\b(?:cancel|desmarc|liber)[a-z]* +nao\b/.test(words)) return false
  // "Ah, não!" é susto, não resposta: interjeições não acompanham o não.
  const polite = POLITE.filter((word) => word !== 'ah' && word !== 'ai' && word !== 'la')
  return madeOf(text, ['nao', 'nao obrigado', 'nao obrigada', ...CANCEL], [...polite, ...REASONS])
}

/** Sim simples, para aceitar a data ou o horário que o atendente propôs. */
export function affirms(text: string): boolean {
  if (isUnsure(text)) return false
  return madeOf(text, [...YES, ...WEAK_YES], [...POLITE, 'confirma'])
}

/** A mensagem inteira é uma desistência do pedido em andamento. */
export function givesUp(text: string): boolean {
  if (isQuestion(text)) return false
  return madeOf(text, GIVE_UP, [...POLITE, ...PAUSE, ...WEAK_YES, 'nao'])
}

/** "Cancela" dito no meio de uma marcação que ainda não existe na agenda. */
export function dropsDraft(text: string): boolean {
  if (isQuestion(text)) return false
  return madeOf(text, ['cancela', 'cancelar', 'pode cancelar', 'cancela ai'], [...POLITE, ...PAUSE])
}

/** Um "não" sozinho (ou com cortesia). */
export function isPlainNo(text: string): boolean {
  if (isQuestion(text)) return false
  return madeOf(text, ['nao', 'nao obrigado', 'nao obrigada'], POLITE)
}

/** Sim a "posso marcar?" ou "o nome do pet é Faro?": também vale repetir o verbo. */
export function confirmsBooking(text: string): boolean {
  if (isUnsure(text)) return false
  const verbs = ['e sim', 'e isso', 'pode marcar', 'marca', 'pode agendar', 'pode remarcar', 'remarca', 'pode passar']
  return madeOf(text, [...YES, ...verbs], [...WEAK_YES, ...POLITE])
}

/** Palavras que um pedido direto de horário costuma ter. */
const REQUEST_WORDS = new Set(
  (
    'oi ola opa bom boa dia tarde noite manha por favor obrigado obrigada entao mesmo ai la tambem ' +
    'sim s ok okay beleza certo combinado fechado perfeito otimo isso claro certeza confirmo positivo ' +
    'quero queria gostaria preciso pode podemos ser esta bom tudo bem consigo da voce eu vou vamos bora ' +
    'otima perfeita certa certinho combinada show legal valeu levar encaixar encaixa ' +
    'marcar marca marque agendar agenda agende remarcar remarca remarque reagendar mudar muda trocar ' +
    'troca alterar passar passa confirmar confirma confirmando confirmado marcado marcada ne so prefiro fico fica ' +
    'ficar serve melhor um uma umas o a os as de do dos das no na nos nas em para pro e com pelo pela ' +
    'pelas esse essa este meu minha dele dela pet nome cachorro cachorra cao cadela gato gata filhote ' +
    'horario hora horas h hs meio meia meio-dia opcao numero primeiro primeira segundo terceiro terceira ' +
    'dr dra doutor doutora domingo segunda terca quarta quinta sexta sabado feira semana proximo proxima ' +
    'hoje amanha janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'
  ).split(' '),
)

const NUMERIC = /^(\d{1,2}(h(\d{2})?|hs|:\d{2}h?)?|\d{1,2}\/\d{1,2}(\/\d{2,4})?)$/

/** Com "?", só conta como pedido o que pede ("pode ser sexta?"), não o que sonda ("tem vaga?"). */
const ASKING_FOR = /\b(pode|quero|queria|preciso|gostaria|consigo|da para|marcar?|remarcar?|passar?|confirmar?)\b/

/** "Vou passar" e "fica pra próxima" são recusas feitas só de palavras de pedido. */
const PASSES = /\bvou passar\b(?! para)|\bfica para (a )?(proxima|outra)( vez)?$/

/** Recusas que não desfazem o pedido: o dia descartado, "não quero cancelar", "não vou poder ir". */
function withoutSettledRefusals(text: string): string {
  const corrected = text.replace(/^\s*n[aã]o\s*[,.;!]\s*/i, '')
  const rest = splitExcluded(withoutNegatedCancel(corrected)).kept
  return rest
    .replace(/\bnao (vou|vamos|posso|consigo|poderei) ((conseguir|poder) )?(ir|comparecer|levar)\b/g, ' ')
    .replace(/\bnao e (urgente|urgencia)\b/g, ' ')
    .replace(/\b(depois de amanha|que vem|se chama)\b/g, ' ')
}

/** Sobrou um "não" que não se explica pelas formas acima. */
export function refusesSomething(text: string): boolean {
  return /\b(nao|nem|nunca|jamais)\b/.test(withoutSettledRefusals(text))
}

/**
 * Pedido ou escolha sem ressalva: só palavras de pedido, mais as que o chamador conhece
 * (serviços, profissionais, pet). Qualquer outra coisa pede confirmação antes de gravar.
 */
export function isClearRequest(text: string, known: string[]): boolean {
  if (hasDoubtfulEmoji(text) || /\bvou confirmar\b/.test(normalize(text))) return false
  if (PASSES.test(normalize(text))) return false
  if (isQuestion(text) && (!ASKING_FOR.test(normalize(text)) || /^tem\b/.test(normalize(text)))) {
    return false
  }
  const extra = new Set(known.flatMap((k) => normalize(k).split(' ')))
  return withoutSettledRefusals(text)
    .split(' ')
    .filter(Boolean)
    .flatMap((word) => (extra.has(word) || NUMERIC.test(word) ? [] : word.split('-')))
    .every((word) => REQUEST_WORDS.has(word) || extra.has(word))
}
