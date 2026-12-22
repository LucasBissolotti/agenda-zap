import { useState, type FormEvent, type RefObject } from 'react'
import { baseSchema } from '../../core/schemas'
import type { Base, KnowledgeItem, Service, Shift } from '../../core/types'
import { papeis } from '../photos'
import type { DemoStore } from '../store'
import { useDemo } from '../useDemo'
import styles from './BaseEditor.module.css'

const WEEK = [
  [1, 'Segunda'],
  [2, 'Terça'],
  [3, 'Quarta'],
  [4, 'Quinta'],
  [5, 'Sexta'],
  [6, 'Sábado'],
  [0, 'Domingo'],
] as const

type ServiceDraft = Omit<Service, 'precoCentavos' | 'duracaoMin'> & { preco: string; duracao: string }
type KnowledgeDraft = Omit<KnowledgeItem, 'termos'> & { termos: string }

export interface Draft {
  nome: string
  intervalo: string
  dias: Record<number, { aberto: boolean; inicio: string; fim: string }>
  servicos: ServiceDraft[]
  conhecimento: KnowledgeDraft[]
}

function toDraft(base: Base): Draft {
  return {
    nome: base.negocio.nome,
    intervalo: String(base.negocio.intervaloMin),
    dias: Object.fromEntries(
      WEEK.map(([dia]) => {
        const shift = base.negocio.expediente.find((s) => s.dia === dia)
        return [dia, { aberto: !!shift, inicio: shift?.inicio ?? '08:00', fim: shift?.fim ?? '12:00' }]
      }),
    ),
    servicos: base.servicos.map(({ precoCentavos, duracaoMin, ...rest }) => ({
      ...rest,
      preco: (precoCentavos / 100).toFixed(2).replace('.', ','),
      duracao: String(duracaoMin),
    })),
    conhecimento: base.conhecimento.map((k) => ({ ...k, termos: k.termos.join(', ') })),
  }
}

