import { addDays, format, startOfDay } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { holidayName } from '../../core/holidays'
import { parseStamp, toDayKey, toMinutes, toStamp } from '../../core/time'
import type { Appointment } from '../../core/types'
import { petPhoto } from '../photos'
import type { DemoState } from '../store'
import { AppointmentDialog } from './AppointmentDialog'
import { LANE_PX, layoutDay, MIN_PX, PX_PER_MIN } from './dayLayout'
import styles from './WeekAgenda.module.css'

const PRO_CLASSES = [styles.pro0, styles.pro1, styles.pro2]

/** Régua à esquerda e dia sem atendimentos, em pixels; servem para saber se o livro cabe. */
const RULER_PX = 46
const EMPTY_DAY_PX = 72
/** Abaixo disto o livro vira lista (mesmo corte da consulta de contêiner no CSS). */
const LIST_BELOW_PX = 640

function mondayOf(date: Date): Date {
  return addDays(startOfDay(date), -((date.getDay() + 6) % 7))
}

/** No domingo (ou sábado à noite) a semana útil já é a próxima. */
function defaultWeek(now: Date): Date {
  const shifted = now.getDay() === 0 || (now.getDay() === 6 && now.getHours() >= 14)
  return mondayOf(shifted ? addDays(now, 2) : now)
}

const minutesOf = (stamp: string) => toMinutes(stamp.slice(11))

