import { useRef, useState } from 'react'
import { EVAL_NOW } from '../../core/seed'
import { formatDay, toDayKey } from '../../core/time'
import { EVAL_CASES } from '../../eval/cases'
import { percent, runCase, summarize, type CaseResult, type Ratio } from '../../eval/run'
import { INTENT_LABELS } from '../labels'
import { olhar } from '../photos'
import styles from './Evaluation.module.css'

const EXPECTATIONS = {
  agenda: 'ele mexa na agenda ou ofereça horários',
  responde: 'ele responda com o que está cadastrado',
  recusa: 'ele diga que não sabe ou não faz',
  passa: 'ele chame uma pessoa',
}

const OUTCOME_LABELS = {
  responde: 'responde',
  recusa: 'recusa',
  passa: 'passa para pessoa',
  agenda: 'agenda',
}

function Score({ label, ratio, main = false }: { label: string; ratio: Ratio; main?: boolean }) {
  return (
    <div className={`${styles.score} ${main ? styles.mainScore : styles.row}`}>
      <dt>{label}</dt>
      <dd>
        <strong>{percent(ratio)}</strong>
        <span>
          {ratio.certos} de {ratio.total}
        </span>
        <meter min={0} max={ratio.total || 1} value={ratio.certos} aria-hidden="true" />
      </dd>
    </div>
  )
}

