import { test } from "node:test";
import assert from "node:assert/strict";
import { classificarPorRegras, extrairDiaSemana, extrairHorario } from "./classificadorService";
import { processarMensagem, gerarRelatorio, mensagemSemTextoUtil, respostaPara } from "./atendimentoService";
import { atendimentoRepository } from "../repositories/atendimentoRepository";
import { validarConfiguracao } from "../config/empresa";

// Expediente da empresa fictícia dos testes de horário: domingo fechado.
const barbearia = validarConfiguracao({
  nome: "Barbearia Exemplo",
  horarios: "seg a sex, das 9h às 19h; sáb, das 8h às 17h",
  servicos: [{ nome: "Corte", preco: 40 }],
});
const QUARTA = new Date(2026, 11, 30); // 30/12/2026 é quarta-feira
const SABADO = new Date(2027, 0, 2); // 02/01/2027 é sábado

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

test("extrairHorario entende período do dia como cliente escreve no WhatsApp", () => {
  assert.equal(extrairHorario("pode ser amanhã às 3 da tarde?"), "15:00");
  assert.equal(extrairHorario("quero marcar 8 da manhã"), "08:00");
  assert.equal(extrairHorario("consigo só 7 da noite"), "19:00");
  assert.equal(extrairHorario("duas e meia da tarde tá bom"), "14:30");
  assert.equal(extrairHorario("uma da tarde"), "13:00");
  assert.equal(extrairHorario("3 e meia da tarde"), "15:30");
  assert.equal(extrairHorario("pode ser meio-dia"), "12:00");
  assert.equal(extrairHorario("só meia-noite"), "00:00");
  assert.equal(extrairHorario("15h da tarde"), "15:00");
  // Hora solta sem período é ambígua (3h ou 15h?): não chuta.
  assert.equal(extrairHorario("pode ser às 3?"), undefined);
  assert.equal(extrairHorario("às 15 da manhã"), undefined);
});

test("extrairHorario vale a primeira menção e cumprimento não vira horário", () => {
  assert.equal(extrairHorario("Boa tarde, quero agendar às 14h"), "14:00");
  assert.equal(extrairHorario("pode ser 3 da tarde ou 16h"), "15:00");
  assert.equal(extrairHorario("às 25h não, às 14h"), "14:00");
});

