/** Abreviações comuns em mensagens de celular. */
const ABBREVIATIONS: Record<string, string> = {
  vc: 'voce',
  vcs: 'voces',
  q: 'que',
  n: 'nao',
  pq: 'porque',
  qto: 'quanto',
  qdo: 'quando',
  qts: 'quantos',
  qtas: 'quantas',
  pfv: 'por favor',
  pfvr: 'por favor',
  msm: 'mesmo',
  mto: 'muito',
  mt: 'muito',
  ta: 'esta',
  p: 'para',
  pra: 'para',
  pro: 'para o',
  hj: 'hoje',
  oii: 'oi',
  obg: 'obrigado',
  blz: 'beleza',
  td: 'tudo',
  tb: 'tambem',
  tbm: 'tambem',
}

/** "(00) 90000-0001": DDD 00 não existe, o número é de mentira de propósito. */
export function formatPhone(phone: string): string {
  return `(${phone.slice(2, 4)}) ${phone.slice(4, 9)}-${phone.slice(9)}`
}

export function stripAccents(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

/**
 * Minúsculas, sem acento e sem pontuação (preserva ":" , "/" e "-" para datas e horas),
 * com letras repetidas reduzidas e abreviações expandidas.
 */
export function normalize(text: string): string {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9:/-]+/g, ' ')
    .replace(/([a-z])\1{2,}/g, '$1')
    .split(' ')
    .filter(Boolean)
    .map((token) => ABBREVIATIONS[token] ?? token)
    .join(' ')
}

/** Verifica se a expressão aparece como palavra(s) inteira(s) no texto normalizado. */
export function hasPhrase(normalized: string, phrase: string): boolean {
  return ` ${normalized} `.includes(` ${phrase} `)
}
