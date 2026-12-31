import { test } from "node:test";
import assert from "node:assert/strict";
import { AtendimentoFuneraria } from "./assinatura";
import { responderDuvidaBoleto } from "./boletos";

// Perguntas reais do tipo que chegou no WhatsApp da empresa em
// 29/12/2026: boleto registrado de R$ 35 aparecendo no aplicativo do
// banco da cliente (DDA), antes da entrega do carnê.

test("boleto que caiu no banco: explica DDA, beneficiário e que é do plano", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder(
    "Aqui é só pra tirar uma dúvida: caiu aqui no meu aplicativo do banco Bradesco um boleto no valor de 35 reais, é sobre o plano?"
  );
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /É do plano mesmo/);
  assert.match(r.resposta, /B L S Serviços Funerários Ltda/);
  assert.match(r.resposta, /DDA/);
  assert.match(r.resposta, /R\$ 35/);
  assert.match(r.resposta, /dois planos paga R\$ 70/);
  assert.match(r.resposta, /uma vez só/);
  assert.match(r.resposta, /comprovante aqui no WhatsApp/);
  assert.match(r.resposta, /sem multa nem juros|Não tem multa nem juros|não tem multa nem juros/);
  assert.match(r.resposta, /60 dias depois do vencimento/);
  assert.doesNotMatch(r.resposta, /me passa (seu|o) CPF|senha|código/);
});

test("notificação de boleto de 35 reais recebe a mesma explicação", () => {
  const r = responderDuvidaBoleto("Recebi uma notificação de boleto de 35 reais");
  assert.equal(r?.intencao, "caiu_no_banco");
  assert.equal(r?.escalarHumano, false);
  assert.match(r!.resposta, /DDA/);
});

test("'é golpe?' tranquiliza sem baixar a guarda: conferir nome e valor", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Apareceu um boleto no meu banco, isso é golpe?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /Não é golpe/);
  assert.match(r.resposta, /B L S Serviços Funerários Ltda/);
  assert.match(r.resposta, /não reconhecer o boleto, não pague/);
  assert.match(r.resposta, /\(33\) 99929-9597/);
  assert.match(r.resposta, /Nunca pedimos senha nem código/);
});

test("pode pagar pelo aplicativo, uma vez só, com comprovante para a baixa", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Posso pagar pelo aplicativo do banco?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /Pode sim/);
  assert.match(r.resposta, /mesmo do carnê/);
  assert.match(r.resposta, /uma vez só/);
  assert.match(r.resposta, /comprovante/);
  assert.match(r.resposta, /60 dias/);
});

test("já paguei pelo aplicativo: pede comprovante e não confirma baixa", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Já paguei pelo aplicativo, e agora?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /comprovante aqui no WhatsApp/);
  assert.match(r.resposta, /não consigo confirmar a baixa/);
  assert.match(r.resposta, /não precisa pagar o mesmo mês de novo/);
  assert.doesNotMatch(r.resposta, /baixa (feita|confirmada|realizada)/);
});

test("dúvida de baixa específica escala para a equipe conferir", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Paguei o boleto ontem, já deu baixa aí?");
  assert.equal(r.escalado, true);
  assert.equal(r.motivoEscalacao, "pagamento_boleto");
  assert.match(r.resposta, /passei seu caso para nossa equipe/);
  assert.match(r.resposta, /Não precisa pagar de novo/);
  assert.doesNotMatch(r.resposta, /baixa (feita|confirmada|realizada)/);
});

test("pagamento duplicado escala, sem prometer estorno automático", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Paguei duas vezes: uma pelo aplicativo e outra no carnê");
  assert.equal(r.escalado, true);
  assert.equal(r.motivoEscalacao, "pagamento_boleto");
  assert.match(r.resposta, /equipe conferir os dois pagamentos/);
  assert.match(r.resposta, /comprovantes/);
  assert.doesNotMatch(r.resposta, /estorno automático|devolvemos|reembols/);
});