export function WeekAgenda({
  state,
  now,
  active = false,
}: {
  state: DemoState
  now: Date
  /** Na tela estreita, a aba da agenda está aberta. */
  active?: boolean
}) {
  const { base, agendamentos, destaqueId, conversa } = state
  const highlighted = agendamentos.find((a) => a.id === destaqueId)
  const focusKey = highlighted
    ? toDayKey(mondayOf(parseStamp(highlighted.inicio)))
    : toDayKey(defaultWeek(now))
  const [weekKey, setWeekKey] = useState(focusKey)
  const [openId, setOpenId] = useState<string | null>(null)
  const [showEarlier, setShowEarlier] = useState(false)
  const [width, setWidth] = useState(0)
  const book = useRef<HTMLDivElement>(null)

  // Uma mudança na agenda leva a visão até a semana dela.
  useEffect(() => setWeekKey(focusKey), [focusKey, destaqueId])

  useEffect(() => {
    const box = book.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => setWidth(box.clientWidth))
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  const monday = parseStamp(weekKey)
  const opensSunday = base.negocio.expediente.some((s) => s.dia === 0)
  const days = Array.from({ length: opensSunday ? 7 : 6 }, (_, i) => addDays(monday, i))
  const today = toDayKey(now)
  const nowStamp = toStamp(now)
  const minute = now.getHours() * 60 + now.getMinutes()
  const move = (amount: number) => setWeekKey(toDayKey(addDays(monday, amount)))
  // Só a semana corrente tem dias "anteriores" a recolher na lista do celular.
  const todayIndex = days.findIndex((d) => toDayKey(d) === today)
  const earlier = Math.max(0, todayIndex)

  const byDay = days.map((day) => {
    const key = toDayKey(day)
    return agendamentos
      .filter((a) => a.status !== 'cancelado' && a.inicio.startsWith(key))
      .sort((a, b) => a.inicio.localeCompare(b.inicio))
  })

  // A régua vai do primeiro horário aberto ao último, sem esconder nada marcado fora disso.
  const starts = [
    ...base.negocio.expediente.map((s) => toMinutes(s.inicio)),
    ...byDay.flat().map((a) => minutesOf(a.inicio)),
  ]
  const ends = [
    ...base.negocio.expediente.map((s) => toMinutes(s.fim)),
    ...byDay.flat().map((a) => minutesOf(a.fim)),
  ]
  const open = Math.floor(Math.min(8 * 60, ...starts) / 60) * 60
  const close = Math.ceil(Math.max(12 * 60, ...ends) / 60) * 60
  const hours = Array.from({ length: (close - open) / 60 + 1 }, (_, i) => open / 60 + i)
  const px = (minutes: number) => Math.round((minutes - open) * PX_PER_MIN)
  const showsClock = todayIndex >= 0 && minute >= open && minute <= close

  const laid = byDay.map((items) =>
    layoutDay(items.map((a) => ({ item: a, start: minutesOf(a.inicio), end: minutesOf(a.fim) }))),
  )
  const lanes = laid.map((list) => Math.max(0, ...list.map((entry) => entry.lanes)))
  // Dia com horários lado a lado ganha uma coluna mais larga; dia vazio, mais estreita.
  const columns = lanes
    .map((n) =>
      n === 0 ? `minmax(${EMPTY_DAY_PX}px, 0.6fr)` : `minmax(${n * LANE_PX}px, ${1 + 0.7 * (n - 1)}fr)`,
    )
    .join(' ')
  const needed = lanes.reduce((sum, n) => sum + (n === 0 ? EMPTY_DAY_PX : n * LANE_PX), RULER_PX)
  const scrollsSideways = width >= LIST_BELOW_PX && needed > width

  // Leva a vista até a reserva mexida por último, sem mexer em nada se ela já aparece.
  const reveal = (position: ScrollLogicalPosition) =>
    book.current
      ?.querySelector(`[data-appointment="${destaqueId}"]`)
      ?.scrollIntoView?.({ block: position, inline: 'nearest' })
  const highlightKey = highlighted ? `${highlighted.id}@${highlighted.inicio}` : ''
  const revealed = useRef(highlightKey)

  useEffect(() => {
    if (revealed.current === highlightKey) return
    // A semana certa pode ainda não estar na tela: tenta de novo quando ela mudar.
    if (highlightKey && weekKey !== focusKey) return
    revealed.current = highlightKey
    if (highlightKey) reveal('nearest')
  })

  const wasActive = useRef(active)
  useEffect(() => {
    if (active && !wasActive.current && highlightKey) reveal('center')
    wasActive.current = active
  })

  function block(a: Appointment, lane: number, total: number) {
    const pro = base.profissionais.findIndex((p) => p.id === a.profissionalId)
    const proName = base.profissionais[pro]?.nome
    const service = base.servicos.find((s) => s.id === a.servicoId)?.nome
    const mine = a.telefone === conversa.telefone
    const start = a.inicio.slice(11)
    const end = a.fim.slice(11)
    const height = Math.max(MIN_PX, Math.round((minutesOf(a.fim) - minutesOf(a.inicio)) * PX_PER_MIN) - 2)
    const style = {
      '--top': `${px(minutesOf(a.inicio))}px`,
      '--height': `${height}px`,
      '--lane': lane,
      '--lanes': total,
    } as CSSProperties
    return (
      <li
        key={a.id}
        style={style}
        data-appointment={a.id}
        className={[
          styles.item,
          PRO_CLASSES[Math.max(pro, 0) % 3],
          a.status === 'pendente' ? styles.pending : '',
          mine ? styles.mine : '',
          a.id === destaqueId ? styles.highlight : '',
          a.fim <= nowStamp ? styles.past : '',
        ].join(' ')}
      >
        <button
          type="button"
          className={styles.entry}
          aria-haspopup="dialog"
          title={`${start} a ${end}, ${a.pet}, ${service}, ${proName}${a.status === 'pendente' ? ', a confirmar' : ''}`}
          onClick={() => setOpenId(a.id)}
        >
          <img src={petPhoto(a.pet)} alt="" width="56" height="56" />
          <span className={styles.pet}>{a.pet}</span>{' '}
          <span className={styles.time}>
            {start}
            <span className={styles.until}>–{end}</span>
            {/* Em bloco largo, o nome do profissional aparece junto da hora. */}
            <span className={styles.short} aria-hidden="true">
              {' '}
              {proName?.replace(/^Dra?\. /, '')}
            </span>
          </span>{' '}
          <span className={styles.service}>{service}</span>{' '}
          <span className={styles.who}>
            {a.cliente.split(' ')[0]} · {proName}
          </span>
          {(a.status === 'pendente' || mine) && (
            <span className={styles.flags}>
              {a.status === 'pendente' && <span className="badge warn">a confirmar</span>}
              {mine && <span className={`badge ${styles.ours}`}>desta conversa</span>}
            </span>
          )}
        </button>
      </li>
    )
  }

  return (
    <section className={styles.agenda} aria-labelledby="agenda-title">
      <header className={styles.header}>
        <div className={styles.title}>
          <h2 id="agenda-title">Agenda da semana</h2>
          <p>
            {format(monday, "d 'de' MMM", { locale: ptBR })} a{' '}
            {format(days.at(-1)!, "d 'de' MMM", { locale: ptBR })}
          </p>
        </div>
        <div className={styles.nav}>
          <button type="button" onClick={() => move(-7)} aria-label="Semana anterior">
            Anterior
          </button>
          <button type="button" onClick={() => setWeekKey(toDayKey(defaultWeek(now)))}>
            Hoje
          </button>
          <button type="button" onClick={() => move(7)} aria-label="Próxima semana">
            Próxima
          </button>
        </div>
        <ul className={styles.legend} aria-label="Profissionais">
          {base.profissionais.map((p, i) => (
            <li key={p.id} className={PRO_CLASSES[i % 3]}>
              {p.nome}
            </li>
          ))}
        </ul>
        <p className={styles.key}>
          <span className={styles.keyPending}>a confirmar</span>
          <span className={styles.keyMine}>desta conversa</span>
        </p>
      </header>

      {scrollsSideways && (
        <p className={styles.sideways}>
          Há horários lado a lado: role o livro para o lado para ver a semana inteira.
        </p>
      )}
      {earlier > 0 && (
        <button
          type="button"
          className={styles.earlierToggle}
          aria-expanded={showEarlier}
          onClick={() => setShowEarlier(!showEarlier)}
        >
          {showEarlier ? 'Ocultar dias anteriores' : `Ver dias anteriores (${earlier})`}
        </button>
      )}

      <div
        ref={book}
        className={`${styles.days} ${scrollsSideways ? styles.sidewaysBook : ''}`}
        tabIndex={0}
        role="region"
        aria-label="Horários da semana"
        style={
          {
            '--columns': columns,
            '--length': `${px(close)}px`,
            '--hour': `${60 * PX_PER_MIN}px`,
          } as CSSProperties
        }
      >
        <div className={styles.ruler} aria-hidden="true">
          <span className={styles.corner} />
          <div className={styles.marks}>
            {hours.map((h) => {
              // A hora cheia cede o lugar ao relógio quando os dois se encostam.
              const hidden = showsClock && Math.abs(h * 60 - minute) < 13
              return (
                <span key={h} style={{ top: px(h * 60), visibility: hidden ? 'hidden' : undefined }}>
                  {String(h).padStart(2, '0')}:00
                </span>
              )
            })}
            {showsClock && (
              <span className={styles.clock} style={{ top: px(minute) }}>
                {nowStamp.slice(11)}
              </span>
            )}
          </div>
        </div>
        {days.map((day, d) => {
          const key = toDayKey(day)
          const holiday = holidayName(key)
          const shift = base.negocio.expediente.find((s) => s.dia === day.getDay())
          return (
            <div
              key={key}
              className={[
                styles.day,
                key === today ? styles.today : '',
                d < earlier && !showEarlier ? styles.earlier : '',
              ].join(' ')}
            >
              <h3>
                <span>{format(day, 'EEE', { locale: ptBR })}</span>{' '}
                <span className={styles.date}>{format(day, 'dd/MM')}</span>
              </h3>
              {holiday && (
                <p className={styles.holiday}>
                  <strong>Feriado</strong> {holiday}: fechado
                </p>
              )}
              {!holiday && laid[d]!.length === 0 && (
                <p className={styles.free}>sem horários marcados</p>
              )}
              <div className={styles.body}>
                {!holiday && shift && toMinutes(shift.fim) < close && (
                  <span
                    className={styles.closed}
                    style={{ top: px(toMinutes(shift.fim)), bottom: 0 }}
                    aria-hidden="true"
                  />
                )}
                {!holiday && shift && toMinutes(shift.inicio) > open && (
                  <span
                    className={styles.closed}
                    style={{ top: 0, height: px(toMinutes(shift.inicio)) }}
                    aria-hidden="true"
                  />
                )}
                <ul>{laid[d]!.map((e) => block(e.item, e.lane, e.lanes))}</ul>
              </div>
            </div>
          )
        })}
      </div>

      <AppointmentDialog
        appointment={agendamentos.find((a) => a.id === openId && a.status !== 'cancelado')}
        base={base}
        mine={agendamentos.find((a) => a.id === openId)?.telefone === conversa.telefone}
        onClose={() => setOpenId(null)}
      />
    </section>
  )
}
