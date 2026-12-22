import { useEffect, useRef, useState } from 'react'
import styles from './App.module.css'
import { Attend } from './screens/Attend'
import { BaseEditor, type Draft } from './screens/BaseEditor'
import { Evaluation } from './screens/Evaluation'
import { HowItWorks } from './screens/HowItWorks'
import type { DemoStore } from './store'
import { useDemo } from './useDemo'

const ROUTES = [
  { hash: '#/atendimento', label: 'Atendimento' },
  { hash: '#/prova', label: 'Prova do robô' },
  { hash: '#/base', label: 'Base do negócio' },
  { hash: '#/como-funciona', label: 'Como funciona' },
] as const

type Route = (typeof ROUTES)[number]['hash']

function currentRoute(): Route {
  return ROUTES.find((r) => r.hash === window.location.hash)?.hash ?? '#/atendimento'
}

function useRoute(): Route {
  const [route, setRoute] = useState<Route>(currentRoute)
  useEffect(() => {
    const onChange = () => setRoute(currentRoute())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

export function App({ store, scriptDelayMs = 700 }: { store: DemoStore; scriptDelayMs?: number }) {
  const route = useRoute()
  const state = useDemo(store)
  // Reiniciar remonta a tela, limpando rascunhos e semana selecionada.
  const [resets, setResets] = useState(0)
  const baseDraft = useRef<Draft | null>(null)

  function reset() {
    baseDraft.current = null
    store.reset()
    setResets((n) => n + 1)
  }

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <div className={styles.brand}>
          <p className={styles.name}>{state.base.negocio.nome}</p>
          <p className={styles.notice}>
            Demonstração: nenhuma mensagem real é enviada. Dados fictícios.
          </p>
        </div>
        <nav aria-label="Telas" className={styles.nav}>
          {ROUTES.map((r) => (
            <a key={r.hash} href={r.hash} aria-current={route === r.hash ? 'page' : undefined}>
              {r.label}
            </a>
          ))}
        </nav>
        <button type="button" className={styles.reset} onClick={reset}>
          Reiniciar demo
        </button>
      </header>
      <main key={resets} className={styles.main}>
        {route === '#/atendimento' && <Attend store={store} scriptDelayMs={scriptDelayMs} />}
        {route === '#/prova' && <Evaluation />}
        {route === '#/base' && <BaseEditor store={store} pending={baseDraft} />}
        {route === '#/como-funciona' && <HowItWorks />}
      </main>
    </div>
  )
}
