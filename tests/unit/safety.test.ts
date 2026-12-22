/**
 * Frases de quem hesita, recusa, desiste ou escreve de um jeito inesperado:
 * nada mexe na agenda sem uma resposta sem dúvida, e palavra comum não vira nome de pet.
 */
import { describe, expect, it } from 'vitest'
import { createDemoStore } from '../../src/app/store'
import type { Interpreter } from '../../src/core/interpreter'
import { advanceToEve } from '../../src/core/reminders'
import { createRuleInterpreter } from '../../src/core/ruleInterpreter'
import { createAgenda, freeSlotsOfDay } from '../../src/core/scheduling'
import { createDefaultBase, EVAL_NOW } from '../../src/core/seed'
import { setup } from './helpers'

type Chat = ReturnType<typeof setup>

const statuses = (t: Chat) => t.state().agendamentos.map((a) => `${a.id} ${a.status} ${a.inicio}`)

async function askingToCancel() {
  const t = setup()
  expect(await t.say('cancela a consulta do Thor')).toContain('Confirma o cancelamento')
  return { t, before: statuses(t) }
}

describe('cancelamento só com um sim sem dúvida', () => {
  it.each([
    'espera, não cancela',
    'pera, não quero cancelar',
    'pode não',
    'claro que não',
    'isso não',
    'pode esperar um pouco?',
    'ok, vou pensar',
    'pode ser outro dia?',
    'sim não sei',
    'não sei',
    'ok',
    'ok obrigada',
    'pode cancelar?',
    'isso mesmo que eu queria evitar',
    'não pode cancelar',
    'hum',
    'cancelar não',
  ])('"%s" não cancela', async (reply) => {
    const { t, before } = await askingToCancel()
    const answer = await t.say(reply)
    expect(answer).not.toContain('Cancelado:')
    expect(statuses(t)).toEqual(before)
  })

  it.each([
    'sim',
    'Sim, pode cancelar',
    'pode cancelar',
    'isso',
    'confirmo',
    'sim, por favor',
    'pode sim, obrigada',
    'cancela',
    'surgiu um imprevisto aqui, pode cancelar msm',
  ])('"%s" cancela', async (reply) => {
    const { t } = await askingToCancel()
    expect(await t.say(reply)).toContain('Cancelado: Consulta veterinária de Thor')
    expect(t.mine()).toHaveLength(2)
  })

  it('responde outra pergunta, lembra o que ficou em aberto e não aceita "ok obrigada"', async () => {
    const { t, before } = await askingToCancel()
    const answer = await t.say('qual o endereço?')
    expect(answer).toContain('Rua das Amostras')
    expect(answer).toContain('O cancelamento ainda não foi feito')
    expect(await t.say('ok obrigada')).toContain('Não cancelei nada')
    expect(statuses(t)).toEqual(before)
    expect(await t.say('sim')).toContain('Cancelado')
  })

  it('duas respostas confusas passam para uma pessoa sem cancelar', async () => {
    const { t, before } = await askingToCancel()
    await t.say('ok, vou pensar')
    await t.say('sim não sei')
    expect(t.state().conversa.emAtendimentoHumano).toBe(true)
    expect(statuses(t)).toEqual(before)
  })

  it('um sim dito por um interpretador desatento não basta', async () => {
    const t = setup()
    const rules = createRuleInterpreter()
    t.deps.interprete = {
      nome: 'sempre-sim',
      interpretar: async (text, context) => ({
        ...(await rules.interpretar(text, context)),
        afirmacao: true,
      }),
    }
    await t.say('cancela a consulta do Thor')
    await t.say('ok, vou pensar')
    expect(t.mine()).toHaveLength(3)
  })
})

async function reminded() {
  const t = setup()
  const reminder = advanceToEve(t.state(), t.deps.base, EVAL_NOW)!
  t.setState(reminder.estado)
  const status = () => t.state().agendamentos.find((a) => a.id === reminder.agendamento.id)?.status
  return { t, status }
}

describe('resposta ao lembrete', () => {
  it.each([
    'não entendi',
    'não sei ainda',
    'não vou faltar',
    'não, pode manter',
    'não se preocupe, vamos sim',
    'pode não',
    'claro que não',
    'isso não vai dar',
    'ok, mas posso chegar atrasada?',
    'não pode cancelar',
    'não quero cancelar',
    'ok',
    'sim?',
  ])('"%s" não confirma nem libera', async (reply) => {
    const { t, status } = await reminded()
    const answer = await t.say(reply)
    expect(status()).toBe('pendente')
    expect(answer).toContain('SIM')
  })

  it('responde a pergunta sobre atraso e continua esperando a confirmação', async () => {
    const { t, status } = await reminded()
    expect(await t.say('ok, mas posso chegar atrasada?')).toContain('tolerância é de 10 minutos')
    expect(status()).toBe('pendente')
    await t.say('sim')
    expect(status()).toBe('confirmado')
  })

  it.each(['não', 'Não, obrigada', 'pode liberar', 'pode cancelar', 'não, pode cancelar'])(
    '"%s" libera',
    async (reply) => {
      const { t, status } = await reminded()
      await t.say(reply)
      expect(status()).toBe('cancelado')
    },
  )

  it.each(['sim', 'sim, confirmo', 'vou sim', 'pode confirmar', 'confirmado'])(
    '"%s" confirma',
    async (reply) => {
      const { t, status } = await reminded()
      await t.say(reply)
      expect(status()).toBe('confirmado')
    },
  )

  it('não envia o mesmo lembrete duas vezes', async () => {
    const { t } = await reminded()
    expect(advanceToEve(t.state(), t.deps.base, EVAL_NOW)).toBeNull()
    const store = createDemoStore({ realNow: () => EVAL_NOW })
    expect(store.advanceToEve()).toBe('enviado')
    expect(store.advanceToEve()).toBe('ja_enviado')
    expect(store.advanceToEve()).toBe('ja_enviado')
    expect(store.getState().mensagens).toHaveLength(1)
  })
})

