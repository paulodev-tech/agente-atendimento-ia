import { test } from "node:test";
import assert from "node:assert/strict";
import { AtendimentoFuneraria } from "./assinatura";
import { assuntoForaDaFuneraria, responderDuvidaFuneraria } from "./duvidas";

// Cobertura ampla pedida pelo Paulo em 01/01/2027: a IA responde tudo
// sobre a funerária/planos/convênios e corta assunto sem relação.

function pergunta(texto: string) {
  return new AtendimentoFuneraria().responder(texto);
}

test("idade máxima: não tem, e apresenta os planos", () => {
  const r = pergunta("Qual é a idade máxima para entrar no plano?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /Não temos idade máxima/);
  assert.match(r.resposta, /Essencial: R\$ 35,00\/mês/);
  // Sem bloco de carência anexado: o cliente não perguntou dela.
  assert.doesNotMatch(r.resposta, /carência|90 dias/);
});

test("sogros/agregados só no Premium, com limite de 8", () => {
  const r = pergunta("Posso colocar minha sogra como dependente?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /Premium/);
  assert.match(r.resposta, /até 8 dependentes/);
  assert.match(r.resposta, /R\$ 89,90/);
});

test("quantos dependentes por plano", () => {
  const r = pergunta("Quantos dependentes cada plano cobre?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /Essencial cobre o titular \+ até 3/);
  assert.match(r.resposta, /Familiar \+ até 5/);
  assert.match(r.resposta, /Premium \+ até 8/);
});

test("carência: 90 dias morte natural, imediata em acidente", () => {
  const r = pergunta("Se eu assinar hoje e acontecer um acidente amanhã, já vale?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /90 dias/);
  assert.match(r.resposta, /acidente, a cobertura é imediata/);
});

test("traslado por plano: 200, 500 e 650 km", () => {
  const r = pergunta("O traslado é de quantos km?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /200 km/);
  assert.match(r.resposta, /500 km/);
  assert.match(r.resposta, /650 km/);
  // Sem bloco de carência anexado: o cliente não perguntou dela.
  assert.doesNotMatch(r.resposta, /carência|90 dias/);
});

test("carência só aparece quando perguntam dela (pergunta direta continua respondida)", () => {
  const r = pergunta("Qual é a carência do plano? Quanto tempo espero para usar?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /carência é de 90 dias/);
  assert.match(r.resposta, /acidente, a cobertura é imediata/);
});

test("velório e urna por plano", () => {
  const r = pergunta("Quantas horas de velório o plano tem? E a urna?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /12 horas no Essencial/);
  assert.match(r.resposta, /24 horas no Familiar e no Premium/);
  assert.match(r.resposta, /madeira nobre no Premium/);
});

test("kit lanche e taxa de sepultamento inclusos em todos", () => {
  const r = pergunta("O kit lanche e a taxa de sepultamento estão inclusos?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /inclusos em todos os planos/);
});

test("o que o plano cobre: resumo completo com carência", () => {
  const r = pergunta("O que o plano cobre?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /kit lanche e taxa de sepultamento/);
  assert.match(r.resposta, /90 dias/);
});

test("trocar de plano escala para a equipe conferir, sem executar sozinha", () => {
  const r = pergunta("Quero trocar meu plano para o Premium");
  assert.equal(r.escalado, true);
  assert.equal(r.motivoEscalacao, "atendimento_equipe");
  assert.match(r.resposta, /passei seu caso para nossa equipe/);
});

test("cancelar plano escala para a equipe, sem prometer prazo", () => {
  const r = pergunta("Quero cancelar meu plano");
  assert.equal(r.escalado, true);
  assert.equal(r.motivoEscalacao, "atendimento_equipe");
  assert.match(r.resposta, /cancelamento é feito com a nossa equipe/);
  assert.doesNotMatch(r.resposta, /cancelado|cancelei/);
});

test("atraso: sem multa/juros até 60 dias, depois suspensão", () => {
  const r = pergunta("E se eu atrasar a mensalidade, tem multa?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /não tem multa nem juros/);
  assert.match(r.resposta, /60 dias/);
  assert.match(r.resposta, /suspenso/);
});

test("convênios: cidades e contagens, desconto no balcão, sem percentual", () => {
  const r = pergunta("Como funciona o convênio? Tem parceiro em Caratinga?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /37 parceiros/);
  assert.match(r.resposta, /26 em Caratinga/);
  assert.match(r.resposta, /5 em Bom Jesus do Galho/);
  assert.match(r.resposta, /3 em Pingo D'Água/);
  assert.match(r.resposta, /3 em Córrego Novo/);
  assert.match(r.resposta, /desconto direto/);
  assert.doesNotMatch(r.resposta, /\d+\s?%/);
});

test("especialidades dos convênios em geral, sem inventar parceiro", () => {
  const r = pergunta("Tem médico e laboratório no convênio?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /médicos, laboratórios, farmácias, odontologia/);
  assert.doesNotMatch(r.resposta, /Dr\.|Dra\.|Clínica [A-Z]/);
});

test("carteirinha: Familiar e Premium, desconto apresentando no parceiro", () => {
  const r = pergunta("Como uso a carteirinha?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /Familiar e Premium/);
  assert.match(r.resposta, /apresenta nos parceiros/);
});

test("assinatura só pelo WhatsApp; site é vitrine", () => {
  const r = pergunta("Dá pra assinar pelo site?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /só pelo WhatsApp/);
  assert.match(r.resposta, /assistencialbomjesus\.app/);
});

test("formas de pagamento: boleto com Pix ou Pix Automático, sem cartão", () => {
  const r = pergunta("Posso pagar no cartão de crédito?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /boleto com Pix/);
  assert.match(r.resposta, /Pix Automático/);
  assert.match(r.resposta, /Não trabalhamos com cartão/);
  assert.doesNotMatch(r.resposta, /Mercado Pago/);
});

test("endereços das duas unidades e plantão", () => {
  const r = pergunta("Onde fica a funerária?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /Rua Vital Martins Bueno, 776, Centro/);
  assert.match(r.resposta, /Rua Minas Gerais, 40, São Sebastião/);
  assert.match(r.resposta, /\(33\) 99929-9597/);
});

test("horário e plantão 24 horas todos os dias", () => {
  const r = pergunta("Vocês atendem de madrugada e no domingo?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /24 horas, todos os dias/);
  assert.match(r.resposta, /\(33\) 99929-9597/);
});

test("site e Instagram oficiais", () => {
  const r = pergunta("Qual é o site e o Instagram de vocês?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /assistencialbomjesus\.app/);
  assert.match(r.resposta, /@assistencialbomjesus/);
});

test("entrega do carnê: organizando, aviso no WhatsApp, sem inventar data", () => {
  const r = pergunta("E quando vocês vão entregar o carnê?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /organizando a entrega dos carnês de 2027/);
  assert.match(r.resposta, /avisar aqui no WhatsApp/);
  assert.match(r.resposta, /não precisa esperar o carnê/);
  assert.doesNotMatch(r.resposta, /\d{2}\/\d{2}|dia \d+ de (janeiro|fevereiro)/);
});

test("segunda via de boleto escala para a equipe emitir", () => {
  const r = pergunta("Perdi meu boleto, preciso de segunda via");
  assert.equal(r.escalado, true);
  assert.equal(r.motivoEscalacao, "pagamento_boleto");
  assert.match(r.resposta, /passei seu caso para nossa equipe/);
});

test("assunto fora da funerária é cortado educadamente, sem responder o tema", () => {
  for (const texto of [
    "Quem ganhou o jogo do Cruzeiro ontem?",
    "Me passa uma receita de bolo de cenoura",
    "Vai chover amanhã? Qual a previsão do tempo?",
    "Me conta uma piada",
    "Quanto é 25 mais 37?",
    "Vocês estão contratando? Quero mandar meu currículo",
  ]) {
    const r = pergunta(texto);
    assert.equal(r.escalado, false, texto);
    assert.match(r.resposta, /só consigo ajudar com assuntos da Funerária/, texto);
    assert.match(r.resposta, /planos, convênios, boletos/, texto);
  }
  assert.equal(assuntoForaDaFuneraria("Quanto custa o plano?"), false);
  assert.equal(responderDuvidaFuneraria("Quem ganhou o jogo?"), null);
});

test("mensagem ambígua de serviço continua escalando como não entendida", () => {
  const r = pergunta("Vocês vendem flores para casamento?");
  assert.equal(r.escalado, true);
  assert.equal(r.motivoEscalacao, "nao_entendido");
});

test("dúvida no meio da coleta responde e retoma a pergunta aberta", () => {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o plano Essencial");
  const r = ia.responder("Antes, qual é a idade máxima do plano?");
  assert.equal(r.escalado, false);
  assert.equal(r.estado, "coletando");
  assert.match(r.resposta, /Não temos idade máxima/);
  assert.match(r.resposta, /Voltando à assinatura: me passa seu nome completo/);
  // A coleta continua de onde parou.
  assert.match(ia.responder("Maria Exemplo da Silva").resposta, /CPF/);
});

test("assunto fora no meio da coleta corta e retoma, sem perder a assinatura", () => {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o plano Familiar");
  ia.responder("Maria Exemplo da Silva");
  const r = ia.responder("Quem ganhou o jogo ontem?");
  assert.equal(r.escalado, false);
  assert.equal(r.estado, "coletando");
  assert.match(r.resposta, /só consigo ajudar com assuntos da Funerária/);
  assert.match(r.resposta, /Voltando à assinatura: me passa o CPF/);
  assert.match(ia.responder("529.982.247-25").resposta, /cidade/);
});

test("resposta da coleta não é capturada como dúvida nem como corte", () => {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o plano Essencial");
  assert.match(ia.responder("Maria Exemplo da Silva").resposta, /CPF/);
  assert.match(ia.responder("529.982.247-25").resposta, /cidade/);
  assert.match(ia.responder("Bom Jesus do Galho").resposta, /WhatsApp de contato/);
  assert.match(ia.responder("(33) 90000-0000").resposta, /dependentes/);
  assert.match(ia.responder("nenhum").resposta, /boleto com Pix/);
  const resumo = ia.responder("Pix Automático");
  assert.equal(resumo.estado, "aguardando_confirmacao");
  assert.match(resumo.resposta, /Confere comigo/);
});

test("urgência, humano e reclamação continuam vencendo qualquer dúvida", () => {
  assert.equal(pergunta("Meu pai faleceu, qual o preço do plano?").motivoEscalacao, "falecimento");
  assert.equal(pergunta("Quero falar com um atendente sobre o convênio").motivoEscalacao, "pedido_humano");
  assert.equal(pergunta("Isso é um descaso com o convênio").motivoEscalacao, "reclamacao");
});
