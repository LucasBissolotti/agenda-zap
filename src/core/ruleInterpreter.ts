/** Interpretador padrão: regras e listas de palavras, sem modelo de linguagem. */
import { affirms, keepsAppointment, withoutNegatedCancel } from './answers'
import { parseDateTime } from './dates'
import type { InterpretContext, Interpretation, Interpreter } from './interpreter'
import { findKnowledge } from './knowledge'
import { extractPetName } from './petName'
import { hasPhrase, normalize } from './text'
import type { Base, Intent, Professional } from './types'

/** Coisas que, engolidas por um pet, pedem atendimento. */
const DANGEROUS =
  'chocolate|remedio|comprimido|chumbinho|raticida|agua sanitaria|produto de limpeza|planta|osso|' +
  'anzol|linha|brinquedo|pilha|uva|cebola|veneno'

/** Bichos cuja mordida ou picada não pode esperar. */
const POISONOUS = 'cobra|jararaca|cascavel|escorpiao|aranha|sapo'

/** "Não faz xixi no tapete" é adestramento, não retenção de urina. */
const NOT_A_PLACE =
  '(?! (?:mais )?(?:(?:no|na|nos|nas|pelo|pela) (?:(?:meu|minha) )?' +
  '(?:lugar|local|tapete|jornal|rua|banheiro|sofa|cama|casa|chao|sala|quarto|cozinha|quintal|moveis)|dentro|fora|' +
  // "onde levo?" continua sendo um pedido de socorro; "onde deve" é adestramento
  'onde (?:deve|deveria|e para)|' +
  // "em casa desde ontem" ainda é um relato de retenção
  'em (?:casa|todo|qualquer)(?![a-z0-9 ]* (?:desde|ha|faz)\\b))\\b)'

/**
 * Sinais de urgência por categoria: acidente, sintoma grave e ingestão de algo perigoso.
 * Na dúvida, chamar uma pessoa custa menos que responder errado.
 */