describe('nome do pet', () => {
  const askName = async () => {
    const t = setup()
    expect(await t.say('quero marcar consulta quinta às 10h')).toContain('nome do pet')
    return t
  }

  it.each([
    'esquece',
    'não sei',
    'ok',
    'obrigado',
    'espera',
    'ele é um gato',
    'não quero mais',
    'sim',
    'um momento',
    'peraí',
    'ainda não',
    'qual o endereço?',
    'tem estacionamento?',
    'ué',
    'oxe',
    'kkkk',
    'só um segundo',
    'mudei de ideia',
    'cancela',
  ])('"%s" não vira nome nem marca', async (reply) => {
    const t = await askName()
    const answer = await t.say(reply)
    expect(answer).not.toContain('Marcado')
    expect(t.mine()).toHaveLength(3)
  })

  it.each(['esquece', 'não quero mais', 'deixa pra lá', 'desisto', 'não', 'cancela'])(
    '"%s" abandona a marcação',
    async (reply) => {
      const t = await askName()
      expect(await t.say(reply)).toContain('não marquei nada')
      expect(t.state().conversa).toMatchObject({ etapa: 'livre', campos: {} })
    },
  )

  it.each([
    ['o nome dele é Rex', 'Rex'],
    ['o nome do meu cachorro é Rex', 'Rex'],
    ['se chama Paçoca', 'Paçoca'],
    ['é o Bidu', 'Bidu'],
  ])('"%s" marca direto para %s', async (reply, pet) => {
    const t = await askName()
    expect(await t.say(reply)).toContain('Marcado')
    expect(t.mine().at(-1)?.pet).toBe(pet)
  })

  it.each([
    ['Faro', 'Faro'],
    ['é o faro', 'Faro'],
    ['Maria Flor', 'Maria Flor'],
  ])('nome novo solto "%s" é conferido antes de marcar', async (reply, pet) => {
    const t = await askName()
    expect(await t.say(reply)).toContain(`O nome do pet é ${pet}?`)
    expect(t.mine()).toHaveLength(3)
    expect(await t.say('sim')).toContain('Marcado')
    expect(t.mine().at(-1)?.pet).toBe(pet)
  })

  it.each([
    'aqui é a Joana, quero marcar consulta quinta às 10h',
    'queria saber se a Senhora tem vaga para consulta quinta às 10h',
  ])('não confunde o cliente ou o atendente com o pet: "%s"', async (text) => {
    const t = setup()
    expect(await t.say(text)).toContain('nome do pet')
    expect(t.mine()).toHaveLength(3)
  })

  it('lê o nome em minúsculas e não reaproveita o pet do pedido anterior', async () => {
    const t = setup()
    await t.say('confirma o exame do Bidu?')
    await t.say('quero marcar consulta quinta às 10h para minha gata luna')
    expect(t.mine().at(-1)?.pet).toBe('Luna')
    expect(await t.say('quero marcar banho sexta às 10h para a Mel')).toContain('Marcado')
    expect(await t.say('quero marcar consulta sexta às 16h')).toContain('nome do pet')
  })

  it('"sim" à pergunta "quer marcar?" segue a marcação', async () => {
    const t = setup()
    expect(await t.say('consulta para o Faro depois de amanhã às 10h')).toContain('quer marcar')
    expect(await t.say('sim')).toContain('Marcado: Consulta veterinária de Faro')
  })

  it('um nome de pet no meio de uma frase solta não conta como entendida', async () => {
    const t = setup()
    expect(await t.say('o Thor anda meio estranho ultimamente')).toContain('Não entendi')
  })
})

