import { addDays, format, startOfDay } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useEffect, useState } from 'react'
import { holidayName } from '../../core/holidays'
import { parseStamp, toDayKey, toStamp } from '../../core/time'
import type { DemoState } from '../store'
import styles from './WeekAgenda.module.css'

const PRO_CLASSES = [styles.pro0, styles.pro1, styles.pro2]

function mondayOf(date: Date): Date {
  return addDays(startOfDay(date), -((date.getDay() + 6) % 7))
}

/** No domingo (ou sábado à noite) a semana útil já é a próxima. */
function defaultWeek(now: Date): Date {
  const shifted = now.getDay() === 0 || (now.getDay() === 6 && now.getHours() >= 14)
  return mondayOf(shifted ? addDays(now, 2) : now)
}

export function WeekAgenda({ state, now }: { state: DemoState; now: Date }) {
  const { base, agendamentos, destaqueId, conversa } = state
  const highlighted = agendamentos.find((a) => a.id === destaqueId)
  const focusKey = highlighted
    ? toDayKey(mondayOf(parseStamp(highlighted.inicio)))
    : toDayKey(defaultWeek(now))
  const [weekKey, setWeekKey] = useState(focusKey)

  // Uma mudança na agenda leva a visão até a semana dela.
  useEffect(() => setWeekKey(focusKey), [focusKey, destaqueId])

  const monday = parseStamp(weekKey)
  const opensSunday = base.negocio.expediente.some((s) => s.dia === 0)
  const days = Array.from({ length: opensSunday ? 7 : 6 }, (_, i) => addDays(monday, i))
  const today = toDayKey(now)
  const nowStamp = toStamp(now)
  const move = (amount: number) => setWeekKey(toDayKey(addDays(monday, amount)))

  return (
    <section className={`card ${styles.agenda}`} aria-labelledby="agenda-title">
      <header className={styles.header}>
        <div>
          <h2 id="agenda-title">Agenda da semana</h2>
          <p className="muted small">
            {format(monday, "d 'de' MMM", { locale: ptBR })} a{' '}
            {format(days.at(-1)!, "d 'de' MMM", { locale: ptBR })} · agora na demo:{' '}
            {format(now, 'EEE dd/MM HH:mm', { locale: ptBR })}
          </p>
        </div>
        <ul className={styles.legend} aria-label="Profissionais">
          {base.profissionais.map((p, i) => (
            <li key={p.id} className={PRO_CLASSES[i % 3]}>
              {p.nome}
            </li>
          ))}
        </ul>
        <div className={styles.nav}>
          <button type="button" onClick={() => move(-7)} aria-label="Semana anterior">
            ‹
          </button>
          <button type="button" onClick={() => setWeekKey(toDayKey(defaultWeek(now)))}>
            Hoje
          </button>
          <button type="button" onClick={() => move(7)} aria-label="Próxima semana">
            ›
          </button>
        </div>
      </header>

      <div className={styles.days} tabIndex={0} role="region" aria-label="Horários da semana">
        {days.map((day) => {
          const key = toDayKey(day)
          const holiday = holidayName(key)
          const items = agendamentos
            .filter((a) => a.status !== 'cancelado' && a.inicio.startsWith(key))
            .sort((a, b) => a.inicio.localeCompare(b.inicio))
          return (
            <div key={key} className={`${styles.day} ${key === today ? styles.today : ''}`}>
              <h3>{format(day, 'EEE dd/MM', { locale: ptBR })}</h3>
              {holiday && (
                <p className={styles.holiday}>
                  <strong>Feriado</strong> {holiday}: fechado
                </p>
              )}
              {!holiday && items.length === 0 && <p className={styles.free}>sem horários marcados</p>}
              <ul>
                {items.map((a) => {
                  const pro = base.profissionais.findIndex((p) => p.id === a.profissionalId)
                  const service = base.servicos.find((s) => s.id === a.servicoId)?.nome
                  return (
                    <li
                      key={a.id}
                      className={[
                        styles.item,
                        PRO_CLASSES[Math.max(pro, 0) % 3],
                        a.status === 'pendente' ? styles.pending : '',
                        a.id === destaqueId ? styles.highlight : '',
                        a.fim <= nowStamp ? styles.past : '',
                      ].join(' ')}
                    >
                      <span className={styles.time}>
                        {a.inicio.slice(11)}–{a.fim.slice(11)}
                      </span>
                      <span>{service}</span>
                      <span className="muted">
                        {a.pet} · {a.cliente.split(' ')[0]}
                      </span>
                      <span className={styles.flags}>
                        {a.status === 'pendente' && <span className="badge warn">pendente</span>}
                        {a.telefone === conversa.telefone && <span className="badge">desta conversa</span>}
                      </span>
                    </li>
                  )
                })}
              </ul>
            </div>
          )
        })}
      </div>
    </section>
  )
}