const URGENCY = new RegExp(
  [
    // pedido explícito
    'urgencia|urgente|emergencia|socorro',
    // acidentes e ferimentos
    'atropelad[oa]|atropelou|sangrando|sangramento|fratura|fraturou|quebrou a (pata|perna)',
    'queimadura|se queimou|se cortou|cortou a (pata|lingua|barriga)|corte (fundo|profundo)',
    '(sai|saindo|perdendo|jorrando) (muito )?sangue|muito sangue',
    '(levou|tomou) (um )?choque|se afogou|afogad[oa]|se enforcou|enforcad[oa]|insolacao',
    'foi (mordid[oa]|picad[oa]|atacad[oa])',
    '(levou|tomou|sofreu) (uma |um |umas |uns |varias |varios )?(mordidas?|picadas?|ferroadas?)(?! d[eoa] (pulga|carrapato|mosquito|pernilongo|vacina|injecao|agulha))',
    // "vacina contra picada de cobra" pergunta por um serviço, não relata um caso
    `(?<!\\b(?:contra|para|sobre) (?:a |uma )?)(mordida|picada|ferroada) (de |do |da )?(uma |um )?(${POISONOUS})`,
    `(${POISONOUS}|abelha|marimbondo|vespa|lacraia) (mordeu|picou|ferroou)`,
    `(mordeu|picou|lambeu|abocanhou|engoliu|pegou) (um |uma |o |a )?(${POISONOUS})(?! de (brinquedo|pelucia|borracha|plastico))`,
    'caiu (da|do|de uma|de um) (escada|janela|sacada|telhado|laje|andar|muro|carro|moto)',
    // sintomas graves
    'passando (muito )?mal|morrendo',
    'convulsao|convulsoes|convulsionando|desmaiou|desmaiando|desmaiad[oa]|desacordad[oa]|nao (se )?levanta|nao acorda',
    'nao (esta )?(se )?(mexe|mexendo)',
    'nao (esta )?(consegue |conseguindo )?(anda|andar|andando)',
    'falta de ar|engasgou|engasgad[oa]|engasgando|nao (esta )?(consegue |conseguindo )?respira(r|ndo)?|respirando (mal|estranho|com (muita )?dificuldade)',
    'sem (conseguir )?respirar|parou de respirar|dificuldade (para|de|em) respirar|sufocando|sufocad[oa]',
    // "a clínica está sem ar?" fala do ar-condicionado
    '(?<!\\b(?:clinica|loja|sala|carro|secador|consultorio|recepcao) )(esta|ficou|ficando|cachorr[oa]|cao|cadela|gat[oa]) (quase )?sem ar(?! (condicionado|quente|frio))',
    '(lingua|gengivas?) (dele |dela )?(esta |estao |ficando |ficou )?(rox[oa]s?|azulad[oa]s?)',
    'inconsciente|desfaleceu|caiu dur[oa](?! de (sono|cansaco|rir))|perdeu (os sentidos|a consciencia)|nao (esta )?(reage|reagindo)(?! (ao|a|bem)\\b)',
    // crise ou ataque; "ataque de pulgas" e "crise de ciúme" ficam de fora
    '(tendo|teve|sofreu|sofrendo|deu|dando|esta com) (um |uma )?(ataque|crise)(?! de (pulgas?|carrapatos?|ciumes?|fofura|raiva|latidos?|choro|ansiedade|carencia|riso|birra|manha|preguica|loucura|energia|agressividade|espirros?|brincadeira)\\b)',
    '(ataque|crise) (epile[p]?tic[oa]|convulsiv[oa])|infartou|infartando',
    // parto
    'em trabalho de parto|esta parindo|comecou a parir|esta dando (a )?(cria|luz)|filhotes? (esta |estao |ficou )?(entalad[oa]s?|atravessad[oa]s?)',
    // "o dente do filhote não nasce" não é parto
    '(?<!\\b(?:do|da|dos|das|de) )filhotes? nao (nasce|nascem)',
    'nao (esta )?(saindo|nascendo) ((o|os|nenhum|mais) )?filhotes?|nao (sai|nasce) (o|os|nenhum|mais) filhotes?',
    'nao (esta )?(consegue|conseguindo) (parir|dar a luz|ter (o|os) filhotes?)',
    // retenção de urina
    `nao (esta )?(consegue|conseguindo) (fazer (o )?(xixi|urina)|urinar|mijar)${NOT_A_PLACE}`,
    `(sem|parou de) (conseguir )?(fazer (o )?xixi|urinar)${NOT_A_PLACE}`,
    'nao (faz|fez|esta fazendo) (o )?(xixi|urina) (desde|ha|faz)',
    `nao (esta )?fazendo (o )?(xixi|urina)${NOT_A_PLACE}`,
    'nao (urina|urinou|esta urinando) (desde|ha|faz)',
    '(faz|fazendo) (muita )?forca para (fazer xixi|urinar)',
    'espumando|espuma na boca|tremendo (muito|sem parar|e)',
    '(vomitando|sangrando) (muito|sem parar|sangue)|nao para de vomitar|vomito com sangue|diarreia com sangue',
    // intoxicação ou corpo estranho; até quatro palavras entre o verbo e o objeto
    `envenenad[oa]|veneno|(comeu|engoliu|bebeu|lambeu|ingeriu|mastigou|roeu) (?:(?!e )[a-z0-9]+ ){0,4}?(${DANGEROUS})`,
  ]
    .map((group) => `\\b(?:${group})\\b`)
    .join('|'),
)

/** "Não é urgente" não é urgência. */
const NOT_URGENT =
  /\b(nao (e|esta|seria) (nada |muito )?(urgente|urgencia|emergencia|caso de (urgencia|emergencia))|nao (tem|e) (urgencia|pressa)|sem urgencia|nada urgente)\b/g