describe('datas negadas ou trocadas', () => {
  it('não marca no dia descartado', async () => {
    const t = setup()
    const reply = await t.say('amanhã não posso, quero consulta sexta às 10h para o Thor')
    expect(reply).toContain('Marcado')
    expect(t.mine().at(-1)?.inicio).toBe('2026-03-13T10:00')
  })

  it.each([
    'de sábado não dá, passa para sexta às 10h',
    'de sábado para sexta às 10h, por favor, quero remarcar',
  ])('"%s" remarca para sexta', async (text) => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    expect(await t.say(text)).toContain('Remarcado: Banho de Thor em sexta-feira, 13/03 às 10:00')
  })

  it('"de terça para sexta" oferece sexta, nunca terça', async () => {
    const t = setup()
    const reply = await t.say('quero remarcar a consulta do Thor de terça para sexta')
    expect(reply).toContain('sexta-feira, 13/03')
    expect(reply).not.toContain('terça-feira')
    expect(await t.say('a primeira')).toContain('Remarcado')
  })

  it.each([
    'quero consulta para o Faro sexta, menos às 10h',
    'consulta para o Faro sexta, às 10h não dá, quero marcar',
  ])('não marca no horário descartado: "%s"', async (text) => {
    const t = setup()
    await t.say(text)
    expect(t.mine().some((a) => a.inicio === '2026-03-13T10:00')).toBe(false)
  })

  it.each([
    'não quero marcar consulta quinta às 10h para o Faro',
    'não vou marcar o banho sexta às 10h',
  ])('"%s" não marca', async (text) => {
    const t = setup()
    expect(await t.say(text)).toContain('não marquei nada')
    expect(t.mine()).toHaveLength(3)
  })

  it.each(['a primeira não', 'a primeira opção não serve', 'não quero a primeira', 'nem a segunda'])(
    '"%s" não escolhe horário',
    async (reply) => {
      const t = setup()
      await t.say('quero marcar consulta quinta para o Faro')
      await t.say(reply)
      expect(t.mine()).toHaveLength(3)
    },
  )

  it('com dois dias citados pergunta qual, e um "sim" não escolhe', async () => {
    const t = setup()
    const reply = await t.say('quero consulta amanhã ou sexta às 10h para o Thor')
    expect(reply).toContain('qual dia você quer')
    await t.say('sim')
    expect(t.mine()).toHaveLength(3)
  })
})

describe('urgência', () => {
  it.each([
    'o Thor caiu da escada e não anda',
    'meu cachorro comeu um pedaço de chocolate',
    'ele comeu uma barra de chocolate',
    'meu gato se cortou e sai muito sangue',
    'minha cachorra está morrendo',
    'o Thor levou um choque',
    'ele está tremendo e espumando',
    'ela não está se mexendo',
    'tem uma emergência aqui',
    'é urgente, meu cachorro engasgou',
  ])('chama uma pessoa: "%s"', async (text) => {
    const t = setup()
    await t.say(text)
    expect(t.state().conversa.motivoPassagem).toBe('urgencia')
  })

  it('"não tem urgência" não impede de responder o preço', async () => {
    const reply = await setup().say('não tem urgência, só quero saber o preço da consulta')
    expect(reply.replace(/\s/g, ' ')).toContain('R$ 150,00')
  })

  it.each([
    'não é urgente, queria marcar uma consulta quinta de manhã',
    'vocês atendem urgência?',
    'quanto custa uma consulta de emergência?',
  ])('não trata como urgência: "%s"', async (text) => {
    const t = setup()
    const reply = await t.say(text)
    expect(t.state().conversa.emAtendimentoHumano).toBe(false)
    expect(reply).not.toContain('R$')
  })
})

describe('urgência dita de outras formas', () => {
  it.each([
    'meu cachorro esta sem respirar',
    'meu cachorro levou uma mordida de cobra',
    'minha cadela esta em trabalho de parto e nao sai o filhote',
    'meu gato nao consegue fazer xixi desde ontem',
    'meu cão está tendo um ataque',
    'meu gato não consegue respirar',
    'ele está sem conseguir respirar',
    'ela está com dificuldade para respirar',
    'o cachorro está sem ar',
    'a língua dele está roxa',
    'uma cobra picou meu cachorro',
    'meu cachorro mordeu um sapo',
    'o cachorro pegou um sapo com a boca',
    'meu gato está com picada de escorpião',
    'minha cadela tomou umas picadas de abelha',
    'minha gata está parindo desde cedo',
    'o filhote está entalado',
    'o filhote não nasce',
    'ela não consegue parir',
    'meu gato não está conseguindo urinar',
    'ele não faz xixi há dois dias',
    'o gato faz força para fazer xixi e não sai',
    'o Thor teve uma crise convulsiva',
    'a Mel está tendo uma crise',
    'meu cachorro está inconsciente',
    'ele caiu duro no quintal',
    'ela não está reagindo',
    'ele está tendo convulsões',
    'o gato tá respirando com dificuldade',
    'minha gata está dando cria desde ontem',
    'meu gato não está fazendo xixi',
    'meu gato não consegue fazer xixi na caixa desde ontem',
    'meu gato não consegue fazer xixi em casa desde ontem',
    'meu gato não consegue fazer xixi, onde posso levar?',
    'meu gato não faz xixi desde ontem e fica deitado no tapete',
    'está fazendo força e não sai filhote nenhum, não está nascendo nenhum filhote',
  ])('chama uma pessoa: "%s"', async (text) => {
    const t = setup()
    expect(await t.say(text)).toContain('Não dou orientação médica')
    expect(t.state().conversa.motivoPassagem).toBe('urgencia')
  })

  it.each([
    'ele não consegue vir nesse horário',
    'tem horário sem precisar esperar?',
    'vacina contra mordida',
    'tem vacina contra picada de cobra?',
    'vocês têm soro para mordida de cobra?',
    'meu gato levou uma picada de pulga',
    'meu cachorro levou a vacina ontem',
    'meu cachorro não consegue fazer xixi no lugar certo',
    'ele parou de fazer xixi no tapete',
    'ele teve um ataque de ciúmes',
    'ele está tendo um ataque de pulgas',
    'meu filhote não sai de casa',
    'vocês fazem parto?',
    'viemos sem ar condicionado no carro',
    'tem banho sem perfume?',
    'a clínica está sem ar?',
    'ele parou de fazer xixi no chão',
    'depois de castrado parou de urinar nos móveis',
    'meu cachorro parou de fazer xixi pela casa',
    'ela parou de fazer xixi em casa, já pode tomar banho?',
    'ele não está fazendo xixi onde deve',
    'ele não está fazendo xixi mais no sofá',
    'o dente do filhote não nasce',
    'meu cachorro não sai, filhote é assim mesmo?',
    'deu um ataque de preguiça nele',
    'o cachorro caiu duro de sono',
  ])('não trata como urgência: "%s"', async (text) => {
    const t = setup()
    await t.say(text)
    expect(t.state().conversa.motivoPassagem).toBeUndefined()
  })
})