/** "1.234,50" → 123450. Devolve -1 (inválido) para qualquer outra coisa. */
export function parsePrice(text: string): number {
  const clean = text.replace(/R\$|\s/g, '')
  if (!/^(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?$/.test(clean)) return -1
  return Math.round(Number(clean.replace(/\./g, '').replace(',', '.')) * 100)
}

function fromDraft(draft: Draft, previous: Base): Base {
  const expediente: Shift[] = WEEK.filter(([dia]) => draft.dias[dia]!.aberto).map(([dia]) => ({
    dia,
    inicio: draft.dias[dia]!.inicio,
    fim: draft.dias[dia]!.fim,
  }))
  return {
    ...previous,
    negocio: {
      ...previous.negocio,
      nome: draft.nome.trim(),
      intervaloMin: draft.intervalo.trim() === '' ? -1 : Number(draft.intervalo),
      expediente,
    },
    servicos: draft.servicos.map(({ preco, duracao, ...rest }) => ({
      ...rest,
      precoCentavos: parsePrice(preco),
      duracaoMin: Number(duracao),
    })),
    conhecimento: draft.conhecimento.map((k) => ({
      ...k,
      termos: k.termos
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
    })),
  }
}

const FIELD_NAMES: Record<string, string> = {
  nome: 'nome',
  intervaloMin: 'folga entre atendimentos',
  expediente: 'expediente',
  precoCentavos: 'preço',
  duracaoMin: 'duração',
  preparo: 'preparo',
  topico: 'assunto',
  pergunta: 'pergunta',
  resposta: 'resposta',
  termos: 'palavras que acionam',
}

function describeErrors(base: Base): string[] {
  const parsed = baseSchema.safeParse(base)
  if (parsed.success) return []
  return parsed.error.issues.map((issue) => {
    const [section, index, field] = issue.path
    const where =
      section === 'servicos' && typeof index === 'number'
        ? (base.servicos[index]?.nome ?? 'serviço')
        : section === 'conhecimento' && typeof index === 'number'
          ? base.conhecimento[index]?.topico || `pergunta ${index + 1}`
          : 'Negócio'
    const last = String(field ?? issue.path.at(-1))
    return `${where}, ${FIELD_NAMES[last] ?? FIELD_NAMES[String(index)] ?? last}: ${issue.message}`
  })
}

export function BaseEditor({
  store,
  pending,
}: {
  store: DemoStore
  /** Edições ainda não salvas; sobrevivem à troca de tela. */
  pending: RefObject<Draft | null>
}) {
  const { base } = useDemo(store)
  const [draft, setDraft] = useState(() => pending.current ?? toDraft(base))
  const [errors, setErrors] = useState<string[]>([])
  const [saved, setSaved] = useState(false)
  const unsaved = JSON.stringify(draft) !== JSON.stringify(toDraft(base))

  function change(next: Partial<Draft>) {
    const changed = { ...draft, ...next }
    pending.current = changed
    setDraft(changed)
    setSaved(false)
  }

  const changeService = (index: number, next: Partial<ServiceDraft>) =>
    change({ servicos: draft.servicos.map((s, i) => (i === index ? { ...s, ...next } : s)) })

  const changeKnowledge = (id: string, next: Partial<KnowledgeDraft>) =>
    change({ conhecimento: draft.conhecimento.map((k) => (k.id === id ? { ...k, ...next } : k)) })

  function addQuestion() {
    const id = `pergunta-${Date.now().toString(36)}`
    change({
      conhecimento: [...draft.conhecimento, { id, topico: '', pergunta: '', resposta: '', termos: '' }],
    })
  }

  function save(event: FormEvent) {
    event.preventDefault()
    const next = fromDraft(draft, base)
    const problems = describeErrors(next)
    setErrors(problems)
    if (problems.length > 0) return
    store.updateBase(next)
    pending.current = null
    setDraft(toDraft(next))
    setSaved(true)
  }

  return (
    <form className={styles.screen} onSubmit={save} noValidate>
      <header className={styles.intro}>
        <img src={papeis} alt="Gato preto e branco sobre a mesa, ao lado de um caderno" />
        <div>
          <h1>Base do negócio</h1>
          <p>
            O atendente só afirma o que está aqui. Ao salvar, a conversa recomeça já com os novos
            dados. Tudo fica apenas neste navegador.
          </p>
        </div>
      </header>

      <fieldset className={styles.section}>
        <legend>Negócio e expediente</legend>
        <div className={styles.row}>
          <label className={styles.grow}>
            Nome do negócio
            <input value={draft.nome} onChange={(e) => change({ nome: e.target.value })} />
          </label>
          <label>
            Folga entre atendimentos (min)
            <input
              type="number"
              min="0"
              max="60"
              value={draft.intervalo}
              onChange={(e) => change({ intervalo: e.target.value })}
            />
          </label>
        </div>
        <div className={styles.days}>
          {WEEK.map(([dia, label]) => {
            const day = draft.dias[dia]!
            const update = (next: Partial<typeof day>) =>
              change({ dias: { ...draft.dias, [dia]: { ...day, ...next } } })
            return (
              <div key={dia} className={`${styles.day} ${day.aberto ? '' : styles.shut}`}>
                <label className={styles.check}>
                  <input
                    type="checkbox"
                    checked={day.aberto}
                    onChange={(e) => update({ aberto: e.target.checked })}
                  />
                  {label}
                </label>
                {day.aberto ? (
                  <>
                    <span aria-hidden="true">abre</span>
                    <input
                      type="time"
                      aria-label={`${label}: abre`}
                      value={day.inicio}
                      onChange={(e) => update({ inicio: e.target.value })}
                    />
                    <span aria-hidden="true">fecha</span>
                    <input
                      type="time"
                      aria-label={`${label}: fecha`}
                      value={day.fim}
                      onChange={(e) => update({ fim: e.target.value })}
                    />
                  </>
                ) : (
                  <span className="muted">fechado</span>
                )}
              </div>
            )
          })}
        </div>
        <p className="muted small">
          Só há horário livre dentro dos turnos de {base.profissionais.map((p) => p.nome).join(', ')},
          que não são editáveis nesta demonstração: abrir mais cedo, mais tarde ou no domingo muda o
          expediente informado, mas não cria horários para marcar.
        </p>
      </fieldset>

      <fieldset className={styles.section}>
        <legend>Serviços, preços e duração</legend>
        {draft.servicos.map((s, i) => (
          <div key={s.id} className={styles.item} role="group" aria-label={s.nome}>
            <div className={styles.row}>
              <label className={styles.grow}>
                Serviço
                <input value={s.nome} onChange={(e) => changeService(i, { nome: e.target.value })} />
              </label>
              <label>
                Preço (R$)
                <input
                  inputMode="decimal"
                  value={s.preco}
                  onChange={(e) => changeService(i, { preco: e.target.value })}
                />
              </label>
              <label>
                Duração (min)
                <input
                  type="number"
                  min="5"
                  max="480"
                  value={s.duracao}
                  onChange={(e) => changeService(i, { duracao: e.target.value })}
                />
              </label>
            </div>
            <label>
              Preparo
              <textarea
                rows={2}
                value={s.preparo}
                onChange={(e) => changeService(i, { preparo: e.target.value })}
              />
            </label>
          </div>
        ))}
      </fieldset>

      <fieldset className={styles.section}>
        <legend>Perguntas frequentes</legend>
        {draft.conhecimento.length === 0 && (
          <p className={styles.empty}>Sem perguntas cadastradas: o atendente dirá que não sabe.</p>
        )}
        {draft.conhecimento.map((k) => (
          <div key={k.id} className={styles.item} role="group" aria-label={k.topico || 'Nova pergunta'}>
            <div className={styles.row}>
              <label className={styles.subject}>
                Assunto
                <input value={k.topico} onChange={(e) => changeKnowledge(k.id, { topico: e.target.value })} />
              </label>
              <label className={styles.grow}>
                Pergunta
                <input
                  value={k.pergunta}
                  onChange={(e) => changeKnowledge(k.id, { pergunta: e.target.value })}
                />
              </label>
            </div>
            <label>
              Resposta
              <textarea
                rows={2}
                value={k.resposta}
                onChange={(e) => changeKnowledge(k.id, { resposta: e.target.value })}
              />
            </label>
            <div className={styles.row}>
              <label className={styles.grow}>
                Palavras que acionam esta resposta (separadas por vírgula)
                <input value={k.termos} onChange={(e) => changeKnowledge(k.id, { termos: e.target.value })} />
              </label>
              <button
                type="button"
                onClick={() => change({ conhecimento: draft.conhecimento.filter((x) => x.id !== k.id) })}
              >
                Remover
              </button>
            </div>
          </div>
        ))}
        <button type="button" className={styles.add} onClick={addQuestion}>
          Adicionar pergunta
        </button>
      </fieldset>

      {/* A barra só gruda no pé da tela quando há o que salvar, corrigir ou confirmar. */}
      <div
        className={`${styles.footer} ${unsaved || saved || errors.length > 0 ? styles.floating : ''}`}
      >
        {errors.length > 0 && (
          <div className={styles.errors} role="alert">
            <ul>
              {errors.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        )}
        <p role="status" className={saved ? styles.saved : unsaved ? 'muted small' : 'sr-only'}>
          {saved
            ? 'Salvo. O atendente já usa a nova base.'
            : unsaved
              ? 'Há alterações não salvas.'
              : ''}
        </p>
        <button type="submit" className="primary">
          Salvar alterações
        </button>
      </div>
    </form>
  )
}
