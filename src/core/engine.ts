/**
 * Núcleo puro do atendente: recebe o estado e uma mensagem e devolve o novo estado,
 * as respostas e as ferramentas chamadas. Nenhuma regra de agenda mora no interpretador.
 */
import {
  confirmsBooking,
  confirmsCancel,
  confirmsReminder,
  dropsDraft,
  givesUp,
  isClearRequest,
  isPlainNo,
  keepsAppointment,
  refusesSomething,
  releasesAppointment,
} from './answers'
import { HOLIDAY_DATES, holidayName } from './holidays'
import type { Interpretation, Interpreter } from './interpreter'
import { findKnowledge, hoursFact, knowledgeFact, preparoFact, priceFact, type Fact } from './knowledge'
import type { Agenda, SlotProblem } from './scheduling'
import { formatPhone, normalize } from './text'
import { formatDay, formatStamp, parseStamp, toDayKey, toMinutes, toStamp } from './time'
import type {
  Appointment,
  Base,
  Conversation,
  EngineState,
  Fields,
  FlowIntent,
  HandoffReason,
  IncomingMessage,
  Message,
  ReplyKind,
  Service,
  Slot,
  ToolCall,
} from './types'

export interface EngineDeps {
  relogio: () => Date
  agenda: Agenda
  base: Base
  interprete: Interpreter
}

export interface EngineResult {
  estado: EngineState
  respostas: Message[]
  chamadasDeFerramenta: ToolCall[]
  interpretacao: Interpretation | null
}

const MAX_FAILURES = 2

const FLOWS: readonly string[] = ['agendar', 'remarcar', 'cancelar', 'confirmar']

const QUESTIONS: readonly string[] = ['preco', 'endereco', 'horario', 'preparo', 'pergunta']

/** "O nome dele é", "o nome do meu cachorro é", "se chama": o cliente apresentou o pet. */
const INTRODUCES_PET =
  '(?:nome(?: dele| dela| do pet| d[oa](?: meu| minha)? (?:cachorr[oa]|gat[oa]|cadela|cao|filhote))? e|se chama)'

/** Etapas sem nada pendente: o que uma pergunta cita ainda pode valer para o próximo pedido. */
const IDLE: readonly string[] = ['livre', 'coletando']

/** Etapas em que "deixa pra lá" abandona o pedido em andamento. */
const ABANDONABLE: readonly string[] = [
  'coletando',
  'pedindo_pet',
  'oferecendo',
  'escolhendo_reserva',
  'confirmando_data',
]

const UNKNOWN =
  'Não sei responder isso: não tenho essa informação cadastrada. Se quiser, chamo uma pessoa da equipe.'

/** Fim de um atendimento que começa em `inicio` e dura `minutos`. */
function addMinutes(inicio: string, minutos: number): string {
  const date = parseStamp(inicio)
  date.setMinutes(date.getMinutes() + minutos)
  return toStamp(date)
}

const HANDOFF_LABEL: Record<HandoffReason, string> = {
  pedido: 'o cliente pediu uma pessoa',
  urgencia: 'possível urgência',
  falhas: 'o atendente não entendeu ou não soube responder duas vezes seguidas',
}

export function newConversation(id: string, telefone: string, cliente: string): Conversation {
  return {
    id,
    telefone,
    cliente,
    etapa: 'livre',
    campos: {},
    falhas: 0,
    emAtendimentoHumano: false,
  }
}

/** Reservas futuras e não canceladas de um telefone. */
export function upcomingFor(
  agendamentos: Appointment[],
  telefone: string,
  agora: Date,
): Appointment[] {
  const now = toStamp(agora)
  return agendamentos
    .filter((a) => a.telefone === telefone && a.status !== 'cancelado' && a.inicio > now)
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
}

export function describeAppointment(base: Base, a: Appointment): string {
  const service = base.servicos.find((s) => s.id === a.servicoId)?.nome ?? a.servicoId
  const pro = base.profissionais.find((p) => p.id === a.profissionalId)?.nome ?? ''
  const pet = a.pet ? ` de ${a.pet}` : ''
  return `${service}${pet} em ${formatStamp(a.inicio)}${pro ? ` com ${pro}` : ''}`
}

/** Explica ao cliente por que um dia de feriado não tem horário. */
function holidayNotice(dayKey: string): string | undefined {
  const name = holidayName(dayKey)
  return name && `Não atendemos em ${formatDay(dayKey)}: é feriado (${name}).`
}

