# Agente de Atendimento com IA

Automação de atendimento para empresas: recebe mensagens de clientes, **classifica a intenção**, **agenda/confirma/cancela**, sugere a resposta, **escala reclamação para humano** e gera **relatório** do atendimento. Feito em Node.js + TypeScript, no mesmo padrão dos meus outros projetos.

## O problema
Empresa pequena perde cliente porque demora para responder no WhatsApp, esquece de confirmar horário e não tem registro do que foi atendido. Este agente organiza a entrada: cada mensagem vira um atendimento classificado, com status e resposta pronta para revisão.

## O que funciona hoje
- Classificação de intenção: agendamento, confirmação, cancelamento, preço, reclamação, cumprimento, pedido de falar com humano e outro
- Extração de dia e horário da mensagem (ex.: "amanhã às 14h30", "sábado às 10h")
- **Conferência contra o expediente da empresa**: pedido fora do funcionamento configurado (ex.: sábado às 20h numa barbearia que fecha às 17h no sábado, ou domingo com a empresa fechada) **não** é confirmado — o agente informa o funcionamento daquele dia e pede outro dia/horário. Horário de abertura vale, o de fechamento não; sem dia na mensagem, só barra horário fora de todos os dias da grade
- Resposta sugerida por intenção, com nome do cliente
- **Configuração por empresa sem mexer no código**: nome, serviços com preço, horários de funcionamento e texto de cada resposta num arquivo JSON — o cumprimento se apresenta pelo nome da empresa, pergunta de preço já recebe a tabela de serviços e pedido de agendamento sem horário cita o funcionamento (sem fingir que agendou)
- Reclamação **nunca** é resolvida sozinha: é escalada para atendimento humano
- Pedido explícito de falar com uma pessoa ("quero falar com um atendente", "me passa pra alguém", "não quero robô", só "atendente") **escala na hora**, vencendo qualquer outra intenção da mesma mensagem — o cliente não fica preso no robô, e a mensagem original fica registrada para a equipe continuar com contexto. Menção a atendente sem pedido ("o atendente me ligou ontem") não escala. O relatório conta esses pedidos separados de reclamação e de mensagem não entendida
- Mensagem que o classificador não entende (confiança abaixo de 0,5) também escala para humano, em vez de o robô responder no chute
- Cumprimento isolado ("bom dia", "olá") **não** escala: o agente responde curto e puxa o assunto ("Como posso ajudar?"), porque no WhatsApp quase toda conversa começa só com a saudação
- Mensagem sem texto útil — vazia, só emoji ("👍") ou só pontuação ("???") — também **não** escala, e emoji sozinho não vira confirmação no chute: o agente pede para a pessoa escrever o que precisa (agendar, confirmar, cancelar ou contar um problema). Emoji acompanhado de texto ("👍 confirmo") segue o fluxo normal
- Relatório com total, atendimentos por intenção/status e quantos aguardam humano
- Painel web de demonstração em `/`, com botões de mensagens de exemplo (cumprimento, preço, agendamento, confirmação, cancelamento, reclamação, falar com humano e pergunta fora do escopo) para apresentar sem digitar
- **Webhook oficial do WhatsApp (Meta / WhatsApp Cloud API)**: verificação `GET` com `hub.mode`/`hub.verify_token`/`hub.challenge`, recebimento `POST` no formato oficial (`entry/changes/value/messages`) respondido pelo mesmo motor de atendimento, deduplicação de reenvio da Meta, áudio/imagem escalando para humano e assinatura `X-Hub-Signature-256` opcional. Envio atrás de interface: **simulado por padrão** (teste/demo, sem rede) e real via Graph API só com `WHATSAPP_MODO_ENVIO=real` + credenciais no ambiente — nada de biblioteca não oficial de WhatsApp Web, que arrisca banir o número do cliente
- **Vertical de funerária/assistencial em modo teste** (`src/funeraria/` + `empresa.funeraria.json`): explica os planos mensais com benefícios e carência, conduz a assinatura guiada (plano, titular com validação de CPF pelos dígitos verificadores, cidade, WhatsApp de contato com validação de telefone brasileiro — DDD existente, celular com 9 dígitos, aceita com/sem +55 e formata o número para o cliente conferir no resumo, pedindo correção em vez de aceitar qualquer texto —, dependentes respeitando o limite de cada plano, forma de pagamento boleto com Pix ou Pix Automático, resumo e confirmação com protocolo de teste), responde sobre rede de convênios sem inventar percentual de desconto (37 parceiros por cidade, carteirinha, especialidades em geral), planos em detalhe (idade máxima — não tem —, sogros/agregados, dependentes, carência, traslado, velório/urna, kit lanche/taxa, atraso/suspensão), endereços, plantão 24h, site/Instagram, assinatura só pelo WhatsApp e formas de pagamento sem cartão recorrente, entrega do carnê sem inventar data e segunda via escalando para a equipe; troca/cancelamento de plano atual também escalam para a equipe conferir; dúvida no meio da coleta é respondida retomando a pergunta aberta, e assunto claramente sem relação com a funerária é cortado educadamente, voltando para os temas dela sem responder o assunto estranho (mensagem ambígua continua escalando como não entendida), explica **dúvidas de boleto registrado aparecendo no aplicativo do banco (DDA)** — é do plano, em nome da empresa, pode pagar pelo aplicativo ou pelo carnê uma vez só por mês, comprovante no WhatsApp para a baixa, sem multa/juros até 60 dias depois do vencimento, vencimento antigo cancelado não se paga e valem os novos de dia 10; pagamento duplicado, baixa específica e boleto não reconhecido escalam para a equipe conferir, sem confirmar baixa sem sistema e sem pedir CPF/senha/código — e **escala na hora para uma pessoa** em caso de óbito/urgência, pedido de atendente, reclamação ou mensagem não entendida — inclusive no meio da coleta de dados. A intenção registrada guarda só plano, quantidade de dependentes e forma de pagamento, sem nome, CPF ou telefone; nenhuma cobrança real é gerada. Ao confirmar, a conversa monta ainda o **payload validado da ponte com o sistema interno** (ver seção própria abaixo), com entrega simulada e idempotente

