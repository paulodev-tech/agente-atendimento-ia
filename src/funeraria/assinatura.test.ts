import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import {
  AtendimentoFuneraria,
  cpfValido,
  enviarLembreteMensal,
  normalizarTelefoneBrasileiro,
  PLANOS_FUNERARIA,
  textoLembreteMensal,
} from "./assinatura";
import { carregarConfiguracao } from "../config/empresa";
import { EnviadorSimulado } from "../whatsapp/enviador";

// Dados 100% fictícios. CPF de exemplo com dígito verificador válido,
// usado só para testar a validação — não é de cliente nenhum.
const CPF_FICTICIO_VALIDO = "529.982.247-25";
const CPF_FICTICIO_INVALIDO = "529.982.247-24";

test("configuração da funerária carrega no formato do agente, sem quebrar as existentes", () => {
  const config = carregarConfiguracao(path.join(process.cwd(), "empresa.funeraria.json"));
  assert.equal(config.nome, "Funerária e Assistencial Bom Jesus");
  assert.deepEqual(
    config.servicos.map((s) => s.preco),
    [35, 59.9, 89.9]
  );
  // A configuração de demonstração continua carregando igual.
  const demo = carregarConfiguracao(path.join(process.cwd(), "empresa.exemplo.json"));
  assert.equal(demo.nome, "Barbearia Navalha & Estilo");
});

test("saudação isolada responde sem escalar", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Bom dia!");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /Funerária e Assistencial Bom Jesus/);
  assert.match(r.resposta, /Como posso ajudar/);
});

test("dúvida de plano apresenta os três preços fechados e a carência", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Quanto custa o plano de vocês?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /Essencial: R\$\s?35,00\/mês/);
  assert.match(r.resposta, /Familiar: R\$\s?59,90\/mês/);
  assert.match(r.resposta, /Premium: R\$\s?89,90\/mês/);
  assert.match(r.resposta, /carência é de 90 dias/);
  assert.match(r.resposta, /acidente, a cobertura é imediata/);
  assert.match(r.resposta, /até 3 dependentes/);
  assert.match(r.resposta, /traslado até 200 km/);
  assert.match(r.resposta, /traslado até 500 km/);
  assert.match(r.resposta, /traslado até 650 km/);
  assert.match(r.resposta, /kit lanche e taxa de sepultamento/);
  assert.doesNotMatch(r.resposta, /idade máxima|65 anos|75 anos/);
});

test("convênio é desconto direto no parceiro, sem percentual inventado", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Como funciona o convênio? Tem quantos por cento de desconto?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /carteirinha/);
  assert.match(r.resposta, /desconto direto lá no parceiro/);
  assert.doesNotMatch(r.resposta, /\d+\s?%/);
});

test("assinatura Essencial completa com 3 dependentes registra intenção de teste", () => {
  const ia = new AtendimentoFuneraria();
  assert.match(ia.responder("Quero assinar o plano Essencial").resposta, /nome completo/);
  assert.match(ia.responder("Maria Exemplo da Silva").resposta, /CPF/);
  assert.match(ia.responder(CPF_FICTICIO_VALIDO).resposta, /cidade/);
  assert.match(ia.responder("Bom Jesus do Galho").resposta, /WhatsApp de contato/);
  assert.match(ia.responder("+55 33 90000-0000").resposta, /Anotado: \(33\) 90000-0000/);
  assert.match(ia.responder("João Exemplo da Silva").resposta, /1 de 3/);
  assert.match(ia.responder("Ana Exemplo da Silva").resposta, /2 de 3/);
  assert.match(ia.responder("Pedro Exemplo da Silva").resposta, /completou os 3 dependentes/);
  assert.match(ia.responder("pronto").resposta, /boleto com Pix/);
  const resumo = ia.responder("boleto com Pix");
  assert.match(resumo.resposta, /Plano: Essencial/);
  assert.match(resumo.resposta, /Maria Exemplo da Silva/);
  assert.match(resumo.resposta, /WhatsApp de contato: \(33\) 90000-0000/);
  assert.match(resumo.resposta, /João Exemplo da Silva, Ana Exemplo da Silva, Pedro Exemplo da Silva/);
  const fim = ia.responder("sim");
  assert.equal(fim.estado, "concluido_teste");
  assert.equal(fim.protocoloTeste, "TESTE-0001");
  assert.equal(ia.intencoesTeste.length, 1);
  assert.deepEqual(
    {
      planoId: ia.intencoesTeste[0].planoId,
      quantidadeDependentes: ia.intencoesTeste[0].quantidadeDependentes,
      formaPagamento: ia.intencoesTeste[0].formaPagamento,
      modo: ia.intencoesTeste[0].modo,
    },
    { planoId: "essencial", quantidadeDependentes: 3, formaPagamento: "boleto_pix", modo: "teste" }
  );
  // Registro de teste não guarda dado pessoal nenhum.
  assert.doesNotMatch(JSON.stringify(ia.intencoesTeste), /Maria|529|90000/);
});