describe('pedido de pessoa dito de outras formas', () => {
  it.each([
    'quero falar com um veterinário',
    'quero falar com o vet',
    'quero conversar com uma pessoa',
    'quero falar direto com o doutor',
    'quero falar com a recepção',
    'posso falar com o veterinário?',
    'preciso falar com a veterinária',
    'queria conversar com a doutora',
    'gostaria de falar com o Dr. Bento',
    'quero falar com a Nina',
    'me passa para a recepção',
    'me transfere para um funcionário',
    'chama a recepcionista, por favor',
    'quero falar com o responsável',
    'quero ser atendido por uma pessoa',
    'como faço para falar com a equipe?',
    'quero falar com o pessoal da recepção',
    'quero falar com a moça da recepção',
  ])('passa a conversa: "%s"', async (text) => {
    const t = setup()
    expect(await t.say(text)).toContain('pessoa da equipe')
    expect(t.state().conversa.motivoPassagem).toBe('pedido')
  })

  it.each([
    'quero marcar uma consulta com o veterinário',
    'qual veterinário atende?',
    'quero marcar uma consulta para falar com o veterinário sobre a ração',
    'queria um horário para conversar com a Dra. Aurora',
    'como se chama a veterinária?',
    'preciso falar com meu marido antes',
    'preciso falar com o dono do cachorro antes',
    'não preciso falar com a recepção',
    'o veterinário falou para voltar',
    'quero marcar banho com a Nina sexta',
    'vou falar com o veterinário na consulta, marca quinta às 10h',
    'depois de falar com o veterinário eu marco',
    'quero levar ele para falar com o veterinário',
    'quero falar com o médico do meu filho antes de marcar',
    'como é que chama a veterinária?',
  ])('não passa a conversa: "%s"', async (text) => {
    const t = setup()
    await t.say(text)
    expect(t.state().conversa.emAtendimentoHumano).toBe(false)
  })
})

describe('pet em atendimento agora', () => {
  /** Terça, 10/03 às 10:15, com o Thor no banho das 10:00 às 11:00. */
  const bathing = () => {
    const t = setup({ now: new Date(2026, 2, 10, 10, 15) })
    const state = t.state()
    const bath = {
      ...state.agendamentos.find((a) => a.servicoId === 'banho' && a.pet === 'Thor')!,
      id: 'em-andamento',
      inicio: '2026-03-10T10:00',
      fim: '2026-03-10T11:00',
      status: 'confirmado' as const,
    }
    const consulta = {
      ...state.agendamentos.find((a) => a.servicoId === 'consulta' && a.pet === 'Thor')!,
      inicio: '2026-03-12T15:00',
      fim: '2026-03-12T15:30',
    }
    t.setState({ ...state, agendamentos: [bath, consulta] })
    const overlapping = () =>
      t.mine().filter((a) => a.id !== bath.id && a.inicio < bath.fim && bath.inicio < a.fim)
    return { t, overlapping }
  }

  it('não marca outro horário por cima', async () => {
    const { t, overlapping } = bathing()
    const reply = await t.say('quero marcar uma consulta hoje às 10h30 para o Thor')
    expect(reply).toContain('Thor já tem Banho de Thor em terça-feira, 10/03 às 10:00')
    expect(reply).not.toContain('Marcado')
    expect(overlapping()).toEqual([])
    expect(await t.say('a primeira')).toContain('Marcado')
    expect(t.mine().at(-1)?.inicio).toBe('2026-03-10T11:00')
  })

  it('não remarca para cima dele', async () => {
    const { t, overlapping } = bathing()
    const reply = await t.say('quero remarcar a consulta do Thor para hoje às 10h30')
    expect(reply).toContain('Thor já tem Banho de Thor')
    expect(reply).not.toContain('Remarcado')
    expect(overlapping()).toEqual([])
    expect(t.mine().find((a) => a.servicoId === 'consulta')?.inicio).toBe('2026-03-12T15:00')
  })

  it('não oferece horário dentro do atendimento em andamento', async () => {
    const { t } = bathing()
    await t.say('quero marcar uma consulta para o Thor hoje de manhã')
    const offers = t.state().conversa.campos.ofertas!
    expect(offers.every((s) => s.inicio >= '2026-03-10T11:00')).toBe(true)
  })

  it('outro pet pode ser atendido no mesmo horário', async () => {
    const { t } = bathing()
    expect(await t.say('quero marcar uma consulta hoje às 10h30 para o Bidu')).toContain('Marcado')
  })

  it('o que já começou continua fora das reservas futuras', async () => {
    const { t } = bathing()
    const reply = await t.say('cancela o banho do Thor')
    expect(reply).not.toContain('10/03 às 10:00')
    expect(t.mine()).toHaveLength(2)
  })
})

