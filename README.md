# Agente de Atendimento com IA

Automação de atendimento para empresas: recebe mensagens de clientes, **classifica a intenção**, **agenda/confirma/cancela**, sugere a resposta, **escala reclamação para humano** e gera **relatório** do atendimento. Feito em Node.js + TypeScript, no mesmo padrão dos meus outros projetos.

## O problema
Empresa pequena perde cliente porque demora para responder no WhatsApp, esquece de confirmar horário e não tem registro do que foi atendido. Este agente organiza a entrada: cada mensagem vira um atendimento classificado, com status e resposta pronta para revisão.

## O que funciona hoje
- Classificação de intenção: agendamento, confirmação, cancelamento, preço, reclamação e outro
- Extração de horário da mensagem (ex.: "amanhã às 14h30")
- Resposta sugerida por intenção, com nome do cliente
- Reclamação **nunca** é resolvida sozinha: é escalada para atendimento humano
- Mensagem que o classificador não entende (confiança abaixo de 0,5) também escala para humano, em vez de o robô responder no chute
- Cumprimento isolado ("bom dia", "olá") **não** escala: o agente responde curto e puxa o assunto ("Como posso ajudar?"), porque no WhatsApp quase toda conversa começa só com a saudação
- Relatório com total, atendimentos por intenção/status e quantos aguardam humano
- Painel web de demonstração em `/`

## IA opcional, demo sem chave paga
Sem nenhuma chave, o agente roda em **modo demo com regras** — é assim que a demonstração e os testes funcionam, sem custo. Com `OPENAI_API_KEY` ou `GEMINI_API_KEY` no ambiente, a classificação usa IA; se a chamada falhar, volta automaticamente para as regras, sem quebrar o fluxo.

> **Transparência:** os dados da demonstração são fictícios, o armazenamento é em memória e nenhum cliente real usa este projeto ainda. É uma base demonstrável, pronta para conectar em WhatsApp/API oficial e banco de dados num projeto real.

## Como rodar
```bash
npm install
npm run demo   # processa mensagens de exemplo no terminal
npm run dev    # sobe a API e o painel em http://localhost:3000
npm test       # testes automatizados
```

## API
| Método | Rota | Descrição |
|---|---|---|
| POST | `/api/mensagens` | Recebe `{ cliente, texto, canal? }` e devolve o atendimento classificado |
| GET | `/api/atendimentos` | Lista os atendimentos processados |
| GET | `/api/relatorio` | Resumo por intenção e status |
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