test("quarto dependente no Essencial é recusado e oferece o Familiar", () => {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o Essencial");
  ia.responder("Maria Exemplo da Silva");
  ia.responder(CPF_FICTICIO_VALIDO);
  ia.responder("Pingo D'Água");
  ia.responder("(33) 90000-0000");
  ia.responder("João Exemplo da Silva");
  ia.responder("Ana Exemplo da Silva");
  ia.responder("Pedro Exemplo da Silva");
  const recusa = ia.responder("Lucas Exemplo da Silva");
  assert.equal(recusa.escalado, false);
  assert.match(recusa.resposta, /cobre até 3 dependentes/);
  assert.match(recusa.resposta, /Familiar/);
  // Trocar de plano destrava a inclusão, sem perder quem já entrou.
  assert.match(ia.responder("trocar para Familiar").resposta, /Trocado para o plano Familiar/);
  assert.match(ia.responder("Lucas Exemplo da Silva").resposta, /4 de 5/);
});

test("CPF inválido é recusado e pede de novo, sem escalar", () => {
  assert.equal(cpfValido(CPF_FICTICIO_VALIDO), true);
  assert.equal(cpfValido(CPF_FICTICIO_INVALIDO), false);
  assert.equal(cpfValido("111.111.111-11"), false);
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o plano Familiar");
  ia.responder("Maria Exemplo da Silva");
  const r = ia.responder(CPF_FICTICIO_INVALIDO);
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /CPF não conferiu/);
  assert.match(ia.responder(CPF_FICTICIO_VALIDO).resposta, /cidade/);
});

test("telefone brasileiro: aceita formatos comuns e normaliza para conferência", () => {
  // Números fictícios, só para testar a validação.
  for (const bruto of ["(33) 90000-0000", "33 900000000", "+55 33 90000-0000", "5533900000000", "0 33 90000-0000"]) {
    const tel = normalizarTelefoneBrasileiro(bruto);
    assert.equal(tel?.exibicao, "(33) 90000-0000", bruto);
    assert.equal(tel?.tipo, "celular", bruto);
    assert.equal(tel?.e164, "+5533900000000", bruto);
  }
  const fixo = normalizarTelefoneBrasileiro("(33) 3000-0000");
  assert.equal(fixo?.tipo, "fixo");
  assert.equal(fixo?.exibicao, "(33) 3000-0000");
  // Sem DDD é aceito como informado, sem inventar a região.
  const semDdd = normalizarTelefoneBrasileiro("90000-0000");
  assert.equal(semDdd?.exibicao, "90000-0000");
  assert.equal(semDdd?.e164, undefined);
});

test("telefone brasileiro: recusa DDD inexistente, celular sem o 9 e texto qualquer", () => {
  assert.equal(normalizarTelefoneBrasileiro("(20) 90000-0000"), null); // DDD não existe
  assert.equal(normalizarTelefoneBrasileiro("(33) 80000-0000"), null); // 9 dígitos sem começar com 9
  assert.equal(normalizarTelefoneBrasileiro("(33) 9000-0000"), null); // celular antigo, sem o 9
  assert.equal(normalizarTelefoneBrasileiro("(33) 99999-9999"), null); // repetido
  assert.equal(normalizarTelefoneBrasileiro("meu numero e esse ai"), null);
  assert.equal(normalizarTelefoneBrasileiro("123"), null);
});