describe('sair ou trocar a oferta', () => {
  const offered = async () => {
    const t = setup()
    expect(await t.say('quero marcar consulta quinta para o Faro')).toContain('3)')
    const slots = () => t.state().conversa.campos.ofertas!.map((s) => s.inicio)
    return { t, slots, first: slots() }
  }

  it.each(['não', 'esquece', 'deixa pra lá', 'não quero mais', 'melhor não'])(
    '"%s" encerra sem marcar',
    async (reply) => {
      const { t } = await offered()
      expect(await t.say(reply)).toContain('não marquei nada')
      expect(t.state().conversa.etapa).toBe('livre')
      expect(t.mine()).toHaveLength(3)
    },
  )

  it('"tem outro horário?" mostra opções novas', async () => {
    const { t, slots, first } = await offered()
    expect(await t.say('tem outro horário?')).toContain('Tenho também')
    expect(slots().filter((s) => first.includes(s))).toEqual([])
  })

  it('"mais tarde" e "mais cedo" respeitam a direção', async () => {
    const t = setup()
    await t.say('quero marcar consulta quinta às 9h para o Faro')
    await t.say('quero marcar consulta quinta às 11h para o Faro')
    await t.say('quero consulta quinta de tarde')
    const slots = () => t.state().conversa.campos.ofertas!.map((s) => s.inicio).sort()
    const shown = slots()
    await t.say('mais cedo')
    expect(slots().every((s) => s < shown[0]!)).toBe(true)
    const earlier = slots()
    await t.say('mais tarde')
    expect(slots().every((s) => s > earlier.at(-1)!)).toBe(true)
    expect(t.state().conversa.emAtendimentoHumano).toBe(false)
  })

  it('"a segunda" depois da lista é a opção 2, não segunda-feira', async () => {
    const { t, first } = await offered()
    expect(await t.say('pode ser a segunda')).toContain('Marcado')
    expect(t.mine().at(-1)?.inicio).toBe(first[1])
  })

  it('dia informado depois de "quer marcar?" segue a marcação', async () => {
    const t = setup()
    await t.say('vacina')
    await t.say('v10')
    expect(await t.say('quinta')).toContain('1)')
  })

  it('"nenhuma" sai da escolha de reserva', async () => {
    const t = setup()
    await t.say('quero cancelar')
    expect(await t.say('nenhuma')).toContain('não cancelei nada')
    expect(t.mine()).toHaveLength(3)
  })

  it('na remarcação, "não, deixa como está" mantém o horário', async () => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    const before = statuses(t)
    expect(await t.say('não, deixa como está')).toContain('mantive')
    expect(t.state().conversa.etapa).toBe('livre')
    expect(statuses(t)).toEqual(before)
  })

  it('"é a primeira vez dele aí" não escolhe um horário', async () => {
    const t = setup()
    await t.say('quero marcar consulta quinta')
    await t.say('é a primeira vez dele aí')
    expect(t.state().conversa.etapa).toBe('oferecendo')
    expect(await t.say('a primeira')).toContain('nome do pet')
    expect(t.mine()).toHaveLength(3)
  })
})

