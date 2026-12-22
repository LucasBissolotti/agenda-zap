/** Fotos reais, de licença livre (ver CREDITOS.md). */
import amora from './photos/amora.webp'
import bidu from './photos/bidu.webp'
import bolota from './photos/bolota.webp'
import faisca from './photos/faisca.webp'
import frida from './photos/frida.webp'
import mel from './photos/mel.webp'
import mingau from './photos/mingau.webp'
import nino from './photos/nino.webp'
import pacoca from './photos/pacoca.webp'
import petNovo from './photos/pet-novo.webp'
import pipoca from './photos/pipoca.webp'
import thor from './photos/thor.webp'
import tobias from './photos/tobias.webp'
import zeca from './photos/zeca.webp'

export { default as banho } from './photos/banho.webp'
export { default as boasVindas } from './photos/boas-vindas.webp'
export { default as descanso } from './photos/descanso.webp'
export { default as olhar } from './photos/olhar.webp'
export { default as papeis } from './photos/papeis.webp'
export { default as recepcao } from './photos/recepcao.webp'

const PETS: Record<string, string> = {
  amora,
  bidu,
  bolota,
  faisca,
  frida,
  mel,
  mingau,
  nino,
  pacoca,
  pipoca,
  thor,
  tobias,
  zeca,
}

/** Retrato do pet pelo nome; quem chega pela conversa com outro nome usa o retrato padrão. */
export function petPhoto(name: string): string {
  const key = name
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
  return Object.hasOwn(PETS, key) ? PETS[key]! : petNovo
}
