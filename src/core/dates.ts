import { addDays, getISOWeek, startOfDay } from 'date-fns'
import { fromMinutes, parseStamp, toDayKey } from './time'
import type { Period } from './types'

export interface DateTimeParse {
  data?: string
  hora?: string
  periodo?: Period
  /**
   * Data que admite mais de uma leitura: o atendente precisa perguntar.
   * `escolher`: nenhum candidato é o provável, então um "sim" não basta.
   */
  ambigua?: { motivo: string; candidatos: string[]; escolher?: boolean }
  /** Dia que o cliente descartou ("amanhã não posso"): não é o dia desejado. */
  excluida?: string
  /** Data ou hora que não existe (ex.: 31/02, 25h). */
  invalida?: string
}

const WEEKDAYS: Record<string, number> = {
  domingo: 0,
  segunda: 1,
  terca: 2,
  quarta: 3,
  quinta: 4,
  sexta: 5,
  sabado: 6,
}

const MONTHS = [
  'janeiro',
  'fevereiro',
  'marco',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

/** Monta a data e devolve undefined quando o dia não existe no mês. */
function buildDate(year: number, monthIndex: number, day: number): Date | undefined {
  const date = new Date(year, monthIndex, day)
  return date.getMonth() === ((monthIndex % 12) + 12) % 12 && date.getDate() === day
    ? date
    : undefined
}

/** Dia e mês sem ano: usa este ano, ou o próximo se a data já passou. */
function upcoming(today: Date, monthIndex: number, day: number): Date | undefined {
  const thisYear = buildDate(today.getFullYear(), monthIndex, day)
  if (thisYear && thisYear >= today) return thisYear
  return buildDate(today.getFullYear() + 1, monthIndex, day)
}

/** "dia 12": neste mês se ainda não passou; senão no próximo mês que tenha o dia. */
function upcomingDayOfMonth(today: Date, day: number): Date | undefined {
  if (day < 1 || day > 31) return undefined
  for (let offset = 0; offset < 12; offset++) {
    const first = new Date(today.getFullYear(), today.getMonth() + offset, 1)
    const date = buildDate(first.getFullYear(), first.getMonth(), day)
    if (date && date >= today) return date
  }
  return undefined
}

const DATE_MENTION =
  '(?:depois de amanha|amanha|hoje|domingo|segunda|terca|quarta|quinta|sexta|sabado|dia \\d{1,2}|' +
  `\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|\\d{1,2} de (?:${MONTHS.join('|')}))(?:[- ]feira)?`
const TIME_TAIL =
  '(?: (?:de manha|de tarde|a tarde|a noite|as \\d{1,2}(?::\\d{2}|h\\d{0,2})?|\\d{1,2}(?::\\d{2}|h\\d{0,2})))*'
const REFUSAL =
  '(?:posso|da|consigo|vou poder|vou conseguir|vai dar|pode|rola|quero|serve|funciona|tenho como)'

const TIME_MENTION =
  '(?:as \\d{1,2}(?:(?::\\d{2})|h\\d{0,2})?|\\d{1,2}(?::\\d{2}|h\\d{0,2}))(?: da (?:manha|tarde|noite))?'

/** Trechos em que a data é negada ou é o ponto de partida de uma troca. */
const EXCLUDED = [
  // "amanhã não posso", "de sábado não dá"
  `\\b(?:de |na |no )?${DATE_MENTION}${TIME_TAIL} (?:eu )?nao ${REFUSAL}\\b`,
  // "não posso na sexta", "menos terça", "em vez de quinta"
  `\\b(?:nao ${REFUSAL}(?: ir| ser)?(?: na| no| em)?|nao (?:na|no)|menos|exceto|tirando|em vez de|ao inves de|no lugar de) ${DATE_MENTION}${TIME_TAIL}`,
  // "de terça para sexta"
  `\\bd[ea] ${DATE_MENTION}${TIME_TAIL}(?= para (?:o |a |na |no )?${DATE_MENTION})`,
  // "às 10h não dá", "menos às 10h"
  `\\b${TIME_MENTION} (?:eu )?nao ${REFUSAL}\\b`,
  `\\b(?:nao ${REFUSAL}(?: ir| ser)?|nao|menos|exceto|tirando) ${TIME_MENTION}`,
].map((source) => new RegExp(source, 'g'))

/** Separa do texto o que o cliente descartou. */
export function splitExcluded(text: string): { kept: string; dropped: string } {
  let kept = text
  const dropped: string[] = []
  for (const pattern of EXCLUDED) {
    kept = kept.replace(pattern, (match) => {
      dropped.push(match)
      return ' '
    })
  }
  return { kept: kept.replace(/ +/g, ' ').trim(), dropped: dropped.join(' ') }
}

/** Datas ditas por extenso ou em números (tudo menos o dia da semana). */
function explicitDates(text: string, today: Date): { dates: string[]; invalida?: string } {
  const dates: string[] = []
  let invalida: string | undefined
  const add = (date: Date | undefined, source: string) => {
    if (date) dates.push(toDayKey(date))
    else invalida ??= source
  }

  let rest = text.replace(/\bdepois de amanha\b/g, () => {
    add(addDays(today, 2), 'depois de amanha')
    return ' '
  })
  if (/\bamanha\b/.test(rest)) add(addDays(today, 1), 'amanha')
  if (/\bhoje\b/.test(rest)) add(today, 'hoje')

  for (const [source, d, m, y] of rest.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)) {
    const day = Number(d)
    const month = Number(m) - 1
    const year = y ? Number(y.length === 2 ? `20${y}` : y) : 0
    add(
      month < 0 || month > 11
        ? undefined
        : year
          ? buildDate(year, month, day)
          : upcoming(today, month, day),
      source,
    )
  }
  const written = new RegExp(`\\b(\\d{1,2}) de (${MONTHS.join('|')})\\b`, 'g')
  for (const [source, d, month] of rest.matchAll(written)) {
    add(upcoming(today, MONTHS.indexOf(month!), Number(d)), source)
  }
  rest = rest.replace(written, ' ')
  for (const [source, d] of rest.matchAll(/\bdia (\d{1,2})\b(?!\/)/g)) {
    add(upcomingDayOfMonth(today, Number(d)), source)
  }

  return { dates: [...new Set(dates)], ...(invalida ? { invalida } : {}) }
}