describe('respostas factuais erradas', () => {
  it.each<[string, string, string]>([
    ['preciso levar o gato em caixa de transporte?', 'caixa de transporte', 'leva e traz'],
    ['o reforço da vacina dele está atrasado', 'marcar', 'tolerância'],
    ['que horas é a minha consulta?', 'Consulta veterinária de Thor em terça-feira', '08:00 às 19:00'],
    ['quando é a consulta do Thor?', '10/03 às 14:00', 'preço ou o preparo'],
    ['que dia eu marquei o banho?', 'Banho de Thor em sábado', 'preço ou o preparo'],
    ['quanto custa a consulta a domicílio?', 'Não sei responder', 'R$'],
    ['quanto custa o exame de urina?', 'Não sei responder', 'R$'],
    ['tem veterinário de plantão 24h?', 'Não sei responder', 'Certo!'],
    ['vocês têm hotel para cachorro?', 'Não sei responder', 'Não entendi'],
    ['e fazem castração?', 'Não sei responder', 'Não entendi'],
  ])('%s', async (text, expected, forbidden) => {
    const t = setup()
    const before = statuses(t)
    const reply = await t.say(text)
    expect(reply).toContain(expected)
    expect(reply).not.toContain(forbidden)
    expect(statuses(t)).toEqual(before)
  })
})

describe('confirmação de reserva', () => {
  it.each([
    'pode confirmar o preço do banho?',
    'confirma o endereço de vocês?',
    'não quero confirmar o exame',
    'não vou confirmar',
  ])('"%s" não marca nada como confirmado', async (text) => {
    const t = setup()
    const before = statuses(t)
    await t.say(text)
    expect(statuses(t)).toEqual(before)
  })
})

describe('reserva repetida e profissional pedido', () => {
  it('a mesma mensagem duas vezes não marca duas vezes', async () => {
    const t = setup()
    await t.say('quero marcar consulta quinta às 10h para o Thor')
    expect(await t.say('quero marcar consulta quinta às 10h para o Thor')).toContain(
      'Já está marcado',
    )
    expect(t.mine()).toHaveLength(4)
  })

  it('o mesmo pet não fica em dois atendimentos ao mesmo tempo', async () => {
    const t = setup()
    await t.say('quero marcar consulta quinta às 10h para o Thor')
    expect(await t.say('quero marcar banho quinta às 10h para o Thor')).toContain('Thor já tem')
    const offers = t.state().conversa.campos.ofertas!
    expect(offers.every((s) => s.inicio >= '2026-03-12T10:30' || s.fim <= '2026-03-12T10:00')).toBe(
      true,
    )
    expect(t.mine()).toHaveLength(4)
  })

  it('a remarcação também não sobrepõe o mesmo pet', async () => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    expect(await t.say('terça às 14h')).toContain('Thor já tem')
    expect(t.mine().find((a) => a.servicoId === 'banho')?.inicio).toBe('2026-03-14T12:00')
  })

  it('marca com o profissional pedido', async () => {
    const t = setup()
    expect(await t.say('quero marcar consulta com o Dr. Bento quinta às 10h para o Faro')).toContain(
      'com Dr. Bento',
    )
  })

  it('avisa quando o profissional pedido não pode', async () => {
    const t = setup()
    const reply = await t.say('quero marcar consulta com o Dr. Bento quinta às 8h para o Faro')
    expect(reply).toContain('Dr. Bento não atende nesse horário')
    expect(t.mine()).toHaveLength(3)
    expect(t.state().conversa.campos.ofertas!.every((s) => s.profissionalId === 'bento')).toBe(true)
  })

  it('avisa quando o profissional não faz o serviço', async () => {
    const t = setup()
    const reply = await t.say('quero marcar banho com o Dr. Bento quinta às 10h para o Faro')
    expect(reply).toContain('Dr. Bento não faz Banho')
    expect(reply).toContain('Marcado')
  })
})

describe('proteções da agenda e da tela', () => {
  it('não oferece horário que já passou no próprio dia', () => {
    const base = createDefaultBase()
    const service = base.servicos.find((s) => s.id === 'consulta')!
    const noon = new Date(2026, 2, 9, 12, 0)
    const free = freeSlotsOfDay(base, service, '2026-03-09', noon, [])
    expect(free.length).toBeGreaterThan(0)
    expect(free.every((s) => s.inicio > '2026-03-09T12:00')).toBe(true)
    const searched = createAgenda(base).buscarHorarios({
      servicoId: 'consulta',
      agora: noon,
      agendamentos: [],
      data: '2026-03-09',
      hora: '08:00',
    })
    expect(searched.every((s) => s.inicio > '2026-03-09T12:00')).toBe(true)
  })

  it('descarta a resposta que chega depois de reiniciar a demonstração', async () => {
    const rules = createRuleInterpreter()
    let release = () => {}
    let started = () => {}
    const running = new Promise<void>((resolve) => (started = resolve))
    const slow: Interpreter = {
      nome: 'lento',
      async interpretar(text, context) {
        started()
        await new Promise<void>((resolve) => (release = resolve))
        return rules.interpretar(text, context)
      },
    }
    const store = createDemoStore({ realNow: () => EVAL_NOW, interpreter: slow })
    const sent = store.send('quero marcar consulta amanhã às 16h para o Faro')
    await running
    store.reset()
    release()
    await sent
    expect(store.getState().mensagens).toEqual([])
    expect(store.getState().agendamentos.some((a) => a.pet === 'Faro')).toBe(false)
  })
})