test("vencimento antigo: explica a mudança para o dia 10 e não pagar o cancelado", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("O boleto está com vencimento antigo, dia 5. Pago esse?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /antes do dia 10/);
  assert.match(r.resposta, /dia 10 de cada mês/);
  assert.match(r.resposta, /cancelados e não devem ser pagos/);
  assert.match(r.resposta, /valem os novos/);
  assert.match(r.resposta, /\(33\) 99929-9597/);
});

test("não reconheço esse boleto: não pagar e equipe confere", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Não reconheço esse boleto que apareceu aqui");
  assert.equal(r.escalado, true);
  assert.equal(r.motivoEscalacao, "pagamento_boleto");
  assert.match(r.resposta, /não pague por enquanto/);
  assert.match(r.resposta, /B L S Serviços Funerários Ltda/);
  assert.match(r.resposta, /plantão é 24 horas: \(33\) 99929-9597/);
  assert.doesNotMatch(r.resposta, /me passa (seu|o) CPF/);
});

test("dúvida de boleto no meio da coleta responde e retoma a pergunta aberta", () => {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o plano Essencial");
  ia.responder("Maria Exemplo da Silva");
  const r = ia.responder("Caiu um boleto de 35 reais no meu banco, é do plano?");
  assert.equal(r.escalado, false);
  assert.equal(r.estado, "coletando");
  assert.match(r.resposta, /É do plano mesmo/);
  assert.match(r.resposta, /Voltando à assinatura: me passa o CPF do titular/);
  // A coleta continua de onde parou, sem pular etapa.
  assert.match(ia.responder("529.982.247-25").resposta, /cidade/);
});

test("forma de pagamento 'boleto com Pix' na coleta não vira dúvida de DDA", () => {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o plano Essencial");
  ia.responder("Maria Exemplo da Silva");
  ia.responder("529.982.247-25");
  ia.responder("Bom Jesus do Galho");
  ia.responder("(33) 90000-0000");
  ia.responder("nenhum");
  const r = ia.responder("boleto com Pix");
  assert.equal(r.escalado, false);
  assert.equal(r.estado, "aguardando_confirmacao");
  assert.match(r.resposta, /Confere comigo/);
  assert.doesNotMatch(r.resposta, /DDA/);
});

test("dúvida de boleto depois da confirmação não duplica protocolo nem intenção", () => {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o plano Essencial");
  ia.responder("Maria Exemplo da Silva");
  ia.responder("529.982.247-25");
  ia.responder("Bom Jesus do Galho");
  ia.responder("(33) 90000-0000");
  ia.responder("nenhum");
  ia.responder("boleto com Pix");
  const confirmacao = ia.responder("sim");
  assert.equal(confirmacao.protocoloTeste, "TESTE-0001");
  const duvida = ia.responder("Recebi notificação de boleto de 35 reais, é do plano?");
  assert.equal(duvida.escalado, false);
  assert.equal(duvida.protocoloTeste, undefined);
  assert.equal(ia.intencoesTeste.length, 1);
  // Confirmar de novo continua devolvendo o mesmo protocolo, sem duplicar.
  const repetida = ia.responder("sim");
  assert.equal(repetida.protocoloTeste, "TESTE-0001");
  assert.equal(ia.intencoesTeste.length, 1);
});

test("urgência e pedido de humano vencem a dúvida de boleto", () => {
  const ia = new AtendimentoFuneraria();
  const urgencia = ia.responder("Meu pai faleceu e também caiu um boleto no banco");
  assert.equal(urgencia.escalado, true);
  assert.equal(urgencia.motivoEscalacao, "falecimento");

  const ia2 = new AtendimentoFuneraria();
  const humano = ia2.responder("Quero falar com um atendente sobre esse boleto que caiu no banco");
  assert.equal(humano.escalado, true);
  assert.equal(humano.motivoEscalacao, "pedido_humano");
});

test("mensagem sem relação com boleto não é capturada", () => {
  assert.equal(responderDuvidaBoleto("Quanto custa o plano de vocês?"), null);
  assert.equal(responderDuvidaBoleto("Quero assinar o plano Essencial"), null);
  assert.equal(responderDuvidaBoleto("Bom dia!"), null);
});