function parseDate(text: string, today: Date): Pick<DateTimeParse, 'data' | 'ambigua' | 'invalida'> {
  // "segunda opção" é escolha de lista, não dia da semana.
  const weekdays = [
    ...new Set(
      [
        ...text.matchAll(/\b(domingo|segunda|terca|quarta|quinta|sexta|sabado)(?:[- ]feira)?\b(?! opcao)/g),
      ].map((m) => WEEKDAYS[m[1]!]!),
    ),
  ]
  const nextOf = (weekday: number) => addDays(today, (weekday - today.getDay() + 7) % 7)
  const several = (candidatos: string[]) => ({
    ambigua: { motivo: 'mais de um dia citado', candidatos, escolher: true },
  })

  const explicit = explicitDates(text, today)
  if (explicit.invalida) return { invalida: explicit.invalida }
  if (explicit.dates.length > 1) return several(explicit.dates)
  const [only] = explicit.dates
  if (only) {
    // "amanhã ou sexta": o dia da semana precisa concordar com a data.
    const other = weekdays.filter((d) => d !== parseStamp(only).getDay())
    return other.length ? several([only, ...other.map((d) => toDayKey(nextOf(d)))]) : { data: only }
  }

  if (/\b(fim|final) de semana\b/.test(text)) {
    const saturday = addDays(today, (6 - today.getDay() + 7) % 7)
    return {
      ambigua: {
        motivo: 'fim de semana pode ser sábado ou domingo',
        candidatos: [toDayKey(saturday), toDayKey(addDays(saturday, 1))],
        escolher: true,
      },
    }
  }

  if (weekdays.length === 0) {
    if (/\b(semana que vem|proxima semana)\b/.test(text)) {
      return { ambigua: { motivo: 'falta o dia da semana que vem', candidatos: [] } }
    }
    return {}
  }

  if (weekdays.length > 1) return several(weekdays.map((d) => toDayKey(nextOf(d))))

  const weekday = weekdays[0]!
  const date = nextOf(weekday)
  const isToday = date.getTime() === today.getTime()
  const sameWeek = getISOWeek(date) === getISOWeek(today)

  if (/\b(semana que vem|proxima semana)\b/.test(text)) {
    return { data: toDayKey(sameWeek ? addDays(date, 7) : date) }
  }

  const saysNext = /\b(que vem|proxim[ao])\b/.test(text)
  if (saysNext) {
    if (isToday) return { data: toDayKey(addDays(date, 7)) }
    if (sameWeek) {
      return {
        ambigua: {
          motivo: 'pode ser nesta semana ou na próxima',
          candidatos: [toDayKey(date), toDayKey(addDays(date, 7))],
        },
      }
    }
    return { data: toDayKey(date) }
  }

  if (isToday) {
    return {
      ambigua: {
        motivo: 'hoje é esse dia da semana',
        candidatos: [toDayKey(date), toDayKey(addDays(date, 7))],
      },
    }
  }
  return { data: toDayKey(date) }
}