/** Nada é criado, movido, confirmado ou cancelado. */
async function unchanged(t: Chat, ...replies: string[]) {
  const before = statuses(t)
  for (const reply of replies) await t.say(reply)
  expect(statuses(t)).toEqual(before)
}

describe('ressalvas faladas em cada ponto que grava na agenda', () => {
  it.each([
    'cancela não',
    'cancelar não',
    'pode cancelar não',
    'desmarca não',
    'ah não',
    'ai, não',
    'sim 👎',
    'pode 🙅',
    'sim 🤔',
    'vou confirmar',
    'vou confirmar depois',
    'não tenho como confirmar agora',
    'preciso confirmar com meu marido',
    'como faço pra confirmar?',
  ])('no lembrete, "%s" não confirma nem libera', async (reply) => {
    const { t } = await reminded()
    await unchanged(t, reply)
  })

  it.each(['sim 👎', 'pode 🙅', 'sim 🤔', 'cancela não'])(
    'no cancelamento, "%s" não cancela',
    async (reply) => {
      const { t } = await askingToCancel()
      await unchanged(t, reply)
    },
  )

  it.each(['sim 👍', 'pode cancelar, não vou poder ir'])(
    'no cancelamento, "%s" ainda cancela',
    async (reply) => {
      const { t } = await askingToCancel()
      expect(await t.say(reply)).toContain('Cancelado:')
    },
  )

  it.each([
    'a primeira, será?',
    'a primeira?',
    'a primeira... deixa eu ver',
    '1, ou melhor, 2',
    'às 10h não',
    '10h é muito cedo',
    '8h nem pensar',
    'às 11h é impossível',
    'o 10h fica ruim pra mim',
    'só se for às 8h',
    'às 10h é com quem?',
    'será que às 10h dá',
  ])('na lista de horários, "%s" não marca', async (reply) => {
    const t = setup()
    await t.say('quero marcar consulta quinta para o Faro')
    await unchanged(t, reply)
  })

  it.each(['às 14h não', 'às 14h é complicado', '14h?', 'a primeira, será?'])(
    'na lista da remarcação, "%s" não remarca',
    async (reply) => {
      const t = setup()
      await t.say('quero remarcar a consulta do Thor para sexta')
      await unchanged(t, reply)
    },
  )

  it.each([
    'não sei se sexta às 10h',
    'talvez sexta às 10h',
    'sexta às 10h não',
    'será que sexta às 10h?',
    'sexta às 10h eu trabalho',
    'sexta às 10h já tenho compromisso',
    'vou ver se sexta às 10h dá',
    'tem vaga sexta às 10h?',
  ])('ao pedir o novo horário, "%s" não remarca nem marca', async (reply) => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    await unchanged(t, reply)
  })

  it.each([
    'não sei se quinta às 10h',
    'quinta às 10h não',
    'talvez quinta às 10h',
    'tem horário quinta às 10h?',
    'quinta às 10h é ruim',
    'quinta às 10h é com quem?',
  ])('ao pedir o dia, "%s" não marca', async (reply) => {
    const t = setup()
    await t.say('quero marcar consulta para o Faro')
    await unchanged(t, reply)
  })

  it.each([
    'vou confirmar a consulta do Thor depois',
    'como faço para confirmar a consulta do Thor?',
    'quero confirmar não',
    'não sei se remarco o banho do Thor para sexta às 10h',
    'talvez eu marque um banho sexta às 10h para a Mel, vou pensar',
    'tem vaga sexta às 10h para banho da Mel?',
  ])('de saída, "%s" não grava nada', async (text) => {
    await unchanged(setup(), text)
  })

  it('a ressalva acompanha o horário até um sim', async () => {
    const t = setup()
    expect(await t.say('tem horário para consulta quinta às 10h?')).toContain('nome do pet')
    expect(await t.say('o nome dele é Rex')).toContain('preciso de um sim')
    expect(t.mine()).toHaveLength(3)
    expect(await t.say('sim')).toContain('Marcado: Consulta veterinária de Rex em quinta-feira, 12/03 às 10:00')
  })

  it('depois de uma ressalva, um sim ao horário mostrado grava', async () => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    expect(await t.say('talvez sexta às 10h')).toContain('preciso de um sim')
    expect(await t.say('sim')).toContain('Remarcado: Banho de Thor em sexta-feira, 13/03 às 10:00')
  })
})

describe('pergunta no meio de um pedido', () => {
  it.each(['vocês abrem sábado às 9h?', 'quanto custa o banho?'])(
    '"%s" não troca o horário nem o serviço que estão sendo marcados',
    async (question) => {
      const t = setup()
      await t.say('quero marcar consulta quinta às 10h')
      await t.say(question)
      await t.say('o nome dele é Rex')
      expect(t.mine().at(-1)).toMatchObject({ servicoId: 'consulta', inicio: '2026-03-12T10:00' })
    },
  )

  it('o pet citado numa pergunta não fecha a reserva', async () => {
    const t = setup()
    await t.say('quero marcar consulta quinta às 10h')
    await unchanged(t, 'o Thor precisa de jejum?', 'hmm')
  })
})

