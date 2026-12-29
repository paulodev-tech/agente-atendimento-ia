import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import os from "os";
import path from "path";
import {
  aplicarModelo,
  carregarConfiguracao,
  CONFIGURACAO_PADRAO,
  listarServicos,
  validarConfiguracao,
} from "./empresa";
import { processarMensagem, respostaPara } from "../services/atendimentoService";
import { atendimentoRepository } from "../repositories/atendimentoRepository";

const barbearia = validarConfiguracao({
  nome: "Barbearia Exemplo",
  horarios: "seg a sáb, das 9h às 19h",
  servicos: [
    { nome: "Corte", preco: 40 },
    { nome: "Barba", preco: 25.5 },
    { nome: "Pigmentação" },
  ],
});

test("valida configuração completa e apara espaços", () => {
  const c = validarConfiguracao({ nome: "  Clínica Exemplo  ", horarios: " 8h às 18h " });
  assert.equal(c.nome, "Clínica Exemplo");
  assert.equal(c.horarios, "8h às 18h");
  assert.deepEqual(c.servicos, []);
  assert.deepEqual(c.mensagens, {});
});

test("configuração inválida aponta o campo errado", () => {
  assert.throws(() => validarConfiguracao({}), /"nome"/);
  assert.throws(() => validarConfiguracao({ nome: "X", servicos: [{ preco: 10 }] }), /servicos\[0\]\.nome/);
  assert.throws(
    () => validarConfiguracao({ nome: "X", servicos: [{ nome: "Corte", preco: -1 }] }),
    /servicos\[0\]\.preco/
  );
  assert.throws(
    () => validarConfiguracao({ nome: "X", mensagens: { saudacao: "oi" } }),
    /mensagens\.saudacao/
  );
});

test("carrega configuração de arquivo JSON; arquivo inválido é erro explícito", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "empresa-"));
  const bom = path.join(dir, "empresa.json");
  fs.writeFileSync(bom, JSON.stringify({ nome: "Oficina Exemplo", servicos: [{ nome: "Revisão", preco: 199.9 }] }));
  assert.equal(carregarConfiguracao(bom).nome, "Oficina Exemplo");

  const quebrado = path.join(dir, "quebrado.json");
  fs.writeFileSync(quebrado, "{ não é json");
  assert.throws(() => carregarConfiguracao(quebrado), /não é um JSON válido/);
  assert.throws(() => carregarConfiguracao(path.join(dir, "nao-existe.json")), /não consegui ler/);
});

test("lista serviços com preço formatado em reais", () => {
  assert.equal(listarServicos(barbearia), "Corte — R$ 40,00; Barba — R$ 25,50; Pigmentação");
  assert.equal(listarServicos(CONFIGURACAO_PADRAO), "");
});

test("aplica placeholders do modelo de mensagem", () => {
  assert.equal(
    aplicarModelo("Oi, {nome}! Aqui é da {empresa}, atendemos {horarios}.", {
      nome: "Maria",
      empresa: "Barbearia Exemplo",
      horarios: "seg a sáb",
    }),
    "Oi, Maria! Aqui é da Barbearia Exemplo, atendemos seg a sáb."
  );
});

test("cumprimento apresenta a empresa configurada, sem escalar", () => {
  const r = respostaPara({ intencao: "cumprimento", confianca: 0.95, fonte: "regras" }, "Maria Silva", barbearia);
  assert.equal(r.status, "aguardando_resposta");
  assert.match(r.resposta, /Aqui é da Barbearia Exemplo\. Como posso ajudar\?/);
});

test("pergunta de preço responde a tabela de serviços da empresa", async () => {
  atendimentoRepository.limpar();
  const a = await processarMensagem({ cliente: "João Pedro", texto: "Quanto custa?" }, barbearia);
  assert.equal(a.intencao, "preco");
  assert.match(a.respostaSugerida, /Corte — R\$\s40,00/);
  assert.match(a.respostaSugerida, /Quer agendar algum deles\?/);
});

test("agendamento sem horário cita o funcionamento e não finge que agendou", () => {
  const r = respostaPara({ intencao: "agendamento", confianca: 0.75, fonte: "regras" }, "Ana Costa", barbearia);
  assert.equal(r.status, "aguardando_resposta");
  assert.match(r.resposta, /Atendemos seg a sáb, das 9h às 19h\./);
});

test("empresa pode trocar o texto de qualquer resposta sem mexer no código", () => {
  const config = validarConfiguracao({
    nome: "Clínica Exemplo",
    mensagens: { confirmacao: "Combinado, {nome}! A {empresa} te espera 10 min antes, tá?" },
  });
  const r = respostaPara({ intencao: "confirmacao", confianca: 0.9, fonte: "regras" }, "Maria Silva", config);
  assert.equal(r.status, "confirmado");
  assert.equal(r.resposta, "Combinado, Maria! A Clínica Exemplo te espera 10 min antes, tá?");
});

test("sem configuração, comportamento genérico continua o mesmo", () => {
  const cumprimento = respostaPara({ intencao: "cumprimento", confianca: 0.95, fonte: "regras" }, "Maria Silva");
  assert.equal(cumprimento.resposta, "Olá, Maria! Como posso ajudar?");
  const preco = respostaPara({ intencao: "preco", confianca: 0.75, fonte: "regras" }, "Maria Silva");
  assert.match(preco.resposta, /Já te passo os valores/);
});

test("empresa fictícia da demonstração é completa e realista", () => {
  const config = carregarConfiguracao(path.join(process.cwd(), "empresa.exemplo.json"));
  assert.equal(config.nome, "Barbearia Navalha & Estilo");
  assert.match(config.horarios ?? "", /seg a sex, das 9h às 19h; sáb, das 8h às 17h/);
  assert.equal(config.servicos.length, 6);
  assert.ok(config.servicos.every((s) => s.preco !== undefined && s.preco > 0));
  assert.match(listarServicos(config), /Corte \+ barba — R\$\s65,00/);
});

test("roteiro da demonstração cobre todos os fluxos com a empresa fictícia", async () => {
  const config = carregarConfiguracao(path.join(process.cwd(), "empresa.exemplo.json"));
  atendimentoRepository.limpar();
  const casos: Array<[string, string, string, string]> = [
    ["Maria Silva", "Bom dia!", "cumprimento", "aguardando_resposta"],
    ["Carlos Lima", "Quanto custa o corte + barba?", "preco", "aguardando_resposta"],
    ["Ana Costa", "Quero marcar um corte essa semana", "agendamento", "aguardando_resposta"],
    ["Maria Silva", "Oi, quero agendar um horário amanhã às 14h", "agendamento", "agendado"],
    ["João Pedro", "Confirmo, estarei aí", "confirmacao", "confirmado"],
    ["Ana Costa", "Preciso cancelar meu horário de amanhã", "cancelamento", "cancelado"],
    ["Fernanda Reis", "Tive um problema, atrasou tudo hoje", "reclamacao", "escalado_humano"],
    ["Roberto Alves", "Vocês têm estacionamento aí perto?", "outro", "escalado_humano"],
  ];
  for (const [cliente, texto, intencao, status] of casos) {
    const a = await processarMensagem({ cliente, texto }, config);
    assert.equal(a.intencao, intencao, texto);
    assert.equal(a.status, status, texto);
  }
  const relatorio = atendimentoRepository.listar();
  assert.equal(relatorio.length, 8);
  assert.equal(relatorio.filter((a) => a.status === "escalado_humano").length, 2);
});
