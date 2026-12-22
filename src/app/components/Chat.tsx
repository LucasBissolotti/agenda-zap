import { useEffect, useRef, useState, type FormEvent } from 'react'
import { formatPhone } from '../../core/text'
import type { Message } from '../../core/types'
import { banho, boasVindas } from '../photos'
import { SCRIPT_IDS, SCRIPT_LABELS, type ScriptId } from '../scripts'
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

/** O caminho da fonte sai escrito com vírgulas, sem o sinal usado como seta. */
const readable = (source: string) => source.replaceAll(' › ', ', ')

/** Horário da demonstração. A mensagem do cliente usa o da resposta que veio logo depois. */
function timeOf(messages: Message[], index: number): string {
  const stamp = messages.slice(index, index + 2).find((m) => m.em.includes('T'))?.em
  return stamp ? stamp.slice(11, 16) : ''
}

export function Chat({
  store,
  state,
  notice,
  noticeKey,
  onScript,
}: {
  store: DemoStore
  state: DemoState
  /** Aviso do próprio aplicativo, mostrado dentro da conversa para não empurrar a tela. */
  notice: string
  /** Muda a cada aviso, mesmo repetido, para ele voltar à vista. */
  noticeKey: number
  onScript: (id: ScriptId) => void
}) {
  const [text, setText] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const { conversa, mensagens } = state

  // Com mensagens, a conversa acompanha a última; vazia, começa do alto para a foto não sumir.
  useEffect(() => {
    if (log.current) log.current.scrollTop = mensagens.length > 0 ? log.current.scrollHeight : 0
  }, [mensagens.length, conversa.emAtendimentoHumano, notice, noticeKey])

  // Quem está no fim da conversa continua no fim quando a caixa encolhe (aviso, janela menor).
  useEffect(() => {
    const box = log.current
    if (!box || typeof ResizeObserver === 'undefined') return
    let height = box.clientHeight
    const observer = new ResizeObserver(() => {
      const atEnd = box.scrollHeight - box.scrollTop - height < 4
      height = box.clientHeight
      if (atEnd && !box.querySelector('figure')) box.scrollTop = box.scrollHeight
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [])

  function submit(event: FormEvent) {
    event.preventDefault()
    const value = text.trim()
    if (!value) return
    setText('')
    void store.send(value)
  }

  return (
    <section className={styles.phone} aria-labelledby="chat-title">
      <header className={styles.header}>
        <img
          src={banho}
          alt="Cachorro caramelo molhado no banho"
          className={styles.avatar}
          width="44"
          height="44"
        />
        <div className={styles.identity}>
          <h2 id="chat-title">Conversa simulada</h2>
          <p className={styles.customerLine}>
            <span>{conversa.cliente}</span> <span>{formatPhone(conversa.telefone)}</span>
          </p>
        </div>
        <button type="button" className={styles.fresh} onClick={() => store.newConversation()}>
          Nova conversa
        </button>
      </header>

      <div ref={log} className={styles.log} role="log" aria-label="Mensagens" tabIndex={0}>
        {mensagens.length === 0 && !notice && (
          <figure className={styles.welcome}>
            <img src={boasVindas} alt="Filhote de cocker dourado deitado em uma almofada" />
            <figcaption>
              <strong>Nenhuma mensagem ainda.</strong> Escreva como se fosse a cliente, por exemplo{' '}
              <em>“quanto custa a consulta?”</em>, ou toque em uma sugestão abaixo.
            </figcaption>
          </figure>
        )}
        {mensagens.map((m, i) => (
          <div
            key={m.id}
            className={`${styles.message} ${m.autor === 'cliente' ? styles.customer : styles.bot}`}
          >
            <span className="sr-only">{m.autor === 'cliente' ? 'Cliente:' : 'Atendente:'}</span>
            <p>{m.texto}</p>
            {m.fontes && <p className={styles.source}>Fonte: {m.fontes.map(readable).join('; ')}</p>}
            {timeOf(mensagens, i) && <p className={styles.when}>{timeOf(mensagens, i)}</p>}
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
        {notice && (
          <p key={noticeKey} className={styles.system}>
            {notice}
          </p>
        )}
      </div>

      <div className={styles.dock}>
        {conversa.etapa === 'confirmando_lembrete' && (
          <div className={styles.quick} role="group" aria-label="Resposta ao lembrete">
            <button type="button" className="primary" onClick={() => void store.send('sim')}>
              <span className={styles.longLabel}>Responder </span>SIM
            </button>
            <button type="button" onClick={() => void store.send('não')}>
              <span className={styles.longLabel}>Responder </span>NÃO
            </button>
            <button
              type="button"
              aria-label="Sem resposta: liberar horário"
              onClick={() => store.releaseUnconfirmed()}
            >
              Sem resposta<span className={styles.longLabel}>: liberar horário</span>
            </button>
          </div>
        )}
        <div className={styles.suggestions} role="group" aria-label="Roteiros de conversa">
          {SCRIPT_IDS.map((id) => (
            <button key={id} type="button" onClick={() => onScript(id)}>
              {SCRIPT_LABELS[id]}
            </button>
          ))}
        </div>
        <form className={styles.form} onSubmit={submit}>
          <label className="sr-only" htmlFor="chat-input">
            Mensagem do cliente
          </label>
          <input
            id="chat-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Escreva aqui..."
            autoComplete="off"
            maxLength={1000}
          />
          <button type="submit" className="primary">
            Enviar
          </button>
        </form>
      </div>
    </section>
  )
}
