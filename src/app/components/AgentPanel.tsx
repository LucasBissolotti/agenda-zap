import type { Interpretation } from '../../core/interpreter'
import { formatDay } from '../../core/time'
import type { Base } from '../../core/types'
import { INTENT_LABELS } from '../labels'
import type { TurnLog } from '../store'
import styles from './AgentPanel.module.css'

/** Nome em português de cada ferramenta; o nome técnico continua ao lado. */
const TOOL_LABELS: Record<string, string> = {
  consultar_base: 'Consultou a base',
  buscar_reserva: 'Procurou a reserva',
  verificar_horario: 'Conferiu o horário',
  verificar_pet: 'Conferiu a agenda do pet',
  ignorar_mensagem_repetida: 'Ignorou mensagem repetida',
  buscar_horarios: 'Procurou horários livres',
  criar_agendamento: 'Criou a reserva',
  remarcar_agendamento: 'Remarcou a reserva',
  cancelar_agendamento: 'Cancelou a reserva',
  confirmar_agendamento: 'Confirmou a reserva',
  passar_para_atendente: 'Passou para uma pessoa',
  enviar_lembrete: 'Enviou o lembrete',
  liberar_horario: 'Liberou o horário',
}

/** Na tela, o caminho das fontes sai com vírgulas em vez do sinal usado como seta. */
const asJson = (value: unknown) =>
  JSON.stringify(
    value,
    (_, v: unknown) => (typeof v === 'string' ? v.replaceAll(' › ', ', ') : v),
    2,
  )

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
      <div className={styles.columns}>
        {interp && (
          <div className={styles.understood}>
            <h3>Entendeu</h3>
            <p className={styles.intent}>
              intenção:{' '}
              {interp.intencao
                ? INTENT_LABELS[interp.intencao]
                : interp.compreendido
                  ? 'continuação'
                  : 'não entendida'}
            </p>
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
          </div>
        )}
        <div className={styles.did}>
          <h3>Fez</h3>
          {turn.chamadas.length === 0 && <p className="muted small">Nenhuma ferramenta chamada.</p>}
          <ol>
            {turn.chamadas.map((call, i) => (
              <li key={i}>
                <details className={styles.tool}>
                  <summary>
                    <span>
                      {TOOL_LABELS[call.nome] && <strong>{TOOL_LABELS[call.nome]} </strong>}
                      <code>{call.nome}</code>
                    </span>
                  </summary>
                  <pre tabIndex={0}>
                    {asJson({ entrada: call.entrada, saida: call.saida })}
                  </pre>
                </details>
              </li>
            ))}
          </ol>
          {turn.webhook && (
            <details className={`${styles.tool} ${styles.webhook}`}>
              <summary>webhook recebido (formato Cloud API)</summary>
              <pre tabIndex={0}>{asJson(turn.webhook)}</pre>
            </details>
          )}
        </div>
      </div>
    </div>
  )
}

export function AgentPanel({ turns, base }: { turns: TurnLog[]; base: Base }) {
  const [latest, ...older] = [...turns].reverse()
  return (
    <section className={styles.panel} aria-labelledby="agent-title">
      <header className={styles.header}>
        <h2 id="agent-title">O que o atendente fez</h2>
        <p className="muted small">o que ele leu e o que chamou em cada mensagem</p>
      </header>
      <div className={styles.body} tabIndex={0} role="region" aria-label="Registro do atendente">
        {!latest && (
          <div className={styles.empty}>
            <p>Envie uma mensagem ou toque em uma sugestão da conversa. Para cada uma aparece:</p>
            <ol>
              <li>a intenção que ele entendeu</li>
              <li>os campos lidos, como serviço, data e hora</li>
              <li>cada ferramenta chamada, em ordem</li>
            </ol>
          </div>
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