## IA opcional, demo sem chave paga
Sem nenhuma chave, o agente roda em **modo demo com regras** — é assim que a demonstração e os testes funcionam, sem custo. Com `OPENAI_API_KEY` ou `GEMINI_API_KEY` no ambiente, a classificação usa IA; se a chamada falhar, volta automaticamente para as regras, sem quebrar o fluxo.

> **Transparência:** os dados da demonstração são fictícios, o armazenamento é em memória e nenhum cliente real usa este projeto ainda. O canal oficial do WhatsApp já está implementado e testado com envio simulado; ligar num número real é configuração de ambiente na implantação (ver `.env.example`), sem mexer no código. A suíte automatizada está em **117/117 testes** (`npm test`), incluindo a ponte com o sistema interno, as dúvidas de boleto/DDA e a cobertura ampla de dúvidas da funerária em modo teste.

## Como rodar
```bash
npm install
npm run demo   # mensagens de exemplo no terminal, com a empresa fictícia de empresa.exemplo.json
npm run demo:funeraria -- --roteiro   # conversa pronta da funerária + payload da ponte e entrega simulada (dados fictícios)
npm run demo:funeraria                # conversa interativa no terminal, como cliente da funerária
EMPRESA_CONFIG=empresa.exemplo.json npm run dev   # painel em http://localhost:3000 já com a empresa fictícia da demonstração
npm run dev    # sobe a API e o painel em http://localhost:3000 (genérico, sem empresa configurada)
npm test       # testes automatizados (117/117)
```

## Configurar para uma empresa
Copie `empresa.exemplo.json` para `empresa.json` e troque pelos dados do negócio (ou aponte `EMPRESA_CONFIG` para outro caminho). Sem arquivo, o agente roda genérico, como na demonstração. Configuração inválida falha com erro dizendo qual campo está errado, em vez de atender com dado errado.

```json
{
  "nome": "Barbearia Navalha & Estilo",
  "horarios": "seg a sex, das 9h às 19h; sáb, das 8h às 17h",
  "servicos": [{ "nome": "Corte social", "preco": 40 }],
  "mensagens": { "confirmacao": "Combinado, {nome}! Te esperamos na {empresa}." }
}
```

`mensagens` é opcional e troca o texto de qualquer resposta (`cumprimento`, `agendamentoComHorario`, `agendamentoSemHorario`, `agendamentoForaDoHorario`, `confirmacao`, `cancelamento`, `preco`, `reclamacao`, `falarComHumano`, `naoEntendido`, `outro`), com placeholders `{nome}`, `{empresa}`, `{horario}`, `{horarios}`, `{funcionamento}` (o funcionamento do dia pedido, ex.: "no sábado atendemos das 8h às 17h") e `{servicos}`. O `empresa.json` real fica fora do Git (`.gitignore`).

O texto de `horarios` também é a grade que o agente confere antes de confirmar um agendamento: trechos separados por `;`, cada um com dias (faixa "seg a sex", lista "seg, qua e sex" ou dia único) e faixa de horas ("das 9h às 19h", "das 9h30 às 18h"). Dia não citado é dia fechado (também aceita "dom fechado"). Se o texto estiver fora desse padrão (ex.: "horário comercial"), o agente não inventa grade: cita o texto quando precisa e não barra agendamento nenhum.

