import { useEffect, useRef } from 'react'
import { formatDay } from '../../core/time'
import type { Appointment, Base } from '../../core/types'
import { petPhoto } from '../photos'
import styles from './AppointmentDialog.module.css'

/** Ficha de um atendimento: o que não cabe no bloco da agenda, ao alcance de toque e teclado. */
export function AppointmentDialog({
  appointment,
  base,
  mine,
  onClose,
}: {
  appointment: Appointment | undefined
  base: Base
  mine: boolean
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const open = !!appointment

  useEffect(() => {
    const box = dialog.current
    if (!box || box.open === open) return
    if (!open) box.close()
    else if (box.showModal) box.showModal()
    else box.setAttribute('open', '')
  }, [open])

  const a = appointment
  const service = base.servicos.find((s) => s.id === a?.servicoId)?.nome
  const professional = base.profissionais.find((p) => p.id === a?.profissionalId)?.nome

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="appointment-title"
      onClose={onClose}
      // O clique no fundo escurecido chega com o próprio <dialog> como alvo.
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      {a && (
        <div className={styles.card}>
          <img src={petPhoto(a.pet)} alt="" width="96" height="96" />
          <h3 id="appointment-title">{a.pet}</h3>
          <dl>
            <div>
              <dt>Serviço</dt>
              <dd>{service}</dd>
            </div>
            <div>
              <dt>Quando</dt>
              <dd>
                {formatDay(a.inicio.slice(0, 10))}, das {a.inicio.slice(11)} às {a.fim.slice(11)}
              </dd>
            </div>
            <div>
              <dt>Tutor</dt>
              <dd>{a.cliente}</dd>
            </div>
            <div>
              <dt>Profissional</dt>
              <dd>{professional}</dd>
            </div>
            <div>
              <dt>Situação</dt>
              <dd>
                {a.status === 'pendente' ? 'a confirmar' : a.status}
                {mine && ', desta conversa'}
              </dd>
            </div>
          </dl>
          <button type="button" className="primary" onClick={onClose}>
            Fechar
          </button>
        </div>
      )}
    </dialog>
  )
}
