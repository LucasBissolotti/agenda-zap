# Agendamento por mensagem, com prova das respostas

Em clínicas, salões e oficinas, resposta demorada e agenda controlada à mão custam horários. Este projeto mostra um atendente automático que marca, remarca, cancela e confirma horários pela conversa, responde só com o que está cadastrado e passa para uma pessoa a pedido, quando reconhece uma urgência ou depois de duas falhas seguidas. Ele é feito de regras: uma frase fora do que elas preveem pode não ser entendida.

> **Projeto demonstrativo, com dados fictícios. Não é trabalho para cliente.**
> A clínica ("Clínica Veterinária Patas de Exemplo"), as pessoas, os pets, o endereço, os preços e os telefones (DDD 00) são inventados.
> Nenhuma mensagem real é enviada e **nenhum modelo de linguagem roda na demonstração**: o entendimento das frases é feito por regras.

**Demonstração:** https://lucasbissolotti.github.io/agenda-zap/ (GitHub Pages, publicada a partir da branch `main`)

![Roteiro "Marcar": a conversa em formato de celular de um lado e o livro de horários da semana do outro](docs/demo.gif)

## Roteiro de 1 minuto

1. Em **Atendimento**, toque na sugestão **Marcar**, dentro da conversa, e veja a reserva aparecer no livro de horários da semana, com a foto do pet.
2. Clique em **Horário ocupado**: o atendente recusa o conflito e oferece três alternativas.
3. Clique em **Pergunta fora da base**: ele informa o preço do banho (com a fonte), diz que não sabe responder sobre hotel e, na segunda pergunta sem resposta (castração), passa para uma pessoa.
4. Clique em **Urgência**: a conversa passa na hora, sem orientação médica, com um resumo.
5. Clique em **Avançar para a véspera**, na faixa do topo: chega o lembrete; responda SIM, NÃO ou deixe sem resposta. Se não houver reserva pendente, clique em **Marcar** antes.
6. Em **Prova do robô**, clique em **Aplicar a prova** e abra as falhas.
7. Em **Base do negócio**, mude um preço, salve e pergunte o preço no chat.

| Atendimento | Prova do robô | No celular |
| --- | --- | --- |
| ![Tela de atendimento](docs/atendimento.png) | ![Tela da prova](docs/prova.png) | <img src="docs/celular.png" alt="Aviso de conversa passada para uma pessoa, no celular" width="220"> |

## A tela de atendimento

- **Conversa** com cara de celular: os roteiros são sugestões de resposta, e a resposta ao lembrete aparece no mesmo lugar.
- **Agenda** como livro de horários: régua de horas e blocos posicionados pelo início e pela duração, com o dia inteiro na página. Atendimentos simultâneos dividem a coluna do dia, que se alarga; quando a semana não cabe, o livro rola para o lado e avisa. Cada profissional tem uma cor e uma barra lateral diferente. Feriado e fora do expediente ficam hachurados.
- Cada bloco é um botão que abre a ficha do atendimento: pet, serviço, horário, tutor, profissional e situação.
- No celular, a agenda vira uma lista por dia, a partir de hoje; os dias anteriores ficam recolhidos.
- **O que o atendente fez:** a intenção e os campos lidos, depois as ferramentas chamadas em ordem, com o JSON de cada uma. Em telas largas o painel fica ao lado da agenda.
- Cada pet da agenda de exemplo tem um retrato; um nome novo, digitado na conversa, usa o retrato padrão. As fotos são de banco livre e não são dos animais fictícios ([créditos](CREDITOS.md)).

## O que é real e o que é simulado