## API
| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/mensagens` | Recebe `{ cliente, texto, canal? }` e devolve o atendimento classificado |
| GET | `/api/atendimentos` | Lista os atendimentos processados |
| GET | `/api/relatorio` | Resumo por intenção e status |
| GET | `/api/empresa` | Empresa configurada (nome, horários, serviços) |
| GET | `/saude` | Verificação de saúde do serviço |
| GET | `/webhooks/whatsapp` | Verificação do webhook da Meta (`hub.mode`, `hub.verify_token`, `hub.challenge`) |
| POST | `/webhooks/whatsapp` | Recebe mensagens no formato oficial da Meta e responde pelo motor de atendimento |

## Arquitetura
```
Mensagem do cliente
        │
        ▼
Classificador (IA se houver chave, regras como fallback)
        │
        ▼
Serviço de atendimento (status + resposta sugerida + escalação)
        │
        ▼
Registro e relatório para a empresa
```

## Conectar no WhatsApp oficial de uma empresa
O agente fala com a **WhatsApp Cloud API (Meta)** — o canal oficial, sem biblioteca não oficial de WhatsApp Web. Na implantação: subir o servidor com HTTPS público, cadastrar a URL `https://SEU-DOMINIO/webhooks/whatsapp` e o `WHATSAPP_VERIFY_TOKEN` no app da Meta, e só então ligar o envio real com `WHATSAPP_MODO_ENVIO=real`, `WHATSAPP_ACCESS_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID` (passo a passo e variáveis no `.env.example`). Sem essas variáveis, tudo roda com envio simulado, como nos testes.

## Ponte com o sistema interno da funerária (modo teste)
Quando o cliente confirma a assinatura na conversa, os dados coletados viram um **payload validado** (`src/funeraria/payload-sistema.ts`) no contrato fixo que o sistema interno vai receber em `POST /ponte/assinatura-whatsapp`, com a chave compartilhada no cabeçalho `x-ponte-chave`:

```json
{
  "referenciaExterna": "whatsapp-teste-TESTE-0001",
  "origem": "whatsapp",
  "modo": "teste",
  "protocolo": "TESTE-0001",
  "nome": "Maria Exemplo da Silva",
  "cpf": "52998224725",
  "telefone": "+5533900000000",
  "cidade": "Bom Jesus do Galho",
  "dependentes": [{ "nome": "João Exemplo da Silva" }],
  "planoId": "essencial",
  "formaPagamento": "boleto_pix",
  "diaVencimento": 10,
  "dataInicio": "2026-12-31"
}
```

- `montarPayloadAssinatura(dados)` monta o payload a partir da conversa confirmada: referência externa estável derivada do protocolo, vencimento sempre dia 10, data de início hoje, CPF só com dígitos e telefone normalizado (e164 quando há DDD).
- `validarPayloadAssinatura(payload)` confere o contrato campo a campo — plano e forma de pagamento fechados, CPF pelos dígitos verificadores, telefone brasileiro válido, dependentes dentro do limite do plano (Essencial 3, Familiar 5, Premium 8), referência sem espaços, data `AAAA-MM-DD` de verdade — e recusa com erro dizendo qual campo está inválido. Payload inválido nunca é entregue, nem no modo simulado.
- A entrega fica atrás da interface `EntregadorPayloadSistema`. O padrão é o **`EntregadorSimuladoSistema`**: registra em memória, sem rede, e é **idempotente pela `referenciaExterna`** — entregar a mesma referência de novo devolve `jaExistia: true` sem duplicar o registro. Confirmar de novo na mesma conversa também não gera protocolo nem payload novo.
- O **`EntregadorHttpSistema(url, chave, fetchImpl?)`** faz o POST JSON de verdade com o cabeçalho `x-ponte-chave`, mas **só existe se for construído explicitamente** com URL e chave por quem implanta: não há URL nem chave padrão no código, a chave nunca vai no corpo nem em mensagem de erro, e erro HTTP recusa com o status. Ligar a ponte é decisão de implantação, quando o sistema interno estiver na casa nova — igual ao envio real do WhatsApp.

Para testar sem ligar nada: `npm run demo:funeraria -- --roteiro` roda a conversa fictícia completa e, no fim, mostra o payload JSON que seria entregue e a entrega simulada (duas vezes, para ver a idempotência). `npm test` cobre o payload da conversa, as validações recusando campo a campo, o limite de dependentes, a entrega simulada idempotente e a entrega HTTP com fetch falso (método, cabeçalho e corpo, sem rede).

## Próximos passos
- Persistir em banco SQL e agenda com horários disponíveis
- Painel da empresa com fila de atendimentos aguardando humano

## Autor
Paulo Geovany da Silva Júnior, estudante de Engenharia de Software — [LinkedIn](https://www.linkedin.com/in/paulogeovany) · [GitHub](https://github.com/paulodev-tech)