test("telefone de contato inválido pede correção sem escalar nem avançar a coleta", () => {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o plano Familiar");
  ia.responder("Maria Exemplo da Silva");
  ia.responder(CPF_FICTICIO_VALIDO);
  ia.responder("Bom Jesus do Galho");
  const r = ia.responder("123");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /não conferiu/);
  assert.match(r.resposta, /com DDD/);
  // Corrigido, a coleta segue para os dependentes com o número formatado.
  const ok = ia.responder("33 900000000");
  assert.match(ok.resposta, /Anotado: \(33\) 90000-0000/);
  assert.match(ok.resposta, /até 5 dependentes/);
});

test("falecimento escala na hora, com acolhimento e sem vender plano", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Meu pai faleceu agora, preciso de ajuda");
  assert.equal(r.escalado, true);
  assert.equal(r.motivoEscalacao, "falecimento");
  assert.match(r.resposta, /Sinto muito pela sua perda/);
  assert.match(r.resposta, /\(33\) 99929-9597/);
  assert.doesNotMatch(r.resposta, /R\$|assinar|plano Essencial/);
});

test("dúvida de carência com 'morte natural' não é confundida com falecimento", () => {
  const ia = new AtendimentoFuneraria();
  const r = ia.responder("Qual é a carência para morte natural?");
  assert.equal(r.escalado, false);
  assert.match(r.resposta, /90 dias/);
});

test("pedido de atendente humano escala na hora, mesmo no meio da coleta", () => {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o Premium");
  ia.responder("Maria Exemplo da Silva");
  const r = ia.responder("Quero falar com um atendente");
  assert.equal(r.escalado, true);
  assert.equal(r.motivoEscalacao, "pedido_humano");
  assert.equal(ia.intencoesTeste.length, 0);
});

test("reclamação e mensagem não entendida escalam para humano", () => {
  const reclamacao = new AtendimentoFuneraria().responder("Isso é um descaso, quero reclamar");
  assert.equal(reclamacao.escalado, true);
  assert.equal(reclamacao.motivoEscalacao, "reclamacao");

  const naoEntendido = new AtendimentoFuneraria().responder("Vocês vendem flores para casamento?");
  assert.equal(naoEntendido.escalado, true);
  assert.equal(naoEntendido.motivoEscalacao, "nao_entendido");
});

test("lembrete mensal simulado: texto pronto e nenhum envio real", async () => {
  const plano = PLANOS_FUNERARIA[0];
  const texto = textoLembreteMensal({
    nome: "Maria Exemplo da Silva",
    plano,
    vencimento: "10/02/2027",
    formaPagamento: "boleto_pix",
    linkBoleto: "https://exemplo.invalid/boleto-teste",
    codigoPix: "000201pix-de-teste",
  });
  assert.match(texto, /plano Essencial: R\$\s?35,00/);
  assert.match(texto, /vencimento em 10\/02\/2027/);
  assert.match(texto, /baixa é automática/);

  const automatico = textoLembreteMensal({
    nome: "Maria Exemplo da Silva",
    plano,
    vencimento: "10/02/2027",
    formaPagamento: "pix_automatico",
  });
  assert.match(automatico, /Pix Automático/);
  assert.match(automatico, /Não precisa fazer nada/);

  const enviador = new EnviadorSimulado();
  const envio = await enviarLembreteMensal("5500000000000", texto, enviador);
  assert.equal(envio.simulado, true);
  assert.equal(enviador.enviadas.length, 1);
});

test("arquivo de configuração não cita percentual de convênio nem preço antigo", () => {
  const bruto = fs.readFileSync(path.join(process.cwd(), "empresa.funeraria.json"), "utf-8");
  assert.doesNotMatch(bruto, /39[.,]90/);
  assert.doesNotMatch(bruto, /\d+\s?%/);
  assert.match(bruto, /até 3 dependentes/);
  assert.doesNotMatch(bruto, /idade máxima|65 anos|75 anos/);
});
