# Integrações (exemplos)

Os dois arquivos abaixo são **exemplos não testados contra a Meta nem contra um n8n real**.

| Arquivo | O que é | O que foi verificado |
| --- | --- | --- |
| `webhook-handler-exemplo.ts` | Servidor Node que verifica o token e a assinatura, valida o payload e chama o atendente. Devolve as respostas em vez de enviá-las. | Testes automatizados com requisições simuladas. |
| `n8n-fluxo-exemplo.json` | Fluxo escrito à mão no formato de exportação do n8n: recebe o webhook, chama o handler e envia cada resposta pela Graph API. | Só a estrutura do JSON (os nós ligados existem). Não foi testado em um n8n. |

Faltam, para um uso real: a verificação inicial (`GET`) no fluxo do n8n, banco de dados para o estado,
repetição de envio em caso de erro e o tratamento da conversa passada para uma pessoa.

O fluxo do n8n reenvia o corpo do webhook ao handler com a mesma assinatura. Como o n8n pode reescrever o
JSON, a assinatura pode deixar de conferir; esse ponto precisa ser testado antes de qualquer uso.

Variáveis esperadas: `ATENDENTE_URL`, `GRAPH_API_VERSION`, `PHONE_NUMBER_ID`, `WHATSAPP_TOKEN`
(no n8n) e `VERIFY_TOKEN`, `APP_SECRET`, `PORT` (no handler). Nenhuma delas está no repositório.