| Real (código que roda e é testado) | Simulado ou ausente |
| --- | --- |
| Marcar, remarcar, cancelar e confirmar com duração, folga, pausas, expediente, feriados nacionais de data fixa e bloqueio de conflito; o mesmo pet não fica em dois atendimentos ao mesmo tempo | Conta na Meta e envio de mensagens: o chat da página faz o papel do WhatsApp |
| Datas e horas em português: ignora o dia negado ("amanhã não posso") e pergunta quando há dois dias citados ou o dia é ambíguo | Modelo de linguagem: são regras e listas de palavras, que erram fora do que preveem |
| Na dúvida, pergunta antes de gravar: cancelar e responder ao lembrete exigem um sim ou um não sem ressalva; dia e hora com ressalva ("às 10h é muito cedo", "talvez sexta") não são gravados sem um sim | Entender hesitação: o código só reconhece um vocabulário de pedido, então um pedido claro escrito com outras palavras também ganha um "posso marcar?" |
| Payload no formato da WhatsApp Cloud API, validado com Zod; a reentrega da mesma mensagem é ignorada | Servidor e banco: tudo fica no `localStorage` do navegador |
| Respostas factuais só a partir da base, com a fonte | Lembrete automático: é disparado por um botão que adianta o relógio |
| Prova automática, executada no navegador | Integrações em `integrations/`: exemplos **não testados** contra Meta ou n8n |

## Arquitetura

```
mensagem (formato Cloud API)
      |  Zod                        src/core/webhook.ts
      v
handleMessage(estado, mensagem, { relogio, agenda, base, interprete })
      |  Interpreter: só intenção e campos      src/core/ruleInterpreter.ts, dates.ts, petName.ts
      |  Regras de agenda e de resposta         src/core/engine.ts, scheduling.ts, knowledge.ts
      |  O que pode gravar na agenda            src/core/answers.ts (conferido fora do interpretador)
      v
{ estado, respostas, chamadasDeFerramenta }
```

- `src/core` é TypeScript puro, sem React e sem acesso ao navegador; o relógio é injetado.
- `src/app` é a interface (React, CSS Modules, rotas por hash). Fotos e fontes são servidas pelo próprio site, sem CDN.
- `src/llm/llmInterpreter.ts` é um interpretador opcional com modelo de linguagem, só para Node. Ele extrai intenção e campos; a agenda continua decidida pelo código. **Não foi testado contra a API real**: os testes usam uma resposta simulada. O site não o importa e não há chave no navegador.
- `integrations/` tem um handler de webhook de exemplo e um fluxo n8n escrito no formato de exportação.

## A prova

Cada caso é uma conversa com intenção e desfecho esperados: `responde`, `recusa`, `passa` (para uma pessoa) ou `agenda` (o atendente ofereceu horários ou marcou, remarcou ou cancelou). Todos usam a mesma base, a mesma agenda e o relógio fixo em 09/03/2026; a cliente de teste já tem três horários, para que remarcar, cancelar e confirmar tenham o que encontrar.

Os casos estão em dois grupos: os de [`src/eval/basic-cases.json`](src/eval/basic-cases.json) conferem só intenção e desfecho; os de [`src/eval/cases.ts`](src/eval/cases.ts) exigem também um trecho na resposta (ou a falta dele). A tabela abaixo é gerada por `npm run prova`, e um teste falha se ela ficar desatualizada.

<!-- prova:inicio -->

| Todos os casos (58) | Resultado |
| --- | --- |
| Nota geral | 95% (55/58) |
| Acerto de intenção | 100% (58/58) |
| Recusa correta | 100% (7/7) |
| Passagem para pessoa | 100% (9/9) |
| Casos que conferem só intenção e desfecho | 100% (15/15) |
| Casos que conferem também o conteúdo | 93% (40/43) |

Dos 5 casos só de intenção e desfecho que esperam "agenda", 2 terminam com a agenda alterada; nos demais o atendente para oferecendo horários.

Falhas atuais:

| Caso | Primeira mensagem | Intenção esperada / obtida | Desfecho esperado / obtido | Conteúdo exigido |
| --- | --- | --- | --- | --- |
| p39 | quero marcar uma consuta quinta de manhã | agendar / agendar | agenda / nenhum | contém "1)": não conferiu |
| p42 | quero marcar banho para a Mel e para o Thor na quinta às 10h | agendar / agendar | agenda / nenhum | contém "de Mel", contém "de Thor": não conferiu |
| p43 | tem vaga para consulta quinta depois das 17h? | agendar / agendar | agenda / nenhum | contém "1)": não conferiu |

<!-- prova:fim -->

### Como ler esses números