/** Pergunta sobre o serviço de emergência, sem relato de um caso. */
const ASKS_ABOUT_EMERGENCY = [
  /\b(voces (tem|fazem|atendem|atende)|atendem|oferecem|fazem|tem atendimento|tem plantao) (?:(?!e )[a-z]+ ){0,3}?(urgencia|urgencias|emergencia|emergencias)\b/,
  /\b(quanto (custa|e|fica|sai|seria)|valor|preco)\b.*\b(urgencia|emergencia)\b/,
]

function urgencyText(original: string, text: string): string {
  let result = text.replace(NOT_URGENT, ' ')
  const asking = original.includes('?') || /^(voces|quanto|qual)\b/.test(text)
  if (asking && ASKS_ABOUT_EMERGENCY.some((rule) => rule.test(result))) {
    result = result.replace(/\b(urgencias?|emergencias?)\b/g, ' ')
  }
  return result
}

/** "Que horas é a minha consulta?": pergunta sobre a reserva, não sobre o expediente. */
const MY_BOOKING = [
  /\b(que horas|que dia|quando|qual (e )?o (dia|horario))\b.*\b((minha|meu) (consulta|banho|exame|vacina|tosa|horario|reserva|agendamento)|(consulta|banho|exame|vacina|tosa) d[oa] )/,
  /\b((minha|meu) (consulta|banho|exame|vacina|tosa|reserva|agendamento)|(consulta|banho|exame|vacina|tosa) d[oa] [a-z]+)\b.*\b(que horas|que dia|quando)\b/,
  /\b(que (dia|horas?)|quando) (e que )?(eu )?(marquei|agendei)\b/,
  /\b(tenho|tem) (?:(?:algum|alguma|um|uma) )?(consulta|horario|banho|reserva|vacina|exame) (marcad|agendad)/,
]

/** Variações que o negócio não cadastrou: o preço do serviço comum não vale para elas. */
const NOT_IN_CATALOG =
  /\b(a domicilio|em domicilio|domiciliar|especialista|cardiolog[a-z]*|dermatolog[a-z]*|ortoped[a-z]*|oftalm[a-z]*|online|por video|urina|fezes|ultrassom|ultrassonografia|raio[- ]x|ecocardiograma|eletrocardiograma|gripe|giardia|leishmaniose|v8|v5|emergencia|urgencia|plantao)\b/

/** Jeitos de perguntar se o negócio tem, faz ou vende alguma coisa. */
const OFFERING =
  /\b(voces (tem|fazem|vendem|atendem|oferecem|aceitam|trabalham|possuem|cuidam)|e (fazem|vendem|atendem)|(fazem|vendem|oferecem|aceitam|trabalham com|tem plantao|tem veterinario))\b/

/** Quem, na clínica, o cliente pode pedir para atender no lugar do robô. */
const STAFF =
  'veterinari[oa]|vet|medic[oa]|doutora?|dra?|recepcao|recepcionista|secretari[ao]|gerente|funcionari[oa]|equipe|' +
  '(?:pessoal|moc[oa]|menin[oa]) d[ao] (?:recepcao|clinica)|' +
  // "o responsável pelo pet" é o próprio cliente ou alguém da casa dele
  '(?:don[oa]|responsavel)(?! (?:pel[oa]|d[oa]) (?:pet|cachorr[oa]|gat[oa]|cao|cadela|animal))'

/**
 * "Falar com", menos quando negado, quando é o que o cliente ainda vai fazer ("vou falar com")
 * ou o motivo de um horário ("consulta para falar com").
 */
const TALK_TO =
  '(?<!\\bnao (?:quero|preciso|precisa|vou) )' +
  '(?<!\\b(?:vou|vai|depois de|antes de) )' +
  '(?<!\\b(?:marcar|agendar|consulta|horario|retorno)\\b.*\\bpara )' +
  '(?<!\\b(?:levar|levo|trazer|trago) (?:[a-z]+ ){0,3}para )' +
  '(?:falar|conversar) (?:direto |diretamente )?com'
