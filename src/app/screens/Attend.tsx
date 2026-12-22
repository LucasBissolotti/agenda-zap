import { format } from 'date-fns'
import { ptBR } from 'date-fns/locale'
import { useState } from 'react'
import { holidayName } from '../../core/holidays'
import { toDayKey } from '../../core/time'
import { AgentPanel } from '../components/AgentPanel'
import { Chat } from '../components/Chat'
import { WeekAgenda } from '../components/WeekAgenda'
import { petPhoto, recepcao } from '../photos'
import { scriptMessages, type ScriptId } from '../scripts'
import type { AdvanceResult, DemoState, DemoStore } from '../store'
import { useDemo } from '../useDemo'
import styles from './Attend.module.css'

const TABS = [
  { id: 'conversa', label: 'Conversa' },
  { id: 'agenda', label: 'Agenda' },
  { id: 'agente', label: 'O que o atendente fez' },
] as const

type Tab = (typeof TABS)[number]['id']

const ADVANCE_NOTICES: Record<AdvanceResult, string> = {
  enviado: '',
  ja_enviado: 'O lembrete já foi enviado. Responda SIM ou NÃO na conversa.',
  sem_reserva: 'Não há reserva pendente desta cliente. Marque um horário primeiro (botão Marcar).',
}

/** O aviso vale só para a conversa como ela está: resposta nova ou conversa nova o tiram da tela. */
const momentOf = (state: DemoState) => `${state.conversa.id}:${state.mensagens.length}`

/** Quem a clínica espera hoje, um a um, para o dia caber na primeira dobra. */
function Today({ state, now }: { state: DemoState; now: Date }) {
  const key = toDayKey(now)
  const holiday = holidayName(key)
  const expected = state.agendamentos
    .filter((a) => a.status !== 'cancelado' && a.inicio.startsWith(key))
    .sort((a, b) => a.inicio.localeCompare(b.inicio))
  const count = expected.length

  return (
    <div className={styles.today}>
      <p className={styles.count}>
        {holiday
          ? `Feriado (${holiday}): clínica fechada`
          : count === 0
            ? 'Nenhum atendimento hoje'
            : `${count} ${count === 1 ? 'atendimento' : 'atendimentos'} hoje`}
      </p>
      {count > 0 && (
        <ul aria-label="Atendimentos de hoje">
          {expected.slice(0, 3).map((a) => (
            <li key={a.id}>
              <img src={petPhoto(a.pet)} alt="" width="36" height="36" />
              <span>
                <strong>{a.pet}</strong>
                {a.inicio.slice(11)}
              </span>
            </li>
          ))}
          {count > 3 && <li className={styles.more}>e mais {count - 3}</li>}
        </ul>
      )}
    </div>
  )
}

export function Attend({ store, scriptDelayMs }: { store: DemoStore; scriptDelayMs: number }) {
  const state = useDemo(store)
  const [tab, setTab] = useState<Tab>('conversa')
  const [notice, setNotice] = useState({ text: '', moment: '', press: 0, fromOtherTab: false })

  async function runScript(id: ScriptId) {
    setTab('conversa')
    store.newConversation()
    const born = store.generation()
    for (const message of scriptMessages(id, store.getState(), store.now())) {
      await new Promise((resolve) => setTimeout(resolve, scriptDelayMs))
      if (store.generation() !== born) return
      await store.send(message)
    }
  }

  function advance() {
    // Vindo de outra aba, a conversa ainda está escondida e não anuncia a nota ao leitor de tela.
    const fromOtherTab = tab !== 'conversa'
    setTab('conversa')
    const text = ADVANCE_NOTICES[store.advanceToEve()]
    const moment = momentOf(store.getState())
    setNotice((previous) => ({ text, moment, press: previous.press + 1, fromOtherTab }))
  }

  const panel = (id: Tab) => (tab === id ? '' : styles.hiddenOnMobile)

  const now = store.now()
  const noticeText = notice.moment === momentOf(state) ? notice.text : ''

  return (
    <div className={styles.screen}>
      <div className={styles.band}>
        <div className={styles.lead}>
          <h1>Atendimento</h1>
          <p>{format(now, "EEEE, dd/MM 'às' HH:mm", { locale: ptBR })}</p>
        </div>
        <Today state={state} now={now} />
        <button type="button" className={styles.advance} onClick={advance}>
          Avançar para a véspera
        </button>
        <img
          className={styles.photo}
          src={recepcao}
          alt="Três cães boxer sentados lado a lado, olhando para cima"
        />
      </div>

      <p role="status" className="sr-only">
        {notice.fromOtherTab && <span key={notice.press}>{noticeText}</span>}
      </p>

      <div className={styles.tabs} role="group" aria-label="Painéis">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <div className={styles.grid}>
        <div className={`${styles.chat} ${panel('conversa')}`}>
          <Chat
            store={store}
            state={state}
            notice={noticeText}
            noticeKey={notice.press}
            onScript={(id) => void runScript(id)}
          />
        </div>
        <div className={`${styles.agenda} ${panel('agenda')}`}>
          <WeekAgenda state={state} now={now} active={tab === 'agenda'} />
        </div>
        <div className={`${styles.agent} ${panel('agente')}`}>
          <AgentPanel turns={state.turnos} base={state.base} />
        </div>
      </div>
    </div>
  )
}