describe('respostas que não são nome de pet', () => {
  const askName = async () => {
    const t = setup()
    await t.say('quero marcar consulta quinta às 10h')
    return t
  }

  it.each([
    'cadê',
    'hã',
    'vixi',
    'peraê',
    'negativo',
    'impossível',
    'nunca',
    'chega',
    'affs',
    'duvido',
    'a combinar',
    'preguiça',
    'o Thor não',
    'o Thor?',
    'é irmão do Thor',
  ])('"%s" não marca', async (reply) => {
    await unchanged(await askName(), reply)
  })

  it('"não" a um nome sugerido pede o nome de novo', async () => {
    const t = await askName()
    await t.say('Preguiça')
    expect(await t.say('não')).toContain('Qual é o nome do pet?')
    expect(await t.say('o nome é Faro')).toContain('Marcado: Consulta veterinária de Faro')
  })

  it.each(['isso', 'é', 'sim, é o Faro', 'o nome é Faro'])(
    'depois de "o nome do pet é Faro?", "%s" não fica em círculo',
    async (reply) => {
      const t = await askName()
      await t.say('Faro')
      await t.say(reply)
      // "é" sozinho não é um sim: pergunta de novo, sem marcar.
      expect(t.mine()).toHaveLength(reply === 'é' ? 3 : 4)
    },
  )

  it('um "sim" solto depois de outra resposta não marca com o nome antigo', async () => {
    const t = await askName()
    await unchanged(t, 'Preguiça', 'não sei', 'sim')
  })
})


describe('pedido claro grava direto; mudança não vira reserva nova', () => {
  it.each([
    'agendar exame de sangue do Bidu para quinta-feira às 9h30',
    'bom dia! gostaria de agendar uma consulta para o Thor quinta às 16h, por favor',
    'oi, pode marcar um banho pra Mel sexta às 10h?',
  ])('"%s" marca', async (text) => {
    expect(await setup().say(text)).toContain('Marcado:')
  })

  it.each([
    'preciso mudar a consulta do Thor',
    'quero antecipar a consulta do Thor',
  ])('"%s" seguido de dia e hora remarca, sem criar outra reserva', async (text) => {
    const t = setup()
    await t.say(text)
    expect(await t.say('pode ser quinta às 16h')).toContain('Remarcado:')
    expect(t.mine()).toHaveLength(3)
  })

  it.each(['confirmo presença', 'estarei aí', 'primeiro sim'])(
    'no lembrete, "%s" nunca libera o horário',
    async (reply) => {
      const { t, status } = await reminded()
      await t.say(reply)
      expect(status()).not.toBe('cancelado')
    },
  )
})

describe('resposta ao "posso marcar?"', () => {
  it.each(['sim', 'pode', 'pode remarcar', 'remarca', 'sim, por favor', '1'])(
    '"%s" remarca, sem criar outra reserva',
    async (reply) => {
      const t = setup()
      await t.say('preciso remarcar o banho do Thor')
      expect(await t.say('talvez sexta às 10h')).toContain('Posso remarcar?')
      expect(await t.say(reply)).toContain('Remarcado: Banho de Thor em sexta-feira, 13/03 às 10:00')
      expect(t.mine()).toHaveLength(3)
    },
  )

  it.each(['não', 'deixa pra lá', 'pode não', 'vou pensar'])('"%s" não remarca', async (reply) => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    await t.say('talvez sexta às 10h')
    await unchanged(t, reply)
  })

  it.each(['pode marcar sexta às 10h', 'marcar para sexta às 10h'])(
    'no meio de uma remarcação, "%s" move a reserva em vez de criar outra',
    async (reply) => {
      const t = setup()
      await t.say('preciso remarcar o banho do Thor')
      expect(await t.say(reply)).toContain('Remarcado:')
      expect(t.mine()).toHaveLength(3)
    },
  )

  it('pedir outro atendimento no meio da remarcação ainda abre um pedido novo', async () => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    await t.say('quero marcar uma consulta para o Bidu quinta às 16h')
    expect(t.mine()).toHaveLength(4)
  })
})

describe('dúvida dita em uma mensagem, dia em outra', () => {
  it.each(['talvez às 10h', 'às 10h é muito cedo', 'às 10h não sei'])(
    '"%s" seguido do dia não marca',
    async (first) => {
      const t = setup()
      await t.say('quero marcar consulta para o Faro')
      await unchanged(t, first, 'quinta')
    },
  )
})

describe('recusa com palavras de pedido', () => {
  it.each(['sexta às 10h, vou passar', 'sexta às 10h, fica pra próxima'])('"%s" não remarca', async (reply) => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    await unchanged(t, reply)
  })

  it('"vou passar para sexta" continua sendo um pedido de troca', async () => {
    const t = setup()
    await t.say('preciso remarcar o banho do Thor')
    expect(await t.say('vou passar para sexta às 10h')).toContain('Remarcado:')
  })
})