const TALK_REQUEST = new RegExp(`\\b${TALK_TO}\\b`)

const PERSON = new RegExp(
  [
    'atendente|humano|pessoa de verdade|nao quero robo',
    '(falar|conversar) com (alguem|uma pessoa|gente|um de voces)|chama(r)? (alguem|uma pessoa)|atendid[oa] por (uma pessoa|alguem|gente)',
    // o médico do filho ou a secretária da escola não são da clínica
    `${TALK_TO} (?:(?:o|a|um|uma|algum|alguma|seu|sua) )?(?:${STAFF})` +
      '(?! (?:d[oa]|pel[oa]) (?:(?:meu|minha) )?(?:filh[oa]|escola|faculdade|creche|trabalho|empresa|condominio))',
    // "como chama a veterinária?" pergunta um nome
    '(?<!\\b(?:como|se|como e que) )(chama|chamar|chame) (o |a |um |uma )?(veterinari[oa]|recepcao|recepcionista|secretari[ao]|gerente|responsavel)',
    `me (?:passa|passe|transfere|transfira|encaminha|encaminhe) para (?:(?:o|a|um|uma) )?(?:${STAFF})`,
  ]
    .map((group) => `\\b(?:${group})\\b`)
    .join('|'),
)

/** A ordem importa: a primeira regra que casar define a intenção. */
const INTENT_RULES: [Intent, RegExp][] = [
  ['pessoa', PERSON],
  ['cancelar', /\b(cancel\w*|desmarc\w*)\b/],
  [
    'remarcar',
    /\b(remarc\w*|reagend\w*|adiar|adiantar|antecipar|transferir|passar para|(mudar|trocar|alterar) (o |de |a )?(horario|dia|data|consulta|banho|tosa|exame|vacina)|nao (vou|vamos) (conseguir|poder) (ir|comparecer|levar)|nao (posso|consigo|poderei) (ir|comparecer))\b/,
  ],
  [
    'preco',
    /\b(quanto (custa|fica|esta|e|sai|seria|cobram)|por quanto|preco|precos|valor|valores|custa|quanto tempo (dura|leva|demora)|quais (sao )?(os )?servicos)\b/,
  ],
  [
    'preparo',
    /\b(preparo|preparar|jejum|o que (devo |preciso )?levar|levar (alguma coisa|algo|algum documento)|antes do exame|antes da consulta)\b/,
  ],
  ['endereco', /\b(endereco|localizacao|como chegar|onde (fica|ficam|e que fica)|onde voces)\b/],
  [
    'horario',
    // "atendem" sozinho não basta: "atendem coelho?" não é pergunta de expediente.
    /\b(que horas|horario de (funcionamento|atendimento|voces)|horario da clinica|abert[oa]s?|abre|abrem|fecha|fecham|funciona|funcionam|atendem (no |na |nos |em |aos |de |ate )?(sabado|domingo|feriados?|natal|ano novo|dia \d{1,2}|noite|fim de semana|hoje|amanha))\b/,
  ],
  // Depois das perguntas: "pode confirmar o preço?" não confirma reserva nenhuma.
  ['confirmar', /\b(?<!nao (?:quero |vou |posso |preciso )?)(confirmar|confirmacao|confirmando|confirma|(esta|ficou) marcad[oa])\b/],
  [
    'agendar',
    /\b(marcar|agendar|vacinar|tem (horario|vaga)|horario (para|de)|(queria|quero|preciso|gostaria)( de)?( uma| um)? (consulta|vacina|banho|tosa|exame))\b/,
  ],
]

const OFF_TOPIC =
  /\b(jogo|futebol|campeonato|piada|receita de|politica|eleicao|presidente|previsao do tempo|filme|musica|trabalho (da|de) (facul|escola|faculdade)|dever de casa|redacao|revolucao|bitcoin|loteria)\b/

