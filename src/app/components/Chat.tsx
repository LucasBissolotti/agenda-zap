import { useEffect, useRef, useState, type FormEvent } from 'react'
import { formatPhone } from '../../core/text'
import type { DemoState, DemoStore } from '../store'
import styles from './Chat.module.css'

const HANDOFF_TITLES = {
  pedido: 'Conversa passada para uma pessoa (a pedido do cliente)',
  urgencia: 'Conversa passada para uma pessoa (urgência)',
  falhas: 'Conversa passada para uma pessoa (duas falhas seguidas)',
}

function handoffSummary(state: DemoState): string {
  for (const turn of [...state.turnos].reverse()) {
    const call = turn.chamadas.find((c) => c.nome === 'passar_para_atendente')
    if (call) return (call.saida as { resumo: string }).resumo
  }
  return ''
}

export function Chat({ store, state }: { store: DemoStore; state: DemoState }) {
  const [text, setText] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const { conversa, mensagens } = state

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [mensagens.length, conversa.emAtendimentoHumano])

  function submit(event: FormEvent) {
    event.preventDefault()
    const value = text.trim()
    if (!value) return
    setText('')
    void store.send(value)
  }

  return (
    <section className={`card ${styles.chat}`} aria-labelledby="chat-title">
      <header className={styles.header}>
        <div>
          <h2 id="chat-title">Conversa simulada</h2>
          <p className="muted small">
            {conversa.cliente} · {formatPhone(conversa.telefone)}
          </p>
        </div>
        <button type="button" onClick={() => store.newConversation()}>
          Nova conversa
        </button>
      </header>

      <div ref={log} className={styles.log} role="log" aria-label="Mensagens" tabIndex={0}>
        {mensagens.length === 0 && (
          <p className="empty">
            Nenhuma mensagem ainda. Escolha um roteiro ou escreva como se fosse o cliente, por
            exemplo: <em>“quanto custa a consulta?”</em>
          </p>
        )}
        {mensagens.map((m) => (
          <div
            key={m.id}
            className={`${styles.message} ${m.autor === 'cliente' ? styles.customer : styles.bot}`}
          >
            <span className="sr-only">{m.autor === 'cliente' ? 'Cliente:' : 'Atendente:'}</span>
            <p>{m.texto}</p>
            {m.fontes && <p className={styles.source}>Fonte: {m.fontes.join('; ')}</p>}
          </div>
        ))}
        {conversa.emAtendimentoHumano && conversa.motivoPassagem && (
          <div className={styles.handoff} role="alert">
            <strong>{HANDOFF_TITLES[conversa.motivoPassagem]}</strong>
            <p className="small">O atendente automático não responde mais nesta conversa.</p>
            <h3>Resumo para a equipe</h3>
            <p className={styles.summary}>{handoffSummary(state)}</p>
          </div>
        )}
      </div>

      {conversa.etapa === 'confirmando_lembrete' && (
        <div className={styles.quick} role="group" aria-label="Resposta ao lembrete">
          <button type="button" onClick={() => void store.send('sim')}>
            Responder SIM
          </button>
          <button type="button" onClick={() => void store.send('não')}>
            Responder NÃO
          </button>
          <button type="button" onClick={() => store.releaseUnconfirmed()}>
            Sem resposta: liberar horário
          </button>
        </div>
      )}

      <form className={styles.form} onSubmit={submit}>
        <label className="sr-only" htmlFor="chat-input">
          Mensagem do cliente
        </label>
        <input
          id="chat-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Escreva como o cliente..."
          autoComplete="off"
          maxLength={1000}
        />
        <button type="submit" className="primary">
          Enviar
        </button>
      </form>
    </section>
  )
}