function joinList(items: string[]): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ou ${items.at(-1)}`
}

/** Um turno de conversa: acumula respostas e ferramentas sobre uma cópia do estado. */
class Turn {
  readonly respostas: Message[] = []
  readonly ferramentas: ToolCall[] = []
  conversa: Conversation
  agendamentos: Appointment[]
  private readonly agora: Date

  constructor(
    estado: EngineState,
    private readonly mensagem: IncomingMessage,
    private readonly deps: EngineDeps,
  ) {
    this.conversa = { ...estado.conversa, campos: { ...estado.conversa.campos } }
    this.agendamentos = estado.agendamentos.map((a) => ({ ...a }))
    this.agora = deps.relogio()
  }

  private get base(): Base {
    return this.deps.base
  }

  private get campos(): Fields {
    return this.conversa.campos
  }

  private service(id: string | undefined): Service | undefined {
    return this.base.servicos.find((s) => s.id === id)
  }

  private reply(tipo: ReplyKind, texto: string, fontes?: string[]): void {
    const message: Message = {
      id: `${this.mensagem.id}-r${this.respostas.length + 1}`,
      autor: 'atendente',
      texto,
      em: toStamp(this.agora),
      tipo,
    }
    if (fontes?.length) message.fontes = fontes
    this.respostas.push(message)
  }

  private tool(nome: string, entrada: unknown, saida: unknown): void {
    this.ferramentas.push({ nome, entrada, saida })
  }

  private understood(): void {
    this.conversa.falhas = 0
  }

  /** Conta uma falha; na segunda seguida, passa para uma pessoa. */
  private fail(texto: string): void {
    this.conversa.falhas += 1
    this.reply('recusa', texto)
    if (this.conversa.falhas >= MAX_FAILURES) this.handoff('falhas')
  }

  private endFlow(): void {
    // Nada é carregado para o próximo pedido: o pet antigo não pode ser reusado sem perguntar.
    this.conversa.campos = {}
    this.conversa.etapa = 'livre'
  }

  handoff(motivo: HandoffReason): void {
    this.conversa.emAtendimentoHumano = true
    this.conversa.motivoPassagem = motivo
    this.conversa.etapa = 'com_atendente'
    const service = this.service(this.campos.servicoId)
    const resumo = [
      `Cliente: ${this.conversa.cliente}, ${formatPhone(this.conversa.telefone)}`,
      `Motivo: ${HANDOFF_LABEL[motivo]}`,
      this.campos.intencao ? `Pedido em andamento: ${this.campos.intencao}` : '',
      service ? `Serviço: ${service.nome}` : '',
      this.campos.pet ? `Pet: ${this.campos.pet}` : '',
      this.campos.data ? `Data citada: ${formatDay(this.campos.data)}` : '',
      `Última mensagem: "${this.mensagem.texto}"`,
    ]
      .filter(Boolean)
      .join('\n')
    this.tool('passar_para_atendente', { motivo }, { resumo })

    if (motivo === 'urgencia') {
      const address = this.base.conhecimento.find((k) => k.id === 'endereco')
      const weekday = this.agora.getDay()
      const minutes = this.agora.getHours() * 60 + this.agora.getMinutes()
      const open =
        !holidayName(toDayKey(this.agora)) &&
        this.base.negocio.expediente.some(
          (s) => s.dia === weekday && minutes >= toMinutes(s.inicio) && minutes < toMinutes(s.fim),
        )
      const where = open
        ? (address?.resposta ?? '')
        : 'Estamos fora do horário de atendimento: procure agora um hospital veterinário 24 horas.'
      this.reply(
        'passagem',
        `Isso pode ser uma urgência. Não dou orientação médica por mensagem: busque atendimento presencial imediatamente. Já chamei uma pessoa da equipe.${where ? `\n${where}` : ''}`,
        open && address ? [`Perguntas frequentes › ${address.topico}`] : ['Base do negócio › Expediente'],
      )
      return
    }
    this.reply(
      'passagem',
      motivo === 'pedido'
        ? 'Certo. Vou passar sua conversa para uma pessoa da equipe, com um resumo do que você já contou.'
        : 'Não consegui ajudar por aqui. Vou passar sua conversa para uma pessoa da equipe.',
    )
  }

  run(interp: Interpretation): void {
    if (interp.intencao === 'urgencia') return this.handoff('urgencia')
    if (interp.intencao === 'pessoa') return this.handoff('pedido')

    if (this.conversa.etapa === 'confirmando_lembrete' && this.answerReminder(interp)) return
    if (this.conversa.etapa === 'confirmando_cancelamento' && this.answerCancel(interp)) return
    if (this.giveUp(interp)) return

    const intent = interp.intencao
    if (interp.consultaReserva) {
      this.showMine(interp)
      return this.askAgain()
    }
    if (intent && QUESTIONS.includes(intent)) {
      this.noteSubject(interp)
      this.answerQuestion(intent, interp)
      return this.askAgain()
    }
    if (intent === 'fora_de_escopo') {
      this.reply(
        'recusa',
        interp.orientacaoMedica
          ? 'Não posso orientar sobre remédios ou tratamentos. Se quiser, marco uma consulta ou chamo uma pessoa da equipe.'
          : 'Sobre esse assunto eu não sei responder. Posso ajudar com horários, serviços, preços e preparo na clínica.',
      )
      return this.askAgain()
    }
    if (interp.perguntaAberta) {
      this.tool('consultar_base', { assunto: this.mensagem.texto }, { encontrado: false })
      this.fail(UNKNOWN)
      return this.askAgain()
    }
    if (!interp.compreendido && this.conversa.etapa !== 'pedindo_pet') {
      return this.fail(
        this.conversa.etapa === 'oferecendo'
          ? 'Não entendi. Responda com o número do horário, peça outro ou escreva "deixa pra lá".'
          : 'Não entendi. Posso marcar, remarcar, cancelar ou confirmar um horário e responder sobre serviços.',
      )
    }

    this.advance(interp)
  }

  /** Depois de responder outra coisa, lembra a pergunta que ficou em aberto. */
  private askAgain(): void {
    if (this.conversa.emAtendimentoHumano) return
    if (this.conversa.etapa === 'pedindo_pet') {
      const guess = this.campos.petSugerido
      this.reply(
        'pergunta',
        guess
          ? `Para continuar a marcação: o nome do pet é ${guess}? Responda SIM ou escreva o nome.`
          : 'Para continuar a marcação: qual é o nome do pet?',
      )
    }
    if (this.conversa.etapa === 'confirmando_lembrete') {
      this.reply(
        'pergunta',
        'O lembrete continua em aberto: responda SIM para confirmar ou NÃO para liberar o horário.',
      )
    }
    if (this.conversa.etapa === 'confirmando_cancelamento') {
      this.reply(
        'pergunta',
        'O cancelamento ainda não foi feito: responda SIM para cancelar ou NÃO para manter.',
      )
    }
  }

  private giveUp(interp: Interpretation): boolean {
    if (!interp.desistencia && !this.abandons(interp)) return false
    const flow = this.campos.intencao
    this.understood()
    this.endFlow()
    this.reply(
      'resposta',
      flow === 'remarcar'
        ? 'Tudo bem, mantive o horário como estava.'
        : flow === 'cancelar'
          ? 'Tudo bem, não cancelei nada.'
          : flow === 'agendar' || interp.desistencia
            ? 'Tudo bem, não marquei nada. Quando quiser, é só escrever.'
            : 'Tudo bem. Quando quiser, é só escrever.',
    )
    return true
  }

  /** A resposta larga o pedido que estava no meio. */
  private abandons(interp: Interpretation): boolean {
    const { etapa } = this.conversa
    if (!ABANDONABLE.includes(etapa) || interp.outraOpcao) return false
    const { texto } = this.mensagem
    // "Não" a uma data proposta quer dizer "outro dia", não "desisto"; a um nome sugerido, "errou".
    if (isPlainNo(texto)) return etapa !== 'confirmando_data' && !this.campos.petSugerido
    return givesUp(texto) || (this.campos.intencao === 'agendar' && dropsDraft(texto))
  }

  private advance(interp: Interpretation): void {
    let flow = this.campos.intencao
    // "Tem horário mais tarde?" durante uma oferta não troca o pedido em andamento.
    const browsing = interp.outraOpcao !== undefined && this.conversa.etapa === 'oferecendo'
    let asked =
      !browsing && interp.intencao && FLOWS.includes(interp.intencao)
        ? (interp.intencao as FlowIntent)
        : undefined
    // "Pode marcar sexta às 10h" no meio de uma remarcação move a reserva; não cria outra.
    if (asked === 'agendar' && this.continuesCurrent(interp)) asked = undefined

    if (asked && asked !== flow) {
      if (flow) {
        const { pet, servicoId, opcoesServico, profissionalId } = this.campos
        this.conversa.campos = {
          ...(pet ? { pet } : {}),
          ...(servicoId ? { servicoId } : {}),
          ...(opcoesServico ? { opcoesServico } : {}),
          ...(profissionalId ? { profissionalId } : {}),
        }
        this.conversa.etapa = 'livre'
      } else if (asked === 'agendar') {
        // Pet e reserva do lembrete não valem para um pedido novo.
        delete this.campos.pet
        delete this.campos.agendamentoId
        this.conversa.etapa = 'livre'
      }
      flow = asked
      this.campos.intencao = flow
    }
    this.mergeFields(interp)
    // A ressalva acompanha o dia e a hora até o cliente dizer sim a um horário.
    if (interp.campos.data || interp.campos.hora) this.trackDoubt(interp)
    // "Sim" (ou um dia) depois de "você quer marcar um horário?" começa a marcação.
    const accepted = interp.afirmacao || interp.campos.data || interp.campos.hora
    if (!flow && accepted && this.conversa.etapa === 'coletando') {
      flow = this.campos.intencao = 'agendar'
    }
    // No pedido do nome, uma resposta que não traz nome não conta como entendida.
    if (this.conversa.etapa !== 'pedindo_pet') this.understood()

    switch (flow) {
      case 'agendar':
        return this.book(interp)
      case 'remarcar':
        return this.reschedule(interp)
      case 'cancelar':
        return this.cancel(interp)
      case 'confirmar':
        return this.confirm(interp)
      default:
        return this.smallTalk(interp)
    }
  }

  /** Uma pergunta nunca muda o horário, o pet nem o serviço de um pedido em andamento. */
  private noteSubject(interp: Interpretation): void {
    if (!IDLE.includes(this.conversa.etapa)) return
    const { servicoId, opcoesServico } = interp.campos
    this.mergeFields({ ...interp, campos: { ...(servicoId ? { servicoId } : {}), ...(opcoesServico ? { opcoesServico } : {}) } })
  }

  /** O pet citado é reconhecido como tal: já atendido, apresentado, destino do pedido ou já sugerido. */
  private petWord(pet: string | undefined): string[] {
    if (!pet) return []
    const name = normalize(pet)
    const target = new RegExp(
      `\\b(?:para(?: o| a)?(?: meu| minha)?|do|da|${INTRODUCES_PET}|cachorr[oa]|gat[oa]|cadela|filhote) ${name}\\b`,
    )
    const offered = pet === this.campos.petSugerido
    return offered || this.isKnownPet(pet) || target.test(normalize(this.mensagem.texto)) ? [name] : []
  }

  private isKnownPet(pet: string): boolean {
    return this.agendamentos.some(
      (a) => a.telefone === this.conversa.telefone && normalize(a.pet) === normalize(pet),
    )
  }

  /** A mensagem pede ou escolhe sem ressalva (ver `isClearRequest`). */
  private isClear(interp: Interpretation): boolean {
    const vocabulary = [
      ...this.base.servicos.flatMap((s) => [s.nome, ...s.termos]),
      ...this.base.profissionais.map((p) => p.nome),
      ...this.petWord(interp.campos.pet),
    ]
    return isClearRequest(this.mensagem.texto, vocabulary)
  }

  /**
   * Última barreira antes de gravar na agenda. Se o pedido veio com ressalva, mostra o
   * horário e espera um sim; se veio com um "não", pergunta qual horário serve.
   */
  private needsYes(interp: Interpretation, slot: Slot, action: 'marcar' | 'remarcar'): boolean {
    const clear = this.isClear(interp) || confirmsBooking(this.mensagem.texto)
    if (clear && !this.campos.conferir) return false
    delete this.campos.conferir
    delete this.campos.hora
    if (!clear && refusesSomething(this.mensagem.texto)) {
      this.conversa.etapa = this.campos.ofertas?.length ? 'oferecendo' : 'coletando'
      this.reply(
        'pergunta',
        'Não mudei nada na agenda. Qual dia e horário ficam bons? Para desistir, escreva "deixa pra lá".',
      )
      return true
    }
    delete this.campos.vistos
    this.present(
      [slot],
      `Antes de ${action}, preciso de um sim. Esse horário está livre:`,
      `Posso ${action}? Responda SIM ou NÃO.`,
    )
    return true
  }

  /** Escolha na lista com ressalva ("a primeira, será?"): pergunta de novo. */
  private unclearChoice(interp: Interpretation, chosen: Slot | undefined): boolean {
    if (!chosen) return false
    if (this.isClear(interp) || this.answersSingleOffer()) {
      delete this.campos.conferir
      return false
    }
    delete this.campos.hora
    this.reply(
      'pergunta',
      'Não mudei nada na agenda. Para escolher, responda só com o número do horário; para desistir, "deixa pra lá".',
    )
    return true
  }

  private trackDoubt(interp: Interpretation): void {
    const f = this.campos
    if (this.isClear(interp)) {
      // Um dia dito depois não apaga a dúvida sobre a hora que ficou guardada.
      if (interp.campos.hora || !f.hora) delete f.conferir
      return
    }
    f.conferir = true
    // Hora recusada antes de haver um dia não fica guardada.
    if (!f.data && refusesSomething(this.mensagem.texto)) delete f.hora
  }

  /** O "marcar" responde ao que está em andamento, sem pedir um atendimento novo. */
  private continuesCurrent(interp: Interpretation): boolean {
    if (this.answersSingleOffer()) return true
    if (this.campos.intencao !== 'remarcar') return false
    const { servicoId, pet } = interp.campos
    return (
      (!servicoId || servicoId === this.campos.servicoId) &&
      (!pet || !this.campos.pet || normalize(pet) === normalize(this.campos.pet)) &&
      !/\b(outr[oa]|nov[oa]|mais um|mais uma|tambem)\b/.test(normalize(this.mensagem.texto))
    )
  }

  private answersSingleOffer(): boolean {
    return (
      this.conversa.etapa === 'oferecendo' &&
      this.campos.ofertas?.length === 1 &&
      confirmsBooking(this.mensagem.texto)
    )
  }

  private mergeFields(interp: Interpretation): void {
    const { servicoId, opcoesServico, data, hora, periodo, pet, profissionalId } = interp.campos
    const f = this.campos
    if (profissionalId) {
      if (f.profissionalId !== profissionalId) delete f.ofertas
      f.profissionalId = profissionalId
    }
    if (servicoId) {
      if (f.servicoId && f.servicoId !== servicoId) delete f.ofertas
      f.servicoId = servicoId
      delete f.opcoesServico
    } else if (opcoesServico && !opcoesServico.includes(f.servicoId ?? '')) {
      f.opcoesServico = opcoesServico
      delete f.servicoId
    }
    if (data) f.data = data
    if (hora) f.hora = hora
    if (periodo) f.periodo = periodo
    if (pet && this.conversa.etapa !== 'pedindo_pet') f.pet = pet
    else if (pet) this.takeName(interp, pet)
  }

  /**
   * Resposta a "qual é o nome do pet?": vale direto um pet já atendido ou "o nome é X".
   * Uma palavra solta ("cadê", "vixi") vira pergunta, não reserva.
   */
  private takeName(interp: Interpretation, pet: string): void {
    const text = normalize(this.mensagem.texto)
    const introduced = new RegExp(`\\b${INTRODUCES_PET}\\b`).test(text)
    // "Sim, é o Faro" depois de "o nome do pet é Faro?" confirma o nome.
    const repeated = pet === this.campos.petSugerido && /\b(sim|isso|e)\b/.test(text)
    if (this.isClear(interp) && (this.isKnownPet(pet) || introduced || repeated)) {
      this.campos.pet = pet
    } else if (!refusesSomething(this.mensagem.texto)) {
      this.campos.petSugerido = pet
    }
  }

  /** Avisa e esquece um dia de feriado citado antes de haver serviço para procurar horário. */
  private dropHoliday(): string {
    const notice = this.campos.data ? holidayNotice(this.campos.data) : undefined
    if (!notice) return ''
    delete this.campos.data
    return `${notice} `
  }

  private smallTalk(interp: Interpretation): void {
    const service = this.service(this.campos.servicoId)
    if (service) {
      this.conversa.etapa = 'coletando'
      this.reply(
        'pergunta',
        `Sobre ${service.nome}: você quer marcar um horário, saber o preço ou o preparo?`,
      )
      return
    }
    const options = this.base.servicos.filter((s) => this.campos.opcoesServico?.includes(s.id))
    if (options.length) {
      this.conversa.etapa = 'coletando'
      this.reply(
        'pergunta',
        `Você quer marcar um horário? Temos: ${joinList(options.map((s) => s.nome))}.`,
      )
      return
    }
    if (this.campos.data || this.campos.hora) {
      this.conversa.etapa = 'coletando'
      const holiday = this.dropHoliday()
      this.reply(
        'pergunta',
        `${holiday}Você quer marcar um horário? Diga o serviço: ${joinList(this.base.servicos.map((s) => s.nome))}.`,
      )
      return
    }
    this.reply(
      'saudacao',
      interp.saudacao
        ? `Olá! Sou o atendente automático da ${this.base.negocio.nome}. Posso marcar, remarcar ou cancelar um horário e responder sobre serviços. Como posso ajudar?`
        : 'Certo! Se precisar marcar um horário ou tirar uma dúvida, é só escrever.',
    )
  }

  private answerQuestion(intent: string, interp: Interpretation): void {
    const fact = this.lookUp(intent, interp)
    if (fact === 'servico') {
      this.understood()
      this.reply(
        'pergunta',
        `De qual serviço? Temos: ${joinList(this.base.servicos.map((s) => s.nome))}.`,
      )
      return
    }
    if (!fact) {
      this.tool('consultar_base', { assunto: intent }, { encontrado: false })
      return this.fail(UNKNOWN)
    }
    this.understood()
    this.tool('consultar_base', { assunto: intent }, { encontrado: true, fontes: fact.fontes })
    this.reply('resposta', fact.texto, fact.fontes)
  }

  /** Devolve o fato, 'servico' se falta saber qual serviço, ou null se a base não cobre. */
  private lookUp(intent: string, interp: Interpretation): Fact | 'servico' | null {
    const current = this.service(interp.campos.servicoId ?? this.campos.servicoId)
    const options = this.base.servicos.filter((s) => interp.campos.opcoesServico?.includes(s.id))

    if (intent === 'preco') {
      if (/\bservicos\b/.test(normalize(this.mensagem.texto))) return priceFact(this.base.servicos)
      if (interp.campos.servicoId) return priceFact([this.service(interp.campos.servicoId)!])
      if (options.length) return priceFact(options)
      if (interp.assunto.length > 0) return null
      return current ? priceFact([current]) : 'servico'
    }
    if (intent === 'preparo') {
      if (!current) return 'servico'
      return preparoFact(current)
    }
    if (intent === 'horario') {
      return this.base.negocio.expediente.length ? this.hours(interp) : null
    }
    const text = normalize(this.mensagem.texto)
    const item =
      intent === 'endereco'
        ? this.base.conhecimento.find((k) => k.id === 'endereco')
        : findKnowledge(this.base, text)
    return item ? knowledgeFact(item) : null
  }

  /** O expediente, com o aviso de feriado que vale para a pergunta. */
  private hours(interp: Interpretation): Fact {
    const fact = hoursFact(this.base, interp.diasCitados)
    const text = normalize(this.mensagem.texto)
    // O dia perguntado (ou hoje, em "estão abertos agora?") pode ser feriado.
    const day = interp.campos.data ?? (/\bagora\b/.test(text) ? toDayKey(this.agora) : undefined)
    const notes: string[] = []
    const notice = day && holidayNotice(day)
    if (notice) notes.push(notice)
    if (/\b(feriados?|natal|ano novo)\b/.test(text)) {
      notes.push(
        `Não atendemos nos feriados nacionais de data fixa: ${HOLIDAY_DATES.join(', ')}. ` +
          'Os feriados móveis, como o Carnaval, não entram nessa lista.',
      )
    } else if (!notice && (!day || interp.diasCitados.length === 0)) {
      notes.push('Feriados nacionais de data fixa: fechado.')
    }
    return { ...fact, texto: [fact.texto, ...notes].join('\n') }
  }

  /** Informa as reservas do telefone sem mudar nada nelas. */
  private showMine(interp: Interpretation): void {
    this.understood()
    const mine = upcomingFor(this.agendamentos, this.conversa.telefone, this.agora)
    this.tool('buscar_reserva', { telefone: this.conversa.telefone }, mine)
    const { pet, servicoId, opcoesServico } = interp.campos
    const services = servicoId ? [servicoId] : (opcoesServico ?? [])
    const matching = mine.filter(
      (a) =>
        (!pet || normalize(a.pet) === normalize(pet)) &&
        (!services.length || services.includes(a.servicoId)),
    )
    const list = (matching.length ? matching : mine)
      .map((a) => `- ${describeAppointment(this.base, a)}`)
      .join('\n')
    if (!list) {
      this.reply('resposta', 'Não encontrei reserva futura neste número.', [
        'Agenda › reservas deste telefone',
      ])
      return
    }
    const lead =
      matching.length || (!pet && !services.length)
        ? 'Neste número há:'
        : 'Não encontrei reserva com esses dados. Neste número há:'
    this.reply('resposta', `${lead}\n${list}`, ['Agenda › reservas deste telefone'])
  }

  private professionalName(id: string | undefined): string {
    return this.base.profissionais.find((p) => p.id === id)?.nome ?? ''
  }

  /** Avisa quando o profissional pedido não faz o serviço e segue sem a preferência. */
  private checkProfessional(service: Service): void {
    const id = this.campos.profissionalId
    const pro = this.base.profissionais.find((p) => p.id === id)
    if (!id || pro?.servicoIds.includes(service.id)) return
    delete this.campos.profissionalId
    if (pro) {
      this.reply(
        'pergunta',
        `${pro.nome} não faz ${service.nome}. Vou procurar com quem faz esse serviço.`,
      )
    }
  }

  /**
   * Atendimentos do pet que ainda não terminaram. Diferente de `upcomingFor`, conta o que
   * já começou: o pet continua ocupado até o fim dele.
   */
  private petAppointments(pet: string | undefined, ignorarId?: string): Appointment[] {
    if (!pet) return []
    const now = toStamp(this.agora)
    return this.agendamentos
      .filter(
        (a) =>
          a.telefone === this.conversa.telefone &&
          a.status !== 'cancelado' &&
          a.fim > now &&
          a.id !== ignorarId &&
          normalize(a.pet) === normalize(pet),
      )
      .sort((a, b) => a.inicio.localeCompare(b.inicio))
  }

  private petClash(
    pet: string | undefined,
    inicio: string,
    duracaoMin: number,
    ignorarId?: string,
  ): Appointment | undefined {
    const fim = addMinutes(inicio, duracaoMin)
    return this.petAppointments(pet, ignorarId).find((a) => a.inicio < fim && inicio < a.fim)
  }

  private search(query: {
    data?: string
    hora?: string
    periodo?: Fields['periodo']
    ignorarId?: string
    depoisDe?: string
    antesDe?: string
    excluir?: string[]
  }): Slot[] {
    const servicoId = this.campos.servicoId!
    const profissionalId = this.campos.profissionalId
    const full = { servicoId, ...query, ...(profissionalId ? { profissionalId } : {}) }
    const slots = this.deps.agenda.buscarHorarios({
      ...full,
      agora: this.agora,
      agendamentos: this.agendamentos,
      bloqueios: this.petAppointments(this.campos.pet, query.ignorarId),
    })
    this.tool('buscar_horarios', full, slots)
    return slots
  }

  private present(slots: Slot[], lead: string, ask = 'Qual você prefere?'): void {
    this.campos.ofertas = slots
    this.campos.vistos = [...(this.campos.vistos ?? []), ...slots.map((s) => s.inicio)]
    this.campos.data = slots[0]!.inicio.slice(0, 10)
    this.conversa.etapa = 'oferecendo'
    const list = slots
      .map((s, i) => `${i + 1}) ${formatStamp(s.inicio)} (${this.professionalName(s.profissionalId)})`)
      .join('\n')
    this.reply('oferta', `${lead}\n${list}\n${ask}`)
  }

  private offer(
    query: { data?: string; hora?: string; periodo?: Fields['periodo']; ignorarId?: string },
    lead: string,
  ): void {
    delete this.campos.hora
    delete this.campos.vistos
    const holiday = query.data ? holidayNotice(query.data) : undefined
    const slots = this.search(query)
    if (slots.length === 0) {
      this.conversa.etapa = 'coletando'
      this.reply(
        'pergunta',
        `${holiday ? `${holiday} ` : ''}Não encontrei vaga nas próximas semanas. Quer tentar outra data?`,
      )
      return
    }
    // O feriado já explica por que as opções são de outro dia.
    if (holiday) return this.present(slots, `${holiday} ${lead}`)
    const otherDay = query.data && slots[0]!.inicio.slice(0, 10) !== query.data
    this.present(slots, `${lead}${otherDay ? ` Não há vaga em ${formatDay(query.data!)}.` : ''}`)
  }

  /** "Tem outro?", "mais tarde", "mais cedo", "outro dia". */
  private offerMore(kind: NonNullable<Interpretation['outraOpcao']>, ignorarId?: string): void {
    const starts = this.campos.ofertas!.map((s) => s.inicio).sort()
    const first = starts[0]!
    const last = starts.at(-1)!
    delete this.campos.hora
    const query =
      kind === 'tarde'
        ? { data: last.slice(0, 10), depoisDe: last }
        : kind === 'cedo'
          ? { data: first.slice(0, 10), antesDe: first }
          : kind === 'dia'
            ? { data: toDayKey(parseStamp(addMinutes(last, 24 * 60))) }
            : { data: first.slice(0, 10), excluir: this.campos.vistos ?? starts }
    const slots = this.search({ ...query, ...(ignorarId ? { ignorarId } : {}) })
    if (slots.length === 0) {
      this.reply(
        'pergunta',
        'Não encontrei outro horário assim. Escolha um dos que listei, diga outro dia ou escreva "deixa pra lá".',
      )
      return
    }
    this.present(slots, 'Tenho também:')
  }

  /** O cliente apontou uma das opções oferecidas (número, horário ou "pode ser"). */
  private chosenOffer(interp: Interpretation): Slot | undefined {
    const offers = this.campos.ofertas
    if (!offers?.length || this.conversa.etapa !== 'oferecendo') return undefined
    if (interp.escolha) return offers[interp.escolha - 1]
    const { hora, data } = interp.campos
    if (hora) {
      return offers.find((s) => s.inicio.slice(11) === hora && (!data || s.inicio.startsWith(data)))
    }
    const accepted = interp.afirmacao || this.answersSingleOffer()
    if (accepted && !data && !interp.campos.periodo && offers.length === 1) return offers[0]
    return undefined
  }

  /** Trata data ambígua ou inexistente antes de usar qualquer data. */
  private dateProblem(interp: Interpretation): boolean {
    if (interp.dataInvalida) {
      this.reply('pergunta', `Não encontrei a data ou o horário "${interp.dataInvalida}". Pode conferir?`)
      return true
    }
    if (interp.dataAmbigua) {
      const { candidatos, escolher, motivo } = interp.dataAmbigua
      const [first] = candidatos
      delete this.campos.data
      delete this.campos.ofertas
      if (escolher) {
        this.conversa.etapa = 'coletando'
        this.reply(
          'pergunta',
          `Só para não errar a data (${motivo}): qual dia você quer, ${joinList(candidatos.map(formatDay))}?`,
        )
      } else if (first) {
        this.campos.dataSugerida = first
        this.conversa.etapa = 'confirmando_data'
        this.reply(
          'pergunta',
          `Só para não errar a data (${motivo}): é ${formatDay(first)}? Se for outro dia, me diga a data.`,
        )
      } else {
        this.conversa.etapa = 'coletando'
        this.reply('pergunta', 'Qual dia da semana que vem fica melhor para você?')
      }
      return true
    }
    if (this.conversa.etapa === 'confirmando_data') {
      if (interp.afirmacao && !interp.campos.data) this.campos.data = this.campos.dataSugerida
      delete this.campos.dataSugerida
      this.conversa.etapa = 'coletando'
    }
    return false
  }

  private book(interp: Interpretation): void {
    const f = this.campos
    const namingPet = this.conversa.etapa === 'pedindo_pet'
    if (namingPet && !f.pet && f.petSugerido) {
      if (confirmsBooking(this.mensagem.texto)) {
        f.pet = f.petSugerido
        delete f.petSugerido
      } else if (isPlainNo(this.mensagem.texto)) {
        delete f.petSugerido
        this.understood()
        this.reply('pergunta', 'Certo. Qual é o nome do pet?')
        return
      } else if (interp.campos.pet) {
        this.understood()
        this.reply(
          'pergunta',
          `O nome do pet é ${f.petSugerido}? Responda SIM para marcar, ou escreva "o nome é ..." com o nome certo.`,
        )
        return
      }
    }
    // Outra resposta: o nome sugerido não fica esperando um "sim" solto mais tarde.
    if (namingPet && !f.pet) delete f.petSugerido
    if (namingPet && !f.pet && !interp.campos.data && !interp.campos.hora && !interp.campos.servicoId) {
      this.fail('Não peguei o nome. Qual é o nome do pet? Para desistir, escreva "deixa pra lá".')
      return
    }
    this.understood()
    if (this.dateProblem(interp)) return
    if (!f.servicoId) {
      this.conversa.etapa = 'coletando'
      const holiday = this.dropHoliday()
      const options = this.base.servicos.filter((s) => f.opcoesServico?.includes(s.id))
      this.reply(
        'pergunta',
        holiday +
          (options.length
            ? `Qual deles você precisa: ${joinList(options.map((s) => s.nome))}?`
            : `Qual serviço você quer marcar? Temos: ${joinList(this.base.servicos.map((s) => s.nome))}.`),
      )
      return
    }
    const service = this.service(f.servicoId)!
    this.checkProfessional(service)
    const browsing = interp.outraOpcao && this.conversa.etapa === 'oferecendo' && f.ofertas?.length
    if (browsing && !interp.campos.data && !interp.campos.hora) {
      return this.offerMore(interp.outraOpcao!)
    }
    const chosen = this.chosenOffer(interp)
    if (this.unclearChoice(interp, chosen)) return
    if (chosen) {
      f.data = chosen.inicio.slice(0, 10)
      f.hora = chosen.inicio.slice(11)
    }
    if (!f.data) {
      this.conversa.etapa = 'coletando'
      this.reply(
        'pergunta',
        `Certo, ${service.nome}. Para qual dia${f.hora ? ` às ${f.hora}` : ' e período'}?`,
      )
      return
    }
    if (!f.hora) {
      // Mensagem que só acrescenta um dado (ex.: o nome do pet) não repete a lista.
      const nothingNew = !interp.campos.data && !interp.campos.periodo && !interp.intencao
      if (this.conversa.etapa === 'oferecendo' && nothingNew && !interp.campos.servicoId) {
        this.reply('pergunta', `${f.pet ? `Anotado, ${f.pet}. ` : ''}Qual dos horários você prefere?`)
        return
      }
      return this.offer(
        { data: f.data, ...(f.periodo ? { periodo: f.periodo } : {}) },
        `Para ${service.nome}, tenho:`,
      )
    }
    const inicio = `${f.data}T${f.hora}`
    const clash = this.petClash(f.pet, inicio, service.duracaoMin)
    if (clash) return this.refuseClash(clash, service, inicio)

    const profissionalId = f.profissionalId ?? chosen?.profissionalId
    const check = this.deps.agenda.verificar({
      servicoId: service.id,
      inicio,
      agora: this.agora,
      agendamentos: this.agendamentos,
      ...(profissionalId ? { profissionalId } : {}),
    })
    this.tool('verificar_horario', { servicoId: service.id, inicio }, check)
    if (!check.livre) return this.offerInstead(check.motivo, inicio)
    // "Quinta às 10h não": nem pergunta o nome do pet para um horário recusado.
    const refused = !this.isClear(interp) && refusesSomething(this.mensagem.texto)
    if ((f.pet || refused) && this.needsYes(interp, check.slot, 'marcar')) return
    if (!f.pet) {
      this.conversa.etapa = 'pedindo_pet'
      this.reply('pergunta', `${formatStamp(inicio)} está livre. Qual é o nome do pet?`)
      return
    }
    const appointment: Appointment = {
      id: `ag-${this.mensagem.id}`,
      ...check.slot,
      status: 'pendente',
      cliente: this.conversa.cliente,
      pet: f.pet,
      telefone: this.conversa.telefone,
      mensagemOrigemId: this.mensagem.id,
    }
    this.agendamentos.push(appointment)
    this.tool('criar_agendamento', { ...check.slot, pet: f.pet }, appointment)
    this.reply(
      'acao',
      `Marcado: ${describeAppointment(this.base, appointment)}. Na véspera eu envio um lembrete para você confirmar.`,
    )
    this.endFlow()
  }

  /** O mesmo pet não pode estar em dois atendimentos ao mesmo tempo. */
  private refuseClash(clash: Appointment, service: Service, inicio: string): void {
    this.tool('verificar_pet', { pet: clash.pet, inicio }, { ocupado: true, reserva: clash.id })
    if (clash.servicoId === service.id && clash.inicio === inicio) {
      this.reply('resposta', `Já está marcado: ${describeAppointment(this.base, clash)}. Não criei outra reserva.`, [
        'Agenda › reservas deste telefone',
      ])
      this.endFlow()
      return
    }
    this.offer(
      { data: inicio.slice(0, 10), hora: inicio.slice(11) },
      `${clash.pet} já tem ${describeAppointment(this.base, clash)}. Posso oferecer:`,
    )
  }

  private offerInstead(motivo: SlotProblem, inicio: string, ignorarId?: string): void {
    const pro = this.professionalName(this.campos.profissionalId)
    const reasons: Record<SlotProblem, string> = {
      passado: 'Esse horário já passou.',
      // `offer` explica o feriado, que vale para o dia inteiro.
      feriado: '',
      fechado: 'Não atendemos nesse dia.',
      fora_do_expediente: pro
        ? `${pro} não atende nesse horário.`
        : 'Esse horário fica fora do expediente.',
      ocupado: pro ? `${pro} já está ocupado nesse horário.` : 'Esse horário já está ocupado.',
    }
    this.offer(
      { data: inicio.slice(0, 10), hora: inicio.slice(11), ...(ignorarId ? { ignorarId } : {}) },
      `${reasons[motivo]} Posso oferecer:`.trimStart(),
    )
  }

  /** Descobre de qual reserva o cliente fala. Devolve undefined se precisou perguntar. */
  private whichAppointment(interp: Interpretation): Appointment | undefined {
    const mine = upcomingFor(this.agendamentos, this.conversa.telefone, this.agora)
    const chosen = mine.find((a) => a.id === this.campos.agendamentoId)
    if (chosen) return chosen

    this.tool('buscar_reserva', { telefone: this.conversa.telefone }, mine)
    if (mine.length === 0) {
      this.endFlow()
      this.reply('resposta', 'Não encontrei reserva futura neste número. Quer marcar um horário?', [
        'Agenda › reservas deste telefone',
      ])
      return undefined
    }

    let candidates = mine
    const options = this.campos.opcoesReserva
    if (this.conversa.etapa === 'escolhendo_reserva' && options && interp.escolha) {
      candidates = mine.filter((a) => a.id === options[interp.escolha! - 1])
    }
    const { pet, servicoId, opcoesServico } = this.campos
    const services = servicoId ? [servicoId] : (opcoesServico ?? [])
    const { hora } = interp.campos
    // Ao remarcar "de terça para sexta", o dia descartado é o da reserva atual.
    const data =
      this.campos.intencao === 'remarcar'
        ? (interp.dataExcluida ?? interp.campos.data)
        : (interp.campos.data ?? interp.dataExcluida)
    const filters: ((a: Appointment) => boolean)[] = []
    if (services.length) filters.push((a) => services.includes(a.servicoId))
    if (pet) filters.push((a) => normalize(a.pet) === normalize(pet))
    if (data) filters.push((a) => a.inicio.startsWith(data))
    if (hora) filters.push((a) => a.inicio.slice(11) === hora)
    let mismatch = false
    // Em remarcação, "não posso sexta" pode ser só uma restrição: não acusa divergência.
    for (const filter of filters) {
      const narrowed = candidates.filter(filter)
      if (narrowed.length > 0) candidates = narrowed
      // Em remarcação, data e hora que não batem são o novo horário desejado.
      else if (this.campos.intencao !== 'remarcar' && (interp.campos.data || hora || pet)) {
        mismatch = true
      }
    }

    if (candidates.length === 1 && !mismatch) {
      const found = candidates[0]!
      this.campos.agendamentoId = found.id
      this.campos.servicoId = found.servicoId
      this.campos.pet = found.pet
      // O que coincide com a reserva atual identifica; não é o novo horário.
      if (this.campos.data && found.inicio.startsWith(this.campos.data)) delete this.campos.data
      if (this.campos.hora === found.inicio.slice(11)) delete this.campos.hora
      delete this.campos.opcoesReserva
      return found
    }

    this.campos.opcoesReserva = candidates.map((a) => a.id)
    this.conversa.etapa = 'escolhendo_reserva'
    delete this.campos.servicoId
    delete this.campos.opcoesServico
    const list = candidates.map((a, i) => `${i + 1}) ${describeAppointment(this.base, a)}`).join('\n')
    this.reply(
      'pergunta',
      `${mismatch ? 'Não encontrei reserva com esses dados. ' : ''}Neste número há:\n${list}\nQual delas? Responda com o número.`,
    )
    return undefined
  }

  private reschedule(interp: Interpretation): void {
    const identifying = !this.campos.agendamentoId
    const appointment = this.whichAppointment(interp)
    if (!appointment) return
    const f = this.campos
    if (this.dateProblem(interp)) return

    this.checkProfessional(this.service(appointment.servicoId)!)
    const browsing = interp.outraOpcao && this.conversa.etapa === 'oferecendo' && f.ofertas?.length
    if (!identifying && browsing && !interp.campos.data && !interp.campos.hora) {
      return this.offerMore(interp.outraOpcao!, appointment.id)
    }
    const chosen = identifying ? undefined : this.chosenOffer(interp)
    if (this.unclearChoice(interp, chosen)) return
    if (chosen) {
      f.data = chosen.inicio.slice(0, 10)
      f.hora = chosen.inicio.slice(11)
    }
    if (!f.data && !f.hora) {
      this.conversa.etapa = 'coletando'
      this.reply(
        'pergunta',
        `Encontrei ${describeAppointment(this.base, appointment)}. Para qual dia e horário você quer passar? Se preferir cancelar, é só avisar.`,
      )
      return
    }
    f.data ??= appointment.inicio.slice(0, 10)
    if (!f.hora) {
      // Só a data: primeiro o mesmo horário de antes, depois os mais próximos.
      return this.offer(
        {
          data: f.data,
          hora: appointment.inicio.slice(11),
          ignorarId: appointment.id,
          ...(f.periodo ? { periodo: f.periodo } : {}),
        },
        'Dá para remarcar. Tenho:',
      )
    }
    const inicio = `${f.data}T${f.hora}`
    const duration = this.service(appointment.servicoId)!.duracaoMin
    const clash = this.petClash(appointment.pet, inicio, duration, appointment.id)
    if (clash) {
      return this.offer(
        { data: f.data, hora: f.hora, ignorarId: appointment.id },
        `${clash.pet} já tem ${describeAppointment(this.base, clash)}. Posso oferecer:`,
      )
    }
    const profissionalId = f.profissionalId ?? chosen?.profissionalId
    const check = this.deps.agenda.verificar({
      servicoId: appointment.servicoId,
      inicio,
      agora: this.agora,
      agendamentos: this.agendamentos,
      ignorarId: appointment.id,
      ...(profissionalId ? { profissionalId } : {}),
    })
    this.tool('verificar_horario', { servicoId: appointment.servicoId, inicio }, check)
    if (!check.livre) return this.offerInstead(check.motivo, inicio, appointment.id)
    if (this.needsYes(interp, check.slot, 'remarcar')) return

    const before = appointment.inicio
    const target = this.agendamentos.find((a) => a.id === appointment.id)!
    Object.assign(target, check.slot, { status: 'pendente' })
    this.tool('remarcar_agendamento', { id: target.id, de: before, para: inicio }, target)
    this.reply('acao', `Remarcado: ${describeAppointment(this.base, target)}.`)
    this.endFlow()
  }

  /** Nunca cancela direto: mostra a reserva e pede a confirmação. */
  private cancel(interp: Interpretation): void {
    const appointment = this.whichAppointment(interp)
    if (!appointment) return
    this.conversa.etapa = 'confirmando_cancelamento'
    this.reply(
      'pergunta',
      `Encontrei ${describeAppointment(this.base, appointment)}. Confirma o cancelamento? (sim ou não)`,
    )
  }

  /**
   * Resposta a "Confirma o cancelamento?". Só um sim sem dúvida cancela; devolve
   * false quando a mensagem é outro assunto e deve seguir o caminho normal.
   */
  private answerCancel(interp: Interpretation): boolean {
    const target = this.agendamentos.find(
      (a) => a.id === this.campos.agendamentoId && a.status !== 'cancelado',
    )
    if (!target) return false
    const { texto } = this.mensagem
    if (confirmsCancel(texto)) {
      this.understood()
      target.status = 'cancelado'
      this.tool('cancelar_agendamento', { id: target.id }, target)
      this.reply('acao', `Cancelado: ${describeAppointment(this.base, target)}. O horário foi liberado.`)
      this.endFlow()
      return true
    }
    if (keepsAppointment(texto)) {
      this.understood()
      this.endFlow()
      this.reply('resposta', 'Tudo bem, mantive o horário como estava.', ['Agenda'])
      return true
    }
    const { intencao } = interp
    if (intencao === 'cancelar') {
      // "Cancela o banho" enquanto se perguntava sobre a consulta: é outra reserva.
      const { servicoId, pet } = interp.campos
      const another =
        (servicoId && servicoId !== target.servicoId) ||
        (pet && normalize(pet) !== normalize(target.pet))
      if (another) {
        this.conversa.campos = { intencao: 'cancelar' }
        this.conversa.etapa = 'livre'
        return false
      }
    }
    if (interp.consultaReserva) return false
    if (intencao && intencao !== 'cancelar' && intencao !== 'confirmar') return false
    this.fail(
      `Não cancelei nada. Para cancelar ${describeAppointment(this.base, target)}, responda SIM. Para manter, responda NÃO. Se quiser mudar o dia, escreva "remarcar".`,
    )
    return true
  }

  private confirm(interp: Interpretation): void {
    // "Vou confirmar depois" fala em confirmar, mas não confirma.
    if (!this.isClear(interp)) {
      this.showMine(interp)
      this.reply('pergunta', 'Ainda não confirmei nada. Quando quiser, escreva "quero confirmar".')
      this.endFlow()
      return
    }
    const appointment = this.whichAppointment(interp)
    if (!appointment) return
    this.markConfirmed(appointment.id)
  }

  private markConfirmed(id: string): void {
    const target = this.agendamentos.find((a) => a.id === id)!
    target.status = 'confirmado'
    this.tool('confirmar_agendamento', { id }, target)
    this.reply('resposta', `Sim, está confirmado: ${describeAppointment(this.base, target)}.`, [
      'Agenda › reservas deste telefone',
    ])
    this.endFlow()
  }

  /**
   * Resposta ao lembrete da véspera. Confirma ou libera só com uma resposta sem
   * dúvida; devolve false quando a mensagem é outro pedido.
   */
  private answerReminder(interp: Interpretation): boolean {
    const id = this.campos.agendamentoId
    const target = this.agendamentos.find((a) => a.id === id && a.status !== 'cancelado')
    if (!target) return false
    const { texto } = this.mensagem
    if (releasesAppointment(texto)) {
      target.status = 'cancelado'
      this.understood()
      this.tool('cancelar_agendamento', { id: target.id }, target)
      this.reply('acao', `Tudo bem, liberei o horário: ${describeAppointment(this.base, target)}.`)
      this.endFlow()
      return true
    }
    if (confirmsReminder(texto)) {
      this.understood()
      this.markConfirmed(target.id)
      return true
    }
    if (interp.consultaReserva) return false
    const { intencao } = interp
    if (intencao && (intencao !== 'confirmar' || this.isClear(interp))) return false
    this.fail(
      'Não mudei nada na sua reserva. Responda SIM para confirmar ou NÃO para liberar o horário. Para mudar o dia, escreva "remarcar".',
    )
    return true
  }
}

export async function handleMessage(
  estado: EngineState,
  mensagem: IncomingMessage,
  deps: EngineDeps,
): Promise<EngineResult> {
  // Reentrega do mesmo webhook: não responde nem altera a agenda de novo.
  if (estado.idsProcessados.includes(mensagem.id)) {
    return {
      estado,
      respostas: [],
      chamadasDeFerramenta: [
        { nome: 'ignorar_mensagem_repetida', entrada: { id: mensagem.id }, saida: { repetida: true } },
      ],
      interpretacao: null,
    }
  }
  const idsProcessados = [...estado.idsProcessados, mensagem.id]

  // Com uma pessoa atendendo, o robô não fala por cima.
  if (estado.conversa.emAtendimentoHumano) {
    return {
      estado: { ...estado, idsProcessados },
      respostas: [],
      chamadasDeFerramenta: [],
      interpretacao: null,
    }
  }

  const interpretacao = await deps.interprete.interpretar(mensagem.texto, {
    agora: deps.relogio(),
    base: deps.base,
    conversa: estado.conversa,
    petsConhecidos: [
      ...new Set(
        estado.agendamentos.filter((a) => a.telefone === estado.conversa.telefone).map((a) => a.pet),
      ),
    ],
  })

  const turn = new Turn(estado, mensagem, deps)
  turn.run(interpretacao)

  return {
    estado: { conversa: turn.conversa, agendamentos: turn.agendamentos, idsProcessados },
    respostas: turn.respostas,
    chamadasDeFerramenta: turn.ferramentas,
    interpretacao,
  }
}
