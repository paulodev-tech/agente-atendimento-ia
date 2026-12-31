import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EntregadorHttpSistema,
  EntregadorSimuladoSistema,
  montarPayloadAssinatura,
  validarPayloadAssinatura,
  type PayloadAssinaturaSistema,
} from "./payload-sistema";
import { AtendimentoFuneraria } from "./assinatura";

// Dados 100% fictícios. CPF de exemplo com dígito verificador válido,
// usado só para testar a validação — não é de cliente nenhum.
const CPF_FICTICIO = "529.982.247-25";

function payloadValido(): PayloadAssinaturaSistema {
  return montarPayloadAssinatura({
    protocolo: "TESTE-0001",
    nome: "Maria Exemplo da Silva",
    cpf: CPF_FICTICIO,
    telefone: "(33) 90000-0000",
    cidade: "Bom Jesus do Galho",
    dependentes: ["João Exemplo da Silva", "Ana Exemplo da Silva"],
    planoId: "essencial",
    formaPagamento: "boleto_pix",
    dataInicio: "2027-01-15",
  });
}

function conversaCompleta(): AtendimentoFuneraria {
  const ia = new AtendimentoFuneraria();
  ia.responder("Quero assinar o plano Essencial");
  ia.responder("Maria Exemplo da Silva");
  ia.responder(CPF_FICTICIO);
  ia.responder("Bom Jesus do Galho");
  ia.responder("+55 33 90000-0000");
  ia.responder("João Exemplo da Silva");
  ia.responder("Ana Exemplo da Silva");
  ia.responder("Pedro Exemplo da Silva");
  ia.responder("pronto");
  ia.responder("boleto com Pix");
  return ia;
}