test("agendamento com período do dia agenda e respeita o expediente", () => {
  const dentro = classificarPorRegras("Quero agendar sábado às 3 da tarde", QUARTA);
  assert.equal(dentro.horarioSugerido, "15:00");
  const rDentro = respostaPara(dentro, "Maria Silva", barbearia);
  assert.equal(rDentro.status, "agendado");
  assert.match(rDentro.resposta, /15:00/);

  // Sábado a barbearia fecha às 17h: 6 da tarde (18h) não confirma.
  const fora = classificarPorRegras("Quero agendar sábado às 6 da tarde", QUARTA);
  assert.equal(fora.horarioSugerido, "18:00");
  const rFora = respostaPara(fora, "Maria Silva", barbearia);
  assert.equal(rFora.status, "aguardando_resposta");
  assert.match(rFora.resposta, /no sábado atendemos das 8h às 17h/);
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

test("extrai o dia pedido: nomeado, hoje, amanhã e depois de amanhã", () => {
  assert.deepEqual(extrairDiaSemana("quero agendar sábado às 10h", QUARTA), {
    diaSemana: 6,
    rotulo: "sábado",
  });
  assert.equal(extrairDiaSemana("pode ser segunda-feira às 9h", QUARTA)?.diaSemana, 1);
  assert.deepEqual(extrairDiaSemana("amanhã às 20h", QUARTA), { diaSemana: 4, rotulo: "amanhã" });
  assert.deepEqual(extrairDiaSemana("hoje às 15h", QUARTA), { diaSemana: 3, rotulo: "hoje" });
  // "depois de amanhã" não pode cair no "amanhã" de dentro da frase.
  assert.deepEqual(extrairDiaSemana("depois de amanhã às 10h", QUARTA), {
    diaSemana: 5,
    rotulo: "depois de amanhã",
  });
  assert.equal(extrairDiaSemana("quero agendar às 10h", QUARTA), undefined);
});

test("horário dentro do expediente confirma o agendamento", async () => {
  atendimentoRepository.limpar();
  const sabado = await processarMensagem(
    { cliente: "Maria Silva", texto: "Quero agendar sábado às 10h" },
    barbearia,
    { agora: QUARTA }
  );
  assert.equal(sabado.status, "agendado");
  assert.match(sabado.respostaSugerida, /10:00/);

  const amanha = await processarMensagem(
    { cliente: "Maria Silva", texto: "Quero agendar amanhã às 14h" },
    barbearia,
    { agora: QUARTA }
  );
  assert.equal(amanha.status, "agendado");
});

test("horário fora do expediente não confirma: informa o funcionamento do dia e pede outro", async () => {
  atendimentoRepository.limpar();
  const a = await processarMensagem(
    { cliente: "Maria Silva", texto: "Quero agendar amanhã às 20h" },
    barbearia,
    { agora: QUARTA }
  );
  assert.equal(a.status, "aguardando_resposta");
  assert.match(a.respostaSugerida, /Às 20:00 fica fora do nosso expediente/);
  assert.match(a.respostaSugerida, /amanhã \(quinta-feira\) atendemos das 9h às 19h/);
  assert.match(a.respostaSugerida, /outro dia ou horário/);
  assert.doesNotMatch(a.respostaSugerida, /Agendei/);
});

test("dia fechado é tratado: domingo não confirma e a resposta diz que não abre", async () => {
  atendimentoRepository.limpar();
  const domingo = await processarMensagem(
    { cliente: "João Pedro", texto: "Quero agendar domingo às 10h" },
    barbearia,
    { agora: QUARTA }
  );
  assert.equal(domingo.status, "aguardando_resposta");
  assert.match(domingo.respostaSugerida, /no domingo não abrimos/);

  // Amanhã de sábado é domingo: o rótulo do cliente aparece na resposta.
  const amanha = await processarMensagem(
    { cliente: "João Pedro", texto: "Quero agendar amanhã às 10h" },
    barbearia,
    { agora: SABADO }
  );
  assert.equal(amanha.status, "aguardando_resposta");
  assert.match(amanha.respostaSugerida, /amanhã \(domingo\) não abrimos/);
});

test("limites do expediente: abertura vale, fechamento não", () => {
  const pedido = (horarioSugerido: string) =>
    respostaPara(
      { intencao: "agendamento", confianca: 0.9, fonte: "regras", horarioSugerido, diaSemanaSugerido: 1, rotuloDiaSugerido: "segunda-feira" },
      "Maria Silva",
      barbearia
    );
  assert.equal(pedido("09:00").status, "agendado");
  assert.equal(pedido("18:59").status, "agendado");
  const fechamento = pedido("19:00");
  assert.equal(fechamento.status, "aguardando_resposta");
  assert.match(fechamento.resposta, /na segunda-feira atendemos das 9h às 19h/);
  assert.equal(pedido("08:59").status, "aguardando_resposta");
});

test("sem dia na mensagem, só barra horário fora de todos os dias", async () => {
  atendimentoRepository.limpar();
  const dentro = await processarMensagem(
    { cliente: "Ana Costa", texto: "Quero agendar às 10h" },
    barbearia,
    { agora: QUARTA }
  );
  assert.equal(dentro.status, "agendado");

  const fora = await processarMensagem(
    { cliente: "Ana Costa", texto: "Quero agendar às 23h" },
    barbearia,
    { agora: QUARTA }
  );
  assert.equal(fora.status, "aguardando_resposta");
  assert.match(fora.respostaSugerida, /atendemos seg a sex, das 9h às 19h; sáb, das 8h às 17h/);
});

test("sem horários configurados (ou texto não interpretável), confirma como antes", async () => {
  atendimentoRepository.limpar();
  const semHorarios = validarConfiguracao({ nome: "Oficina Exemplo" });
  const a = await processarMensagem(
    { cliente: "Maria Silva", texto: "Quero agendar sábado às 23h" },
    semHorarios,
    { agora: QUARTA }
  );
  assert.equal(a.status, "agendado");

  const textoLivre = validarConfiguracao({ nome: "Oficina Exemplo", horarios: "horário comercial" });
  const b = await processarMensagem(
    { cliente: "Maria Silva", texto: "Quero agendar sábado às 23h" },
    textoLivre,
    { agora: QUARTA }
  );
  assert.equal(b.status, "agendado");
});

test("reconhece pedido explícito de falar com humano", () => {
  const pedidos = [
    "Quero falar com um atendente, por favor",
    "posso conversar com uma pessoa?",
    "Me passa pra alguém da equipe",
    "preciso de um atendente humano",
    "não quero falar com robô",
    "atendente",
  ];
  for (const texto of pedidos) {
    const c = classificarPorRegras(texto);
    assert.equal(c.intencao, "falar_com_humano", texto);
    assert.ok(c.confianca >= 0.9, texto);
  }
});

test("pedido de humano vence outra intenção; menção a atendente sem pedido, não", () => {
  // Preço/agendamento na mesma mensagem não seguram o cliente no robô.
  assert.equal(
    classificarPorRegras("Quanto custa? Na verdade quero falar com um humano").intencao,
    "falar_com_humano"
  );
  assert.equal(
    classificarPorRegras("Quero agendar às 9h, mas me passa para um atendente").intencao,
    "falar_com_humano"
  );
  // Só citar o atendente não é pedir humano.
  assert.equal(
    classificarPorRegras("O atendente me ligou ontem, quero agendar às 9h").intencao,
    "agendamento"
  );
  assert.equal(classificarPorRegras("Preciso cancelar meu horário").intencao, "cancelamento");
});

test("pedido de humano escala com contexto e conta no relatório", async () => {
  atendimentoRepository.limpar();
  const a = await processarMensagem({
    cliente: "Carlos Lima",
    texto: "Quero falar com um atendente sobre meu horário de sábado",
  });
  assert.equal(a.intencao, "falar_com_humano");
  assert.equal(a.status, "escalado_humano");
  assert.match(a.respostaSugerida, /passo para uma pessoa da nossa equipe/);
  // A mensagem original fica registrada para a equipe continuar com contexto.
  assert.match(a.texto, /horário de sábado/);
  const rel = gerarRelatorio(atendimentoRepository.listar());
  assert.equal(rel.porIntencao.falar_com_humano, 1);
  assert.equal(rel.aguardandoHumano, 1);
});

test("texto de passar para humano é configurável por empresa", () => {
  const config = validarConfiguracao({
    nome: "Barbearia Exemplo",
    mensagens: { falarComHumano: "Pode deixar, {nome}! O pessoal da {empresa} já te chama aqui." },
  });
  const r = respostaPara(
    { intencao: "falar_com_humano", confianca: 0.95, fonte: "regras" },
    "Carlos Lima",
    config
  );
  assert.equal(r.status, "escalado_humano");
  assert.equal(r.resposta, "Pode deixar, Carlos! O pessoal da Barbearia Exemplo já te chama aqui.");
});

test("mensagem só com emoji ou pontuação pede esclarecimento, sem escalar nem confirmar no chute", async () => {
  for (const texto of ["👍👍", "😀", "???", "..."]) {
    assert.equal(mensagemSemTextoUtil(texto), true, texto);
  }
  atendimentoRepository.limpar();
  // "👍" sozinho é ambíguo: não vira confirmação nem chama humano.
  const a = await processarMensagem({ cliente: "Maria Silva", texto: "👍" });
  assert.equal(a.intencao, "outro");
  assert.equal(a.status, "aguardando_resposta");
  assert.match(a.respostaSugerida, /sem texto/);
  assert.match(a.respostaSugerida, /Pode me escrever o que você quer\?/);
  assert.equal(gerarRelatorio(atendimentoRepository.listar()).aguardandoHumano, 0);
});

test("mensagem vazia pede esclarecimento; cliente vazio continua rejeitado", async () => {
  atendimentoRepository.limpar();
  const a = await processarMensagem({ cliente: "Maria Silva", texto: "   " });
  assert.equal(a.status, "aguardando_resposta");
  assert.match(a.respostaSugerida, /Pode me escrever/);
  await assert.rejects(() => processarMensagem({ cliente: "", texto: "Quero agendar às 9h" }));
});

test("emoji acompanhado de texto segue o fluxo normal", async () => {
  assert.equal(mensagemSemTextoUtil("👍 confirmo"), false);
  assert.equal(mensagemSemTextoUtil("quero agendar às 9h 😀"), false);
  atendimentoRepository.limpar();
  const a = await processarMensagem({ cliente: "Maria Silva", texto: "👍 confirmo, estarei aí" });
  assert.equal(a.intencao, "confirmacao");
  assert.equal(a.status, "confirmado");
});
