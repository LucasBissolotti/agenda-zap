import styles from './HowItWorks.module.css'

const STEPS = [
  {
    title: 'Mensagem chega',
    text: 'No formato do webhook da WhatsApp Cloud API, validado com Zod. Mensagem repetida (mesmo ID) é ignorada.',
  },
  {
    title: 'Interpretador',
    text: 'Regras em português extraem intenção, serviço, data, hora e nome do pet. Nada mais é decidido aqui.',
  },
  {
    title: 'Regras da agenda',
    text: 'O código verifica expediente, feriados, turnos, pausas, folga e conflito, e oferece até três alternativas.',
  },
  {
    title: 'Resposta',
    text: 'Fatos saem da base, com a fonte. Sem informação cadastrada, o atendente diz que não sabe.',
  },
]

export function HowItWorks() {
  return (
    <div className={styles.screen}>
      <div>
        <h1>Como funciona</h1>
        <p className="muted">O caminho de cada mensagem, do recebimento à resposta.</p>
      </div>

      <ol className={styles.flow}>
        {STEPS.map((step, i) => (
          <li key={step.title} className="card">
            <span className={styles.number} aria-hidden="true">
              {i + 1}
            </span>
            <h2>{step.title}</h2>
            <p className="small">{step.text}</p>
          </li>
        ))}
      </ol>

      <div className={styles.handoff}>
        <h2>Quando uma pessoa assume</h2>
        <p>
          A conversa é passada adiante, com um resumo, quando o cliente pede, quando há sinal de
          urgência (sem dar orientação médica) ou depois de duas falhas seguidas.
        </p>
      </div>

      <div className={styles.columns}>
        <section className="card">
          <h2>O que funciona de verdade</h2>
          <ul>
            <li>Marcar, remarcar, cancelar e confirmar sem horário duplicado.</li>
            <li>
              Feriados nacionais de data fixa são dia fechado. Os móveis (Carnaval, Sexta-feira
              Santa, Corpus Christi), os estaduais e os municipais não são considerados.
            </li>
            <li>Leitura de datas e horas em português, com pergunta quando há ambiguidade.</li>
            <li>Cancelamento e lembrete só agem com um sim ou um não sem ressalva.</li>
            <li>Pedido com ressalva ou palavra fora do esperado não é gravado sem um sim.</li>
            <li>Validação do payload no formato da Cloud API.</li>
            <li>A prova automática, executada no seu navegador.</li>
            <li>A base editável, que muda as respostas do chat.</li>
          </ul>
        </section>
        <section className="card">
          <h2>O que é simulado</h2>
          <ul>
            <li>Não há conta na Meta nem envio de mensagens: o chat faz o papel do WhatsApp.</li>
            <li>Não há modelo de linguagem: o entendimento é feito por regras e erra fora delas.</li>
            <li>Não há servidor nem banco de dados: tudo fica no armazenamento do navegador.</li>
            <li>O lembrete da véspera é disparado por um botão que adianta o relógio.</li>
            <li>A clínica, as pessoas, os pets, os preços e os telefones são inventados.</li>
          </ul>
        </section>
      </div>
    </div>
  )
}