function parseTime(text: string): Pick<DateTimeParse, 'hora' | 'periodo' | 'invalida'> {
  // Saudações não indicam período do dia; "24h" é o nome de um serviço, não um horário.
  const clean = text.replace(/\b(bom dia|boa tarde|boa noite|24 ?(h|hs|hrs|horas))\b/g, ' ')

  let periodo: Period | undefined
  if (/\bmanha\b/.test(clean)) periodo = 'manha'
  else if (/\b(tarde|noite)\b/.test(clean) && !/\bmais tarde\b/.test(clean)) periodo = 'tarde'

  let hour: number | undefined
  let minute = 0

  const noon = /\bmeio[- ]dia( e meia)?\b/.exec(clean)
  const withMinutes = /\b(\d{1,2}) ?(?::|h) ?(\d{2})\b/.exec(clean)
  const hourSuffix = /\b(\d{1,2}) ?(?:h|hs|hrs|horas?)\b( e meia)?(?! de jejum)/.exec(clean)
  const ofPeriod = /\b(\d{1,2})( e meia)? da (?:manha|tarde|noite)\b/.exec(clean)
  const afterAt = /\b(?:as|umas?|la pelas|pelas) (\d{1,2})\b( e meia)?(?!\/| de )/.exec(clean)

  if (noon) {
    hour = 12
    minute = noon[1] ? 30 : 0
  } else if (withMinutes) {
    hour = Number(withMinutes[1])
    minute = Number(withMinutes[2])
  } else {
    const match = hourSuffix ?? ofPeriod ?? afterAt
    if (match) {
      hour = Number(match[1])
      minute = match[2] ? 30 : 0
    }
  }

  if (hour === undefined) return { periodo }
  if (hour > 23 || minute > 59) return { periodo, invalida: `${hour}h${minute || ''}` }

  // "3 da tarde" = 15h; sem período, horas de 1 a 6 só fazem sentido à tarde.
  if (hour < 12 && (periodo === 'tarde' || (periodo === undefined && hour >= 1 && hour <= 6))) {
    hour += 12
  }
  return { hora: fromMinutes(hour * 60 + minute), periodo }
}

/** Extrai data e hora de um texto já normalizado (ver `normalize`). */
export function parseDateTime(normalized: string, now: Date): DateTimeParse {
  const today = startOfDay(now)
  const { kept, dropped } = splitExcluded(normalized)
  const date = parseDate(kept, today)
  const time = parseTime(kept)
  const result: DateTimeParse = { ...date, ...time }
  const excluida = dropped ? parseDate(dropped, today).data : undefined
  if (excluida) result.excluida = excluida
  const invalida = date.invalida ?? time.invalida
  if (invalida) result.invalida = invalida
  return result
}
