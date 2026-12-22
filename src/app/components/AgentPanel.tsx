import type { Interpretation } from '../../core/interpreter'
import { formatDay } from '../../core/time'
import type { Base } from '../../core/types'
import type { TurnLog } from '../store'
import styles from './AgentPanel.module.css'

function fieldList(interp: Interpretation, base: Base): [string, string][] {
  const { campos } = interp
  const name = (id: string) => base.servicos.find((s) => s.id === id)?.nome ?? id
  const list: [string, string][] = []
  if (campos.servicoId) list.push(['serviço', name(campos.servicoId)])
  if (campos.opcoesServico) list.push(['serviços possíveis', campos.opcoesServico.map(name).join(', ')])
  if (campos.data) list.push(['data', formatDay(campos.data)])
  if (campos.hora) list.push(['hora', campos.hora])
  if (campos.periodo) list.push(['período', campos.periodo === 'manha' ? 'manhã' : 'tarde'])
  if (campos.pet) list.push(['pet', campos.pet])
  if (campos.profissionalId) {
    const pro = base.profissionais.find((p) => p.id === campos.profissionalId)
    list.push(['profissional', pro?.nome ?? campos.profissionalId])
  }
  if (interp.dataExcluida) list.push(['data descartada', formatDay(interp.dataExcluida)])
  if (interp.escolha) list.push(['opção escolhida', String(interp.escolha)])
  if (interp.afirmacao) list.push(['resposta', 'sim'])
  if (interp.negacao) list.push(['resposta', 'não'])
  if (interp.dataAmbigua) list.push(['data ambígua', interp.dataAmbigua.motivo])
  return list
}

function Turn({ turn, base }: { turn: TurnLog; base: Base }) {
  const interp = turn.interpretacao
  const fields = interp ? fieldList(interp, base) : []
  return (
    <div className={styles.turn}>
      <p className={styles.said}>“{turn.texto}”</p>
      {interp && (
        <p>
          <span className="badge">
            intenção: {interp.intencao ?? (interp.compreendido ? 'continuação' : 'não entendida')}
          </span>
        </p>
      )}
      {fields.length > 0 && (
        <dl className={styles.fields}>
          {fields.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {turn.chamadas.length === 0 && <p className="muted small">Nenhuma ferramenta chamada.</p>}
      {turn.chamadas.map((call, i) => (
        <details key={i} className={styles.tool}>
          <summary>
            ferramenta <code>{call.nome}</code>
          </summary>
          <pre tabIndex={0}>{JSON.stringify({ entrada: call.entrada, saida: call.saida }, null, 2)}</pre>
        </details>
      ))}
      {turn.webhook && (
        <details className={styles.tool}>
          <summary>webhook recebido (formato Cloud API)</summary>
          <pre tabIndex={0}>{JSON.stringify(turn.webhook, null, 2)}</pre>
        </details>
      )}
    </div>
  )
}

export function AgentPanel({ turns, base }: { turns: TurnLog[]; base: Base }) {
  const [latest, ...older] = [...turns].reverse()
  return (
    <section className={`card ${styles.panel}`} aria-labelledby="agent-title">
      <header className={styles.header}>
        <h2 id="agent-title">O que o atendente fez</h2>
        <p className="muted small">intenção, campos, ferramentas e JSON de cada mensagem</p>
      </header>
      <div className={styles.body} tabIndex={0} role="region" aria-label="Registro do atendente">
        {!latest && (
          <p className="empty">
            Envie uma mensagem ou escolha um roteiro para ver o que o atendente entendeu e fez.
          </p>
        )}
        {latest && <Turn turn={latest} base={base} />}
        {older.length > 0 && (
          <details>
            <summary className={styles.older}>Mensagens anteriores ({older.length})</summary>
            {older.map((turn) => (
              <Turn key={turn.id} turn={turn} base={base} />
            ))}
          </details>
        )}
      </div>
    </section>
  )
}
