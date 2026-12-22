/** Respostas factuais: tudo sai da base cadastrada, sempre com a fonte. */
import { hasPhrase, normalize } from './text'
import type { Base, KnowledgeItem, Service, Shift } from './types'

export interface Fact {
  texto: string
  fontes: string[]
}

const DAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']

export function formatPrice(cents: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100)
}

export function priceFact(services: Service[]): Fact {
  return {
    texto: services
      .map((s) => `${s.nome}: ${formatPrice(s.precoCentavos)} (cerca de ${s.duracaoMin} min)`)
      .join('\n'),
    fontes: services.map((s) => `Serviços e preços › ${s.nome}`),
  }
}

export function preparoFact(service: Service): Fact | null {
  if (!service.preparo.trim()) return null
  return {
    texto: `${service.nome}: ${service.preparo}`,
    fontes: [`Serviços › ${service.nome} › Preparo`],
  }
}

function hoursOfDay(shifts: Shift[], day: number): string {
  const open = shifts.filter((s) => s.dia === day)
  return open.length ? open.map((s) => `${s.inicio} às ${s.fim}`).join(' e ') : 'fechado'
}

/** Sem dia citado, resume a semana juntando dias seguidos com o mesmo horário. */
export function hoursFact(base: Base, days: number[]): Fact {
  const shifts = base.negocio.expediente
  const fontes = ['Base do negócio › Expediente']
  if (days.length > 0) {
    const texto = days
      .map((d) => {
        const hours = hoursOfDay(shifts, d)
        const name = DAY_NAMES[d]!
        return hours === 'fechado' ? `Não abrimos ${d === 0 || d === 6 ? 'no' : 'na'} ${name}.` : `${capitalize(name)}: das ${hours}.`
      })
      .join('\n')
    return { texto, fontes }
  }

  const groups: { first: number; last: number; hours: string }[] = []
  for (const day of [1, 2, 3, 4, 5, 6, 0]) {
    const hours = hoursOfDay(shifts, day)
    const previous = groups.at(-1)
    if (previous && previous.hours === hours) previous.last = day
    else groups.push({ first: day, last: day, hours })
  }
  const texto = groups
    .map((g) => {
      const label =
        g.first === g.last
          ? capitalize(DAY_NAMES[g.first]!)
          : `${capitalize(DAY_NAMES[g.first]!)} a ${DAY_NAMES[g.last]!}`
      return `${label}: ${g.hours}`
    })
    .join('\n')
  return { texto, fontes }
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** Melhor pergunta frequente pelos termos cadastrados (o termo mais longo vence). */
export function findKnowledge(base: Base, normalized: string): KnowledgeItem | undefined {
  let best: { item: KnowledgeItem; score: number } | undefined
  for (const item of base.conhecimento) {
    const score = item.termos
      .map(normalize)
      .filter((term) => term && hasPhrase(normalized, term))
      .reduce((total, term) => total + term.length, 0)
    if (score > 0 && (!best || score > best.score)) best = { item, score }
  }
  return best?.item
}

export function knowledgeFact(item: KnowledgeItem): Fact {
  return { texto: item.resposta, fontes: [`Perguntas frequentes › ${item.topico}`] }
}