const MEDICAL_ADVICE =
  /\b(posso dar|que remedio|qual remedio|algum remedio|dose|dosagem|como tratar|o que eu faco)\b/

const GREETING = /^(oi|ola|opa|bom dia|boa tarde|boa noite|e ai)\b/
/** Agradecimentos e despedidas não pedem nada, mas também não são falha. */
const COURTESY = /^(muito )?(obrigad[oa]|valeu|tchau|ate (mais|logo|breve)|entendi|show|legal)\b/

const STOPWORDS = new Set(
  (
    'a o as os um uma de do da dos das e em no na para por com que quanto custa custam fica esta sai seria ' +
    'preco precos valor valores cobram voce voces me manda diz ai favor queria quero saber qual quais ' +
    'oi ola bom boa dia tarde noite meu minha cachorro cachorra cao gato gata pet tudo bem reais ser ' +
    'gostaria informar passa la ne hoje amanha so um dar tem tempo dura leva demora servico servicos sao tabela ' +
    'esquece entao agora antes mas sim'
  ).split(' '),
)

/** Serviços citados; quando há empate (ex.: "vacina"), devolve todos os candidatos. */
function matchServices(base: Base, text: string): string[] {
  let best = 0
  let ids: string[] = []
  for (const service of base.servicos) {
    const score = Math.max(
      0,
      ...[service.nome, ...service.termos]
        .map(normalize)
        .filter((term) => term && hasPhrase(text, term))
        .map((term) => term.length),
    )
    if (score === 0 || score < best) continue
    if (score > best) ids = []
    best = score
    ids.push(service.id)
  }
  return ids
}

const ORDINALS: Record<string, number> = {
  '1': 1,
  '2': 2,
  '3': 3,
  primeiro: 1,
  primeira: 1,
  segundo: 2,
  terceiro: 3,
  terceira: 3,
}

const CHOICE_FILLER =
  /\b(pode ser|quero|prefiro|fico com|vou de|vamos de|entao|por favor|obrigad[oa]|sim|ok|beleza|esse|essa|esta bom|e|a|o|as|os|numero|horario|opcao|mesmo)\b/g

/**
 * Qual item de uma lista o cliente apontou. O ordinal precisa ser a resposta:
 * "é a primeira vez dele aí" não escolhe nada.
 */
function parseChoice(original: string): number | undefined {
  // "Não, a segunda" corrige; "a primeira não" e "nem a segunda" recusam.
  const corrected = original.replace(/^\s*n[aã]o\s*[,.;!]\s*/i, '')
  const text = normalize(corrected)
  if (/\b(nao|nem|menos|exceto)\b/.test(text)) return undefined
  const numbered = /\bopcao ([1-3])\b/.exec(text)
  if (numbered) return Number(numbered[1])
  const named = /\b(primeir[oa]|segunda|terceir[oa]) opcao\b/.exec(text)
  if (named) return named[1] === 'segunda' ? 2 : ORDINALS[named[1]!]

  // Cada trecho entre pontuações: "a primeira, é o Bidu".
  const parts = corrected.split(/[,.;!?]+/).filter((p) => normalize(p))
  for (const part of parts) {
    const words = normalize(part)
    // "primeiro, queria saber o preço" não é escolha: sem artigo, só vale sozinho.
    if (parts.length > 1 && /^(primeiro|segundo|terceiro)$/.test(words)) continue
    const rest = words.replace(CHOICE_FILLER, ' ').replace(/ +/g, ' ').trim()
    if (ORDINALS[rest]) return ORDINALS[rest]
  }
  return undefined
}

