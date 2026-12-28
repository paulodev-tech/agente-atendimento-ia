import { test } from "node:test";
import assert from "node:assert/strict";
import { classificarPorRegras, extrairHorario } from "./classificadorService";
import { processarMensagem, gerarRelatorio, respostaPara } from "./atendimentoService";
import { atendimentoRepository } from "../repositories/atendimentoRepository";

test("classifica agendamento e extrai horário", () => {
  const c = classificarPorRegras("Quero agendar amanhã às 14h30");
  assert.equal(c.intencao, "agendamento");
  assert.equal(c.horarioSugerido, "14:30");
  assert.equal(c.fonte, "regras");
});

test("cancelamento tem prioridade sobre agendamento", () => {
  const c = classificarPorRegras("Preciso cancelar meu horário de amanhã");
  assert.equal(c.intencao, "cancelamento");
});

test("classifica preço, confirmação e reclamação", () => {
  assert.equal(classificarPorRegras("Quanto custa?").intencao, "preco");
  assert.equal(classificarPorRegras("Confirmo, estarei aí").intencao, "confirmacao");
  assert.equal(classificarPorRegras("Tive um problema, atrasou tudo").intencao, "reclamacao");
});

test("mensagem sem intenção clara cai em outro", () => {
  assert.equal(classificarPorRegras("asdf qwer").intencao, "outro");
});

test("cumprimento isolado não escala: responde curto e puxa o assunto", async () => {
  assert.equal(classificarPorRegras("Bom dia!").intencao, "cumprimento");
  assert.equal(classificarPorRegras("olá").intencao, "cumprimento");
  atendimentoRepository.limpar();
  const a = await processarMensagem({ cliente: "Maria Silva", texto: "Bom dia!" });
  assert.equal(a.status, "aguardando_resposta");
  assert.match(a.respostaSugerida, /Como posso ajudar\?/);
  assert.equal(gerarRelatorio(atendimentoRepository.listar()).aguardandoHumano, 0);
});

test("cumprimento com pedido vale pelo pedido, não pela saudação", () => {
  assert.equal(classificarPorRegras("Bom dia, quero agendar às 9h").intencao, "agendamento");
  assert.equal(classificarPorRegras("Boa tarde, tive um problema").intencao, "reclamacao");
});

test("extrairHorario ignora horário inválido", () => {
  assert.equal(extrairHorario("às 25h"), undefined);
  assert.equal(extrairHorario("sem horário"), undefined);
});

test("reclamação é escalada para humano", () => {
  const r = respostaPara({ intencao: "reclamacao", confianca: 0.9, fonte: "regras" }, "Maria Silva");
  assert.equal(r.status, "escalado_humano");
});

test("confiança baixa escala para humano em vez de responder no chute", async () => {
  const r = respostaPara({ intencao: "outro", confianca: 0.3, fonte: "regras" }, "Maria Silva");
  assert.equal(r.status, "escalado_humano");
  atendimentoRepository.limpar();
  const a = await processarMensagem({ cliente: "Maria Silva", texto: "asdf qwer" });
  assert.equal(a.status, "escalado_humano");
  assert.equal(gerarRelatorio(atendimentoRepository.listar()).aguardandoHumano, 1);
});

test("confiança alta não escala: outro confirmado segue aguardando resposta", () => {
  const r = respostaPara({ intencao: "outro", confianca: 0.9, fonte: "ia" }, "Maria Silva");
  assert.equal(r.status, "aguardando_resposta");
});

test("processa mensagem de ponta a ponta e gera relatório", async () => {
  atendimentoRepository.limpar();
  const a = await processarMensagem({ cliente: "Maria Silva", texto: "Quero agendar às 9h" });
  assert.equal(a.status, "agendado");
  assert.match(a.respostaSugerida, /09:00/);
  await processarMensagem({ cliente: "João", texto: "Quanto custa?" });
  const rel = gerarRelatorio(atendimentoRepository.listar());
  assert.equal(rel.total, 2);
  assert.equal(rel.porIntencao.agendamento, 1);
  assert.equal(rel.porIntencao.preco, 1);
});

test("rejeita mensagem vazia", async () => {
  await assert.rejects(() => processarMensagem({ cliente: "", texto: "" }));
});