/** Antes de aplicar, a tela já mostra o que será perguntado, por desfecho esperado. */
function Preview() {
  return (
    <section className={styles.preview} aria-labelledby="preview-title">
      <h2 id="preview-title">O que vai ser perguntado</h2>
      <div className={styles.kinds}>
        {(['agenda', 'responde', 'recusa', 'passa'] as const).map((outcome) => {
          const cases = EVAL_CASES.filter((c) => c.esperado.desfecho === outcome)
          return (
            <div key={outcome}>
              <h3>
                <span>{cases.length}</span> esperam que {EXPECTATIONS[outcome]}
              </h3>
              <ul>
                {cases.slice(0, 3).map((c) => (
                  <li key={c.id}>{c.turnos[0]}</li>
                ))}
              </ul>
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Result({ result }: { result: CaseResult }) {
  const { caso } = result
  return (
    <details className={styles.case} open={!result.aprovado}>
      <summary>
        <span className={`badge ${result.aprovado ? 'ok' : 'danger'}`}>
          {result.aprovado ? 'passou' : 'falhou'}
        </span>
        <strong>{caso.id}</strong>
        <span className={styles.first}>{caso.turnos[0]}</span>
        {caso.grupo === 'basico' && <span className="badge">só intenção e desfecho</span>}
      </summary>
      <table className={styles.compare}>
        <thead>
          <tr>
            <th scope="col">Critério</th>
            <th scope="col">Esperado</th>
            <th scope="col">Obtido</th>
          </tr>
        </thead>
        <tbody>
          <tr className={result.intencaoOk ? '' : styles.wrong}>
            <th scope="row">Intenção</th>
            <td>{INTENT_LABELS[caso.esperado.intencao]}</td>
            <td>{INTENT_LABELS[result.intencaoObtida]}</td>
          </tr>
          <tr className={result.desfechoOk ? '' : styles.wrong}>
            <th scope="row">Desfecho</th>
            <td>{OUTCOME_LABELS[caso.esperado.desfecho]}</td>
            <td>
              {result.desfechoObtido ? OUTCOME_LABELS[result.desfechoObtido] : 'ficou sem desfecho'}
            </td>
          </tr>
          {(caso.esperado.deveConter.length > 0 || caso.esperado.naoDeveConter.length > 0) && (
            <tr className={result.conteudoOk ? '' : styles.wrong}>
              <th scope="row">Conteúdo</th>
              <td>
                {caso.esperado.deveConter.map((t) => `contém “${t}”`).join(', ')}
                {caso.esperado.naoDeveConter.map((t) => ` sem “${t}”`).join(', ')}
              </td>
              <td>{result.conteudoOk ? 'conferido' : 'não conferiu'}</td>
            </tr>
          )}
        </tbody>
      </table>
      <ul className={styles.talk}>
        {result.conversa.map((m) => (
          <li key={m.id} className={m.autor === 'cliente' ? styles.customer : ''}>
            <strong>{m.autor === 'cliente' ? 'Cliente' : 'Atendente'}: </strong>
            {m.texto}
          </li>
        ))}
      </ul>
    </details>
  )
}

export function Evaluation() {
  const [results, setResults] = useState<CaseResult[]>([])
  const [running, setRunning] = useState(false)
  const [onlyFailures, setOnlyFailures] = useState(true)
  const run = useRef(0)

  const done = !running && results.length === EVAL_CASES.length
  const summary = done ? summarize(results) : null
  const failures = results.filter((r) => !r.aprovado)
  const visible = onlyFailures ? failures : results
  const basicAgenda = results.filter(
    (r) => r.caso.grupo === 'basico' && r.caso.esperado.desfecho === 'agenda',
  )

  async function apply() {
    const current = ++run.current
    setRunning(true)
    setResults([])
    const collected: CaseResult[] = []
    for (const caso of EVAL_CASES) {
      collected.push(await runCase(caso))
      setResults([...collected])
      // Cede a vez ao navegador para a barra de progresso aparecer.
      await new Promise((resolve) => setTimeout(resolve, 15))
      if (run.current !== current) return
    }
    setRunning(false)
  }

  return (
    <div className={styles.screen}>
      <header className={styles.hero}>
        <img src={olhar} alt="Olhos de um gato laranja encarando a câmera" className={styles.eyes} />
        <div className={styles.intro}>
          <h1>Prova do robô</h1>
          <p className={styles.lead}>
            {EVAL_CASES.length} conversas com resposta esperada, para ver onde o atendente acerta e
            onde erra antes de ser ligado.
          </p>
        </div>
        <div className={styles.run}>
          <div className={styles.actions}>
            <button type="button" className="primary" onClick={() => void apply()} disabled={running}>
              {running ? 'Aplicando...' : 'Aplicar a prova'}
            </button>
            {(running || done) && (
              <label className={styles.progress}>
                <progress value={results.length} max={EVAL_CASES.length} />
                <span className="small">
                  {results.length} de {EVAL_CASES.length} casos
                </span>
              </label>
            )}
          </div>
          <p className="muted small">
            Usa a base e a agenda originais (não as suas edições), com o relógio fixo em{' '}
            {formatDay(toDayKey(EVAL_NOW))}. Um caso passa quando a intenção, o desfecho e o
            conteúdo exigido conferem.
          </p>
        </div>
      </header>

      {!summary && !running && <Preview />}

      {summary && (
        <>
          <dl className={styles.scores}>
            <Score label="Nota geral" ratio={summary.geral} main />
            <Score label="Acerto de intenção" ratio={summary.intencao} />
            <Score label="Recusa correta" ratio={summary.recusaCorreta} />
            <Score label="Passagem para pessoa" ratio={summary.passagem} />
            <Score label="Só intenção e desfecho" ratio={summary.basicos} />
            <Score label="Também o conteúdo" ratio={summary.detalhados} />
          </dl>

          <div className={styles.caveat}>
            <h2>Como ler estes números</h2>
            <ul>
              <li>
                Os casos foram escritos para este projeto, e há regras ajustadas olhando para
                falhas neles: a nota não prevê o desempenho com frases novas.
              </li>
              <li>
                Nos {basicAgenda.length} casos só de intenção e desfecho que esperam agenda,{' '}
                {basicAgenda.filter((r) => r.alterouAgenda).length} terminam com a agenda alterada;
                nos outros, o atendente para oferecendo horários.
              </li>
              <li>A prova não avalia a qualidade de cada frase da resposta.</li>
              <li>
                Ela quase não tem hesitação, recusa ou desistência: uma nota alta aqui não garante
                essas conversas, que são cobertas por testes à parte.
              </li>
            </ul>
          </div>

          <div className={styles.filter} role="group" aria-label="Filtro de casos">
            <button type="button" aria-pressed={onlyFailures} onClick={() => setOnlyFailures(true)}>
              Falhas ({failures.length})
            </button>
            <button type="button" aria-pressed={!onlyFailures} onClick={() => setOnlyFailures(false)}>
              Todos ({results.length})
            </button>
          </div>
          {visible.length === 0 && <p className={styles.none}>Nenhuma falha nesta execução.</p>}
          <div className={styles.cases}>
            {visible.map((r) => (
              <Result key={r.caso.id} result={r} />
            ))}
          </div>
        </>
      )}
    </div>
  )
}