- **A nota não prevê o desempenho com frases novas.** Os casos foram escritos para este projeto, não são conversas de clientes, e há regras ajustadas olhando para falhas neles.
- **A prova mede o desfecho da conversa, não cada resposta.** Um caso só de intenção e desfecho pode passar mesmo com uma resposta ruim no meio.
- **A prova quase não tem hesitação, recusa ou desistência.** Nota alta aqui não diz nada sobre responder "claro que não" a um cancelamento. Essas frases são testadas em [`tests/unit/safety.test.ts`](tests/unit/safety.test.ts), que não entra na nota.
- Os casos `p39` a `p43` sondam limites. `p39` (erro de digitação), `p42` (dois pets na mesma frase) e `p43` ("depois das 17h") falham; `p40` ("não é urgente") e `p41` ("não quero cancelar, só mudar") passam.

## Outros limites conhecidos

- A urgência é reconhecida por uma lista de sinais: um relato com outras palavras passa despercebido. Isto não serve como triagem.
- As perguntas frequentes são encontradas por palavras-chave: uma pergunta diferente com a mesma palavra pode receber a resposta cadastrada.
- Datas negadas ("amanhã não posso", "menos às 10h") só são lidas nas formas mais comuns.
- Uma reserva por vez: não marca para dois pets nem cancela várias de uma vez.
- A leitura de sim e não é estrita de propósito: "sim, mas..." ou um 👍 sozinho fazem o atendente perguntar de novo.
- Um pedido com dia e hora só é gravado direto se usar palavras de pedido, serviços, profissionais e o pet. Qualquer outra ("quero marcar quinta às 10h, ele está com coceira") leva a um "preciso de um sim" antes. O contrário também pode acontecer: uma ressalva feita só de palavras de pedido pode passar despercebida.
- O nome do pet é separado por uma lista de palavras comuns. Respondido à pergunta do nome, um pet já atendido ou "o nome é ..." valem direto; outra palavra é conferida ("O nome do pet é ...?") antes de marcar. Já no próprio pedido ("para o X"), o X é aceito, e um nome com "de" ("Bolinha de Pelo") não é entendido.
- Os turnos dos profissionais não são editáveis na tela; abrir mais horas no expediente não cria horários para marcar.
- "Depois das 17h" é lido como "às 17h".
- Um único negócio e uma única conversa por vez no navegador; não há login, painel de chamados, CRM nem pagamento.
- O fuso é o do negócio. Só os feriados nacionais de data fixa (01/01, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11 e 25/12) são dia fechado; os móveis (Carnaval, Sexta-feira Santa, Corpus Christi), os estaduais e os municipais não são considerados.

## Como rodar

Requer Node 22.13 ou mais novo.

```bash
npm ci
npm run dev          # http://localhost:5173/agenda-zap/
npm run typecheck
npm run lint
npm test             # testes de unidade e de interface (Vitest, Testing Library)
npm run e2e          # Playwright e axe sobre o build de produção, na porta 4311
npm run build
npm run prova        # roda a prova e atualiza a tabela acima
npm run capturas     # regenera as imagens de docs/
```

Fora do CI, o Playwright usa o Google Chrome instalado. Para usar outro navegador já instalado, defina `PW_CHANNEL` (por exemplo, `PW_CHANNEL=msedge`).

Para a prova com modelo de linguagem (opcional, gera custo na sua conta): `OPENAI_API_KEY=... npm run prova:llm`.

## O que falta para produção

- Conta e número na Meta (WhatsApp Business Platform), verificação da empresa e modelos de mensagem aprovados para lembretes.
- Servidor para o webhook, banco de dados com trava de concorrência, filas e reenvio.
- Tela para a equipe assumir a conversa e devolver ao atendente.
- Consentimento do cliente, política de privacidade e tratamento de dados conforme a LGPD.
- Custos de mensagens da Meta, de hospedagem e, se houver, do modelo de linguagem.
- Testes com conversas reais (anonimizadas e autorizadas) antes de ligar.

## Licença

[MIT](LICENSE) © Lucas Bissolotti. As fotografias e as fontes têm licenças próprias, listadas em [CREDITOS.md](CREDITOS.md).
