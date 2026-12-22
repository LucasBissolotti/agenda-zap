/**
 * Todo o núcleo trabalha com o horário "de parede" do negócio, sem fuso:
 * um Date cujos campos locais representam a hora na clínica.
 */
import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'

export function toDayKey(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

export function toStamp(date: Date): string {
  return format(date, "yyyy-MM-dd'T'HH:mm")
}

export function parseStamp(stamp: string): Date {
  const [day = '', time = '00:00'] = stamp.split('T')
  const [y = 1970, m = 1, d = 1] = day.split('-').map(Number)
  const [h = 0, min = 0] = time.split(':').map(Number)
  return new Date(y, m - 1, d, h, min)
}

export function toMinutes(time: string): number {
  const [h = 0, m = 0] = time.split(':').map(Number)
  return h * 60 + m
}

export function fromMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

/** "segunda-feira, 09/03" */
export function formatDay(dayKey: string): string {
  return format(parseStamp(dayKey), 'EEEE, dd/MM', { locale: ptBR })
}

/** "segunda-feira, 09/03 às 14:00" */
export function formatStamp(stamp: string): string {
  return `${formatDay(stamp.slice(0, 10))} às ${stamp.slice(11, 16)}`
}

/** Converte um instante real para o horário de parede no fuso do negócio. */
export function wallClock(instant: Date, timeZone: string): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(instant)
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value ?? '0')
  return new Date(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'))
}