function parseOtherOption(text: string): Interpretation['outraOpcao'] {
  if (/\b(mais tarde)\b/.test(text)) return 'tarde'
  if (/\b(mais cedo)\b/.test(text)) return 'cedo'
  if (/\boutro dia\b/.test(text)) return 'dia'
  if (
    /\b(outro horario|outros horarios|outra opcao|outras opcoes|tem outro|tem outra|nenhum desses|nenhuma dessas|nenhum serve|nao serve|nao servem)\b/.test(
      text,
    )
  ) {
    return 'horario'
  }
  return undefined
}

const NEGATED_REQUEST =
  /\bnao (?:quero |vou |preciso |precisa |desejo )(?:mais )?(?:marcar|agendar|remarcar|mudar|trocar)\b/

/** "Não quero marcar quinta": recusa, a menos que outro trecho peça outra coisa. */
function refusesBooking(original: string): boolean {
  const parts = original.split(/[,.;!?]+/).map(normalize).filter(Boolean)
  return (
    parts.some((p) => NEGATED_REQUEST.test(p)) &&
    !parts.some((p) => !NEGATED_REQUEST.test(p) && /\b(quero|queria|prefiro|pode ser|marca|so)\b/.test(p))
  )
}

/** Profissional pedido: "com o Dr. Bento", "Dra. Aurora", "com a Nina". */
function matchProfessional(professionals: Professional[], text: string): string | undefined {
  return professionals.find((pro) => {
    const name = normalize(pro.nome)
    const short = name.split(' ').at(-1)!
    return new RegExp(
      `\\b(?:(?:com|pelo|pela)(?: o| a)?(?: dr| dra| doutor| doutora)?|dr|dra|doutor|doutora) ${short}\\b`,
    ).test(text)
  })?.id
}

