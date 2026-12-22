/**
 * Nome do pet em uma mensagem. Na dúvida, devolve undefined: perguntar de novo custa
 * menos que marcar para um pet chamado "Esquece".
 */
import { hasPhrase, normalize, stripAccents } from './text'

/** Palavras comuns que nunca são tratadas como nome. */
const NOT_NAMES = new Set(
  (
    // respostas, cortesias e hesitações
    'sim nao ok okay beleza blz certo claro isso talvez acho sei saber lembro entendi entendo sabe ' +
    'obrigado obrigada valeu tchau oi ola bom boa legal show otimo perfeito combinado fechado ' +
    'confirmado confirmo positivo certeza espera esperar pera perai aguarda aguarde calma momento ' +
    'minuto instante deixa esquece desisto desisti quieto depois agora ja ainda entao tipo assim ' +
    'hum hmm uhum aham ahn hein eh ah oh ne k kk rs rsrs haha hahaha ue uai oxe oxi eita opa aff ' +
    'vixe nossa puts poxa ta blz vlw flw tmj cade ha vixi ixi perae negativo nunca jamais chega ' +
    'pare parar errado impossivel dificil complicado ruim duvido definir combinar affs mds fim ' +
    'segredo retorno reforco revisao castracao ' +
    // pronomes, artigos, perguntas e ligações
    'eu voce voces nos gente ele ela eles elas meu minha seu sua nosso um uma uns umas esse essa ' +
    'este esta aquele aquela isto aquilo que quem qual quais quando onde quanto quantos como ' +
    'porque mas ou e tambem so de da do das dos em no na nos nas para pra pro por com sem a o as os ' +
    'mais menos muito pouco tudo nada nenhum nenhuma outro outra mesmo qualquer aqui ali la favor ' +
    // verbos frequentes
    'quero queria gostaria preciso precisa pode posso poder vai vou vamos tem tenho ter ser sou ' +
    'estar estou fica ficar foi vem faz fazer ver veja pensar penso volto falar falo digo ligo ' +
    'mandar manda chamar chama marcar marca remarcar cancelar cancela desmarcar agendar confirmar ' +
    'confirma mudar trocar passar levar comer comeu caiu esqueci mudei ' +
    // assuntos da clínica
    'consulta vacina banho tosa exame sangue horario vaga preco valor endereco ajuda socorro ' +
    'pessoa atendente humano equipe clinica exemplo problema nome pet v10 v4 ' +
    'cachorro cachorra cao cadela gato gata filhote coelho passaro bicho animal femea macho raca ' +
    'shitzu poodle vira lata pinscher labrador golden bulldog pug york persa siames ' +
    // tratamento e lugares
    'senhor senhora sr sra dona dr dra doutor doutora moca moco rua bairro cidade ' +
    // datas
    'domingo segunda terca quarta quinta sexta sabado janeiro fevereiro marco abril maio junho ' +
    'julho agosto setembro outubro novembro dezembro manha tarde noite dia semana mes ano hoje ' +
    'amanha ontem feira vez primeira primeiro segundo terceira terceiro opcao numero cedo'
  ).split(' '),
)

const WORD = '[A-Za-zÀ-ÿ]{2,20}'
const CAPITALIZED = '[A-ZÀ-Ý][a-zà-ÿ]{1,19}'
const FULL_NAME = `(${CAPITALIZED}(?: ${CAPITALIZED})?)`
const SPECIES = '(?:[Cc]achorr[oa]|[Gg]at[oa]|[Cc]adela|[Cc]ão|[Cc]achorrinh[oa]|[Gg]atinh[oa]|[Ff]ilhote)'

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1)
}

export interface PetContext {
  /** Pets já cadastrados para o telefone. */
  known: string[]
  /** O atendente acabou de perguntar o nome. */
  asked: boolean
  /** Nomes que não são de pet (profissionais da clínica). */
  reserved: string[]
}

export function extractPetName(original: string, { known, asked, reserved }: PetContext): string | undefined {
  const normalized = normalize(original)
  const already = known.find((pet) => pet && hasPhrase(normalized, normalize(pet)))
  if (already) return already

  const taken = new Set(reserved.flatMap((n) => normalize(n).split(' ')))
  const usable = (word: string) => {
    // Duas formas: como foi escrita e com abreviações e letras repetidas resolvidas.
    const keys = [stripAccents(word).toLowerCase(), normalize(word)]
    return !/(.)\1\1/i.test(word) && keys.every((key) => !NOT_NAMES.has(key) && !taken.has(key))
  }
  /** Primeira palavra válida e, se vier outra palavra válida em seguida, as duas. */
  const clean = (candidate: string): string | undefined => {
    const [first = '', second] = candidate.split(' ')
    if (!usable(first)) return undefined
    return [first, ...(second && usable(second) ? [second] : [])].map(capitalize).join(' ')
  }

  // "o nome dele é Rex", "o nome do meu cachorro é Rex", "se chama Rex".
  const explicit = new RegExp(
    `(?<![Mm]eu )(?:\\b[Nn]ome(?: (?:dele|dela|do pet|d[oa] (?:meu |minha )?${SPECIES}))? (?:é|e)|\\b(?:[Cc]hama|[Cc]hamad[oa]))\\s+(${WORD}(?: ${CAPITALIZED})?)`,
  ).exec(original)
  if (explicit) return clean(explicit[1]!)

  // Resposta curta à pergunta "Qual é o nome do pet?".
  if (asked && !original.includes('?')) {
    const words = original
      .replace(/[^A-Za-zÀ-ÿ ]/g, ' ')
      .split(' ')
      .filter(Boolean)
    const LEAD = /^(é|e|o|a|nome|dele|dela|do|da|pet|pro|pra|para|meu|minha|sim|ah|ok|ele|ela|se|chama)$/i
    const TAIL = /^(obrigad[oa]|por|favor|tá|ta)$/i
    while (words.length && LEAD.test(words[0]!)) words.shift()
    while (words.length && TAIL.test(words.at(-1)!)) words.pop()
    if (words.length >= 1 && words.length <= 2 && words.every((w) => w.length >= 2 && usable(w))) {
      return words.map(capitalize).join(' ')
    }
  }

  // "minha gata Luna"
  for (const match of original.matchAll(new RegExp(`${SPECIES} ${FULL_NAME}`, 'g'))) {
    const name = clean(match[1]!)
    if (name) return name
  }
  // "para minha gata luna", em minúsculas: só quando o nome encerra o trecho.
  const lower = new RegExp(
    `\\b(?:para|pra|pro|do|da) (?:o |a )?(?:meu |minha )?${SPECIES} (${WORD})(?=$|[,.!?]| (?:na|no|amanhã|amanha|hoje|as|às|dia|que vem|segunda|terça|quarta|quinta|sexta|sábado)\\b)`,
    'i',
  ).exec(original)
  if (lower && usable(lower[1]!)) return capitalize(lower[1]!)

  // "do Thor", "para a Mel", "o Bidu". "Aqui é a Joana" é o nome do cliente, não do pet.
  const afterArticle = new RegExp(
    `(?<![\\p{L}])(?:[Dd]o|[Dd]a|[Pp]ro|[Pp]ra|[Pp]ara(?: [oa])?|[Oo]|[Aa])\\s+${FULL_NAME}`,
    'gu',
  )
  for (const match of original.matchAll(afterArticle)) {
    const before = original.slice(0, match.index).trimEnd()
    if (/(?:^|[^\p{L}])(é|sou|aqui|com|fala|chamo)$/iu.test(before)) continue
    const name = clean(match[1]!)
    if (name) return name
  }
  return undefined
}
