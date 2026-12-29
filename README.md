# Agente de Atendimento com IA

Automação de atendimento para empresas: recebe mensagens de clientes, **classifica a intenção**, **agenda/confirma/cancela**, sugere a resposta, **escala reclamação para humano** e gera **relatório** do atendimento. Feito em Node.js + TypeScript, no mesmo padrão dos meus outros projetos.

## O problema
Empresa pequena perde cliente porque demora para responder no WhatsApp, esquece de confirmar horário e não tem registro do que foi atendido. Este agente organiza a entrada: cada mensagem vira um atendimento classificado, com status e resposta pronta para revisão.

## O que funciona hoje
- Classificação de intenção: agendamento, confirmação, cancelamento, preço, reclamação e outro
- Extração de horário da mensagem (ex.: "amanhã às 14h30")
- Resposta sugerida por intenção, com nome do cliente
- **Configuração por empresa sem mexer no código**: nome, serviços com preço, horários de funcionamento e texto de cada resposta num arquivo JSON — o cumprimento se apresenta pelo nome da empresa, pergunta de preço já recebe a tabela de serviços e pedido de agendamento sem horário cita o funcionamento (sem fingir que agendou)
- Reclamação **nunca** é resolvida sozinha: é escalada para atendimento humano
- Mensagem que o classificador não entende (confiança abaixo de 0,5) também escala para humano, em vez de o robô responder no chute
- Cumprimento isolado ("bom dia", "olá") **não** escala: o agente responde curto e puxa o assunto ("Como posso ajudar?"), porque no WhatsApp quase toda conversa começa só com a saudação
- Relatório com total, atendimentos por intenção/status e quantos aguardam humano
- Painel web de demonstração em `/`, com botões de mensagens de exemplo (cumprimento, preço, agendamento, confirmação, cancelamento, reclamação e pergunta fora do escopo) para apresentar sem digitar

## IA opcional, demo sem chave paga
Sem nenhuma chave, o agente roda em **modo demo com regras** — é assim que a demonstração e os testes funcionam, sem custo. Com `OPENAI_API_KEY` ou `GEMINI_API_KEY` no ambiente, a classificação usa IA; se a chamada falhar, volta automaticamente para as regras, sem quebrar o fluxo.

> **Transparência:** os dados da demonstração são fictícios, o armazenamento é em memória e nenhum cliente real usa este projeto ainda. É uma base demonstrável, pronta para conectar em WhatsApp/API oficial e banco de dados num projeto real.

## Como rodar
```bash
npm install
npm run demo   # mensagens de exemplo no terminal, com a empresa fictícia de empresa.exemplo.json
EMPRESA_CONFIG=empresa.exemplo.json npm run dev   # painel em http://localhost:3000 já com a empresa fictícia da demonstração
npm run dev    # sobe a API e o painel em http://localhost:3000 (genérico, sem empresa configurada)
npm test       # testes automatizados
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

`mensagens` é opcional e troca o texto de qualquer resposta (`cumprimento`, `agendamentoComHorario`, `agendamentoSemHorario`, `confirmacao`, `cancelamento`, `preco`, `reclamacao`, `naoEntendido`, `outro`), com placeholders `{nome}`, `{empresa}`, `{horario}`, `{horarios}` e `{servicos}`. O `empresa.json` real fica fora do Git (`.gitignore`).

## API
| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/mensagens` | Recebe `{ cliente, texto, canal? }` e devolve o atendimento classificado |
| GET | `/api/atendimentos` | Lista os atendimentos processados |
| GET | `/api/relatorio` | Resumo por intenção e status |
| GET | `/api/empresa` | Empresa configurada (nome, horários, serviços) |
| GET | `/saude` | Verificação de saúde do serviço |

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

## Próximos passos
- Conectar em canal real (WhatsApp Business API)
- Persistir em banco SQL e agenda com horários disponíveis
- Painel da empresa com fila de atendimentos aguardando humano

## Autor
Paulo Geovany da Silva Júnior, estudante de Engenharia de Software — [LinkedIn](https://www.linkedin.com/in/paulogeovany) · [GitHub](https://github.com/paulodev-tech)
