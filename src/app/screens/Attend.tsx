import { useState } from 'react'
import { AgentPanel } from '../components/AgentPanel'
import { Chat } from '../components/Chat'
import { WeekAgenda } from '../components/WeekAgenda'
import { SCRIPT_IDS, SCRIPT_LABELS, scriptMessages, type ScriptId } from '../scripts'
import type { AdvanceResult, DemoStore } from '../store'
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

export function Attend({ store, scriptDelayMs }: { store: DemoStore; scriptDelayMs: number }) {
  const state = useDemo(store)
  const [tab, setTab] = useState<Tab>('conversa')
  const [notice, setNotice] = useState('')

  async function runScript(id: ScriptId) {
    setNotice('')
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
    setTab('conversa')
    setNotice(ADVANCE_NOTICES[store.advanceToEve()])
  }

  const panel = (id: Tab) => `${styles.panel} ${tab === id ? '' : styles.hiddenOnMobile}`

  return (
    <div className={styles.screen}>
      <h1 className="sr-only">Atendimento</h1>
      <div className={styles.toolbar}>
        <div className={styles.scripts} role="group" aria-label="Roteiros de conversa">
          <span className="muted small">Roteiros:</span>
          {SCRIPT_IDS.map((id) => (
            <button key={id} type="button" onClick={() => void runScript(id)}>
              {SCRIPT_LABELS[id]}
            </button>
          ))}
        </div>
        <button type="button" className={styles.advance} onClick={advance}>
          Avançar para a véspera
        </button>
      </div>
      <p role="status" className={notice ? styles.notice : 'sr-only'}>
        {notice}
      </p>

      <div className={styles.tabs} role="group" aria-label="Painéis">
        {TABS.map((t) => (
          <button key={t.id} type="button" aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <div className={styles.grid}>
        <div className={`${panel('conversa')} ${styles.chat}`}>
          <Chat store={store} state={state} />
        </div>
        <div className={`${panel('agenda')} ${styles.agenda}`}>
          <WeekAgenda state={state} now={store.now()} />
        </div>
        <div className={`${panel('agente')} ${styles.agent}`}>
          <AgentPanel turns={state.turnos} base={state.base} />
        </div>
      </div>
    </div>
  )
}
