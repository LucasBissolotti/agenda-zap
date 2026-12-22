/** Posição dos atendimentos no livro de horários: quem se sobrepõe divide a coluna em faixas. */
export const PX_PER_MIN = 1.4
/** Altura mínima de um bloco: cabem a foto do pet, o nome e a hora mesmo no serviço mais curto. */
export const MIN_PX = 36
/** Largura mínima de cada faixa; dia com horários lado a lado fica mais largo em vez de espremer. */
export const LANE_PX = 86

export interface Span<T> {
  item: T
  /** Minutos desde a meia-noite. */
  start: number
  end: number
}

export interface Placed<T> extends Span<T> {
  lane: number
  lanes: number
}

export function layoutDay<T>(spans: Span<T>[]): Placed<T>[] {
  const minimum = (MIN_PX + 2) / PX_PER_MIN
  const visualEnd = (s: Span<T>) => Math.max(s.end, s.start + minimum)
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end)
  const placed: Placed<T>[] = []
  let cluster: Placed<T>[] = []
  let laneEnds: number[] = []

  function close() {
    for (const entry of cluster) entry.lanes = laneEnds.length
    placed.push(...cluster)
    cluster = []
    laneEnds = []
  }

  for (const span of sorted) {
    if (cluster.length > 0 && span.start >= Math.max(...laneEnds)) close()
    let lane = laneEnds.findIndex((end) => end <= span.start)
    if (lane < 0) lane = laneEnds.length
    laneEnds[lane] = visualEnd(span)
    cluster.push({ ...span, lane, lanes: 1 })
  }
  close()
  return placed
}