export function createRuleInterpreter(): Interpreter {
  return {
    nome: 'regras',
    interpretar(texto: string, contexto: InterpretContext): Interpretation {
      const text = normalize(texto)
      const { base, agora, conversa } = contexto
      const when = parseDateTime(text, agora)
      const outOfCatalog = NOT_IN_CATALOG.exec(text.replace(NOT_URGENT, ' '))?.[0]
      // Só vale se o próprio negócio não usar o termo no nome de um serviço.
      const unknownVariant =
        outOfCatalog !== undefined &&
        !base.servicos.some((s) =>
          [s.nome, ...s.termos].some((t) => hasPhrase(normalize(t), outOfCatalog)),
        )
      const services = unknownVariant ? [] : matchServices(base, text)

      // "Não quero cancelar, só mudar": o cancelamento negado não é o pedido.
      const asked = withoutNegatedCancel(texto)
      let intencao: Intent | undefined = URGENCY.test(urgencyText(texto, text))
        ? 'urgencia'
        : INTENT_RULES.find(([, rule]) => rule.test(asked))?.[0]
      const consultaReserva =
        intencao !== 'urgencia' &&
        intencao !== 'pessoa' &&
        intencao !== 'cancelar' &&
        intencao !== 'remarcar' &&
        MY_BOOKING.some((rule) => rule.test(text))
      if (consultaReserva) intencao = 'confirmar'
      const desistencia =
        refusesBooking(texto) &&
        (intencao === undefined || intencao === 'agendar' || intencao === 'remarcar')
      const orientacaoMedica = MEDICAL_ADVICE.test(text)
      if (intencao !== 'urgencia' && intencao !== 'pessoa') {
        if (orientacaoMedica || OFF_TOPIC.test(text)) intencao = 'fora_de_escopo'
        else if (!intencao && findKnowledge(base, text)) intencao = 'pergunta'
      }

      const profissionalId = matchProfessional(base.profissionais, text)
      // "Quero falar com a Nina": o nome de quem atende vale como pedido de pessoa.
      if (!intencao && profissionalId && TALK_REQUEST.test(text)) intencao = 'pessoa'
      const pet = extractPetName(texto, {
        known: contexto.petsConhecidos,
        asked: conversa.etapa === 'pedindo_pet' && !intencao,
        reserved: base.profissionais
          .filter((p) => p.id === profissionalId || /^(dr|dra) /.test(normalize(p.nome)))
          .map((p) => p.nome),
      })

      const campos: Interpretation['campos'] = {}
      if (services.length === 1) campos.servicoId = services[0]
      if (services.length > 1) campos.opcoesServico = services
      if (when.data) campos.data = when.data
      if (when.hora) campos.hora = when.hora
      if (when.periodo) campos.periodo = when.periodo
      if (pet) campos.pet = pet
      if (profissionalId) campos.profissionalId = profissionalId

      const afirmacao = affirms(texto)
      const negacao = keepsAppointment(texto)
      const saudacao = GREETING.test(text)
      // Depois de uma lista, "a segunda" é a opção 2, não segunda-feira.
      const secondOption =
        conversa.etapa === 'oferecendo' &&
        /^(?:(?:pode ser|quero|prefiro|fico com) )?a segunda(?: por favor)?$/.test(text)
      if (secondOption) {
        delete campos.data
        delete when.ambigua
      }
      const escolha = secondOption ? 2 : parseChoice(texto)
      const outraOpcao = parseOtherOption(text)
      const serviceTerms = new Set(
        base.servicos.flatMap((s) => [s.nome, ...s.termos]).flatMap((t) => normalize(t).split(' ')),
      )
      const assunto = text
        .split(' ')
        .filter((w) => w.length > 1 && !STOPWORDS.has(w) && !serviceTerms.has(w))

      // Só o nome de um pet não basta para entender uma frase solta ("o Thor está estranho").
      const fieldNames = Object.keys(campos).filter((key) => key !== 'pet')
      const petIsEnough =
        campos.pet !== undefined && (conversa.etapa !== 'livre' || text.split(' ').length <= 3)

      const compreendido =
        desistencia ||
        intencao !== undefined ||
        fieldNames.length > 0 ||
        petIsEnough ||
        when.ambigua !== undefined ||
        when.invalida !== undefined ||
        when.excluida !== undefined ||
        afirmacao ||
        negacao ||
        saudacao ||
        COURTESY.test(text) ||
        escolha !== undefined ||
        outraOpcao !== undefined

      const nothingElse =
        intencao === undefined &&
        campos.servicoId === undefined &&
        campos.opcoesServico === undefined &&
        campos.data === undefined &&
        campos.hora === undefined &&
        campos.periodo === undefined &&
        outraOpcao === undefined &&
        escolha === undefined &&
        !when.ambigua &&
        !when.invalida
      // "O Dr. Bento atende quinta?": não há agenda por profissional para informar.
      const aboutProfessional =
        intencao === undefined && profissionalId !== undefined && !services.length && texto.includes('?')
      const perguntaAberta =
        aboutProfessional ||
        (nothingElse &&
          !afirmacao &&
          !negacao &&
          (OFFERING.test(text) || (texto.includes('?') && !saudacao && !COURTESY.test(text))))

      const diasCitados = [
        ...text.matchAll(/\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)\b/g),
      ].map((m) => 'domingo segunda terca quarta quinta sexta sabado'.split(' ').indexOf(m[1]!))

      const result: Interpretation = {
        compreendido,
        campos,
        diasCitados,
        afirmacao,
        negacao,
        saudacao,
        orientacaoMedica,
        assunto,
      }
      if (intencao) result.intencao = intencao
      if (when.ambigua) result.dataAmbigua = when.ambigua
      if (when.invalida) result.dataInvalida = when.invalida
      if (when.excluida) result.dataExcluida = when.excluida
      if (desistencia) result.desistencia = true
      if (consultaReserva) result.consultaReserva = true
      if (perguntaAberta) result.perguntaAberta = true
      if (outraOpcao) result.outraOpcao = outraOpcao
      if (escolha !== undefined) result.escolha = escolha
      return result
    },
  }
}