test("conversa fictícia completa confirma e monta o payload do contrato", () => {
  const ia = conversaCompleta();
  const fim = ia.responder("sim");
  assert.equal(fim.estado, "concluido_teste");
  assert.equal(fim.protocoloTeste, "TESTE-0001");
  assert.ok(fim.payloadSistema);
  const { dataInicio, ...payload } = fim.payloadSistema;
  assert.deepEqual(payload, {
    referenciaExterna: "whatsapp-teste-TESTE-0001",
    origem: "whatsapp",
    modo: "teste",
    protocolo: "TESTE-0001",
    nome: "Maria Exemplo da Silva",
    cpf: "52998224725",
    telefone: "+5533900000000",
    cidade: "Bom Jesus do Galho",
    dependentes: [
      { nome: "João Exemplo da Silva" },
      { nome: "Ana Exemplo da Silva" },
      { nome: "Pedro Exemplo da Silva" },
    ],
    planoId: "essencial",
    formaPagamento: "boleto_pix",
    diaVencimento: 10,
  });
  // Data de início é hoje, no formato do contrato.
  assert.match(dataInicio, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(ia.ultimoPayloadSistema, fim.payloadSistema);
  // O payload montado passa na própria validação, e a intenção registrada
  // continua só agregada, sem dado pessoal.
  assert.deepEqual(validarPayloadAssinatura(fim.payloadSistema), fim.payloadSistema);
  assert.doesNotMatch(JSON.stringify(ia.intencoesTeste), /Maria|529|90000/);
});

test("montar normaliza CPF, telefone e referência; validar aceita exibição", () => {
  const payload = payloadValido();
  assert.equal(payload.cpf, "52998224725");
  assert.equal(payload.telefone, "+5533900000000");
  assert.equal(payload.referenciaExterna, "whatsapp-teste-TESTE-0001");
  assert.equal(payload.diaVencimento, 10);
  // Telefone em exibição também é do contrato e sai normalizado em e164.
  const validado = validarPayloadAssinatura({ ...payload, telefone: "(33) 90000-0000" });
  assert.equal(validado.telefone, "+5533900000000");
});

test("validações recusam campo inválido com erro claro, campo a campo", () => {
  const base = payloadValido();
  const casos: Array<[Record<string, unknown>, RegExp]> = [
    [{ planoId: "basico" }, /campo "planoId"/],
    [{ formaPagamento: "cartao" }, /campo "formaPagamento"/],
    [{ cpf: "52998224724" }, /campo "cpf".*dígitos verificadores/],
    [{ cpf: CPF_FICTICIO }, /campo "cpf".*11 dígitos/],
    [{ telefone: "123" }, /campo "telefone"/],
    [{ telefone: "(20) 90000-0000" }, /campo "telefone"/], // DDD inexistente
    [{ referenciaExterna: "whatsapp teste 1" }, /campo "referenciaExterna".*espaços/],
    [{ referenciaExterna: "" }, /campo "referenciaExterna"/],
    [{ dataInicio: "15/01/2027" }, /campo "dataInicio".*AAAA-MM-DD/],
    [{ dataInicio: "2027-02-30" }, /campo "dataInicio".*não é uma data/],
    [{ diaVencimento: 5 }, /campo "diaVencimento".*10/],
    [{ origem: "site" }, /campo "origem"/],
    [{ modo: "producao" }, /campo "modo"/],
    [{ nome: "Maria" }, /campo "nome".*nome completo/],
    [{ cidade: "" }, /campo "cidade"/],
    [{ dependentes: [{ nome: "João" }] }, /campo "dependentes\[0\]\.nome"/],
    [{ dependentes: "João Exemplo da Silva" }, /campo "dependentes"/],
  ];
  for (const [alteracao, erro] of casos) {
    assert.throws(
      () => validarPayloadAssinatura({ ...base, ...alteracao }),
      erro,
      JSON.stringify(alteracao)
    );
  }
  assert.throws(() => validarPayloadAssinatura(null), /precisa ser um objeto/);
  assert.throws(() => validarPayloadAssinatura("payload"), /precisa ser um objeto/);
});

test("limite de dependentes do plano é regra no payload também", () => {
  const quatro = [
    "João Exemplo da Silva",
    "Ana Exemplo da Silva",
    "Pedro Exemplo da Silva",
    "Lucas Exemplo da Silva",
  ];
  // Essencial cobre até 3: o quarto recusa já na montagem.
  assert.throws(
    () =>
      montarPayloadAssinatura({
        protocolo: "TESTE-0002",
        nome: "Maria Exemplo da Silva",
        cpf: CPF_FICTICIO,
        telefone: "(33) 90000-0000",
        cidade: "Bom Jesus do Galho",
        dependentes: quatro,
        planoId: "essencial",
        formaPagamento: "pix_automatico",
      }),
    /campo "dependentes".*Essencial cobre até 3/
  );
  // Os mesmos 4 cabem no Familiar (até 5); 8 cabem no Premium, 9 não.
  const familiar = montarPayloadAssinatura({
    protocolo: "TESTE-0002",
    nome: "Maria Exemplo da Silva",
    cpf: CPF_FICTICIO,
    telefone: "(33) 90000-0000",
    cidade: "Bom Jesus do Galho",
    dependentes: quatro,
    planoId: "familiar",
    formaPagamento: "pix_automatico",
  });
  assert.equal(familiar.dependentes.length, 4);
  const oito = Array.from({ length: 8 }, (_, i) => `Dependente Exemplo ${i + 1}`);
  assert.equal(
    validarPayloadAssinatura({ ...familiar, planoId: "premium", dependentes: oito.map((nome) => ({ nome })) })
      .dependentes.length,
    8
  );
  assert.throws(
    () =>
      validarPayloadAssinatura({
        ...familiar,
        planoId: "premium",
        dependentes: [...oito, "Dependente Exemplo 9"].map((nome) => ({ nome })),
      }),
    /campo "dependentes".*Premium cobre até 8/
  );
});

test("entrega simulada registra em memória e é idempotente pela referência", async () => {
  const entregador = new EntregadorSimuladoSistema();
  const payload = payloadValido();

  const primeira = await entregador.entregar(payload);
  assert.equal(primeira.simulado, true);
  assert.equal(primeira.jaExistia, false);
  assert.equal(entregador.entregas.length, 1);
  assert.deepEqual(entregador.entregas[0], payload);

  // Mesma referência de novo: não duplica o registro.
  const segunda = await entregador.entregar(payload);
  assert.equal(segunda.simulado, true);
  assert.equal(segunda.jaExistia, true);
  assert.equal(entregador.entregas.length, 1);

  // Referência nova é outra entrega.
  const outra = await entregador.entregar({ ...payload, referenciaExterna: "whatsapp-teste-TESTE-0002", protocolo: "TESTE-0002" });
  assert.equal(outra.jaExistia, false);
  assert.equal(entregador.entregas.length, 2);

  // Payload inválido nem entra no registro.
  await assert.rejects(
    entregador.entregar({ ...payload, cpf: "52998224724" }),
    /campo "cpf"/
  );
  assert.equal(entregador.entregas.length, 2);
});

test("entrega HTTP faz POST JSON com x-ponte-chave (fetch falso, sem rede)", async () => {
  const chamadas: Array<{ url: string; init: RequestInit }> = [];
  const fetchFalso = (async (url: string, init: RequestInit) => {
    chamadas.push({ url, init });
    return {
      ok: true,
      status: 201,
      text: async () => JSON.stringify({ registrado: true, jaExistia: false }),
    };
  }) as unknown as typeof fetch;

  const entregador = new EntregadorHttpSistema(
    "https://sistema.exemplo.invalid/ponte/assinatura-whatsapp",
    "chave-ficticia-de-teste",
    fetchFalso
  );
  const payload = payloadValido();
  const resultado = await entregador.entregar(payload);

  assert.equal(resultado.simulado, false);
  assert.equal(resultado.status, 201);
  assert.equal(resultado.jaExistia, false);
  assert.deepEqual(resultado.resposta, { registrado: true, jaExistia: false });
  assert.equal(chamadas.length, 1);
  assert.equal(chamadas[0].url, "https://sistema.exemplo.invalid/ponte/assinatura-whatsapp");
  assert.equal(chamadas[0].init.method, "POST");
  const cabecalhos = chamadas[0].init.headers as Record<string, string>;
  assert.equal(cabecalhos["x-ponte-chave"], "chave-ficticia-de-teste");
  assert.equal(cabecalhos["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(chamadas[0].init.body as string), payload);
});

test("entregador HTTP só existe com URL e chave explícitas; erro não vaza a chave", async () => {
  assert.throws(() => new EntregadorHttpSistema("", "chave-ficticia-de-teste"), /URL.*obrigatória/);
  assert.throws(
    () => new EntregadorHttpSistema("https://sistema.exemplo.invalid/ponte", ""),
    /chave.*obrigatória/
  );
  assert.throws(() => new EntregadorHttpSistema("não é url", "chave-ficticia-de-teste"), /URL.*inválida/);

  const fetchRecusando = (async () => ({
    ok: false,
    status: 401,
    text: async () => JSON.stringify({ erro: "chave recusada" }),
  })) as unknown as typeof fetch;
  const entregador = new EntregadorHttpSistema(
    "https://sistema.exemplo.invalid/ponte/assinatura-whatsapp",
    "chave-ficticia-de-teste",
    fetchRecusando
  );
  await assert.rejects(entregador.entregar(payloadValido()), (erro: Error) => {
    assert.match(erro.message, /HTTP 401/);
    assert.doesNotMatch(erro.message, /chave-ficticia-de-teste/);
    return true;
  });

  // Payload inválido é recusado antes de qualquer chamada de rede.
  let chamou = false;
  const fetchEspiao = (async () => {
    chamou = true;
    throw new Error("não deveria chamar");
  }) as unknown as typeof fetch;
  const comEspiao = new EntregadorHttpSistema(
    "https://sistema.exemplo.invalid/ponte/assinatura-whatsapp",
    "chave-ficticia-de-teste",
    fetchEspiao
  );
  await assert.rejects(
    comEspiao.entregar({ ...payloadValido(), planoId: "basico" as never }),
    /campo "planoId"/
  );
  assert.equal(chamou, false);
});

test("confirmar de novo na mesma conversa não gera protocolo nem payload novo", async () => {
  const ia = conversaCompleta();
  const fim = ia.responder("sim");
  assert.equal(fim.protocoloTeste, "TESTE-0001");

  for (const texto of ["sim", "confirmo", "ok"]) {
    const repetida = ia.responder(texto);
    assert.equal(repetida.escalado, false, texto);
    assert.equal(repetida.estado, "concluido_teste", texto);
    assert.equal(repetida.protocoloTeste, "TESTE-0001", texto);
    assert.equal(repetida.payloadSistema, fim.payloadSistema, texto);
    assert.match(repetida.resposta, /já estava registrada/);
  }
  assert.equal(ia.intencoesTeste.length, 1);
  assert.equal(ia.ultimoPayloadSistema?.referenciaExterna, "whatsapp-teste-TESTE-0001");

  // E a entrega simulada do payload confirmado também não duplica.
  const entregador = new EntregadorSimuladoSistema();
  await entregador.entregar(ia.ultimoPayloadSistema!);
  const deNovo = await entregador.entregar(ia.responder("sim").payloadSistema!);
  assert.equal(deNovo.jaExistia, true);
  assert.equal(entregador.entregas.length, 1);
});
