import { test } from "node:test";
import assert from "node:assert/strict";
import crypto from "crypto";
import express from "express";
import { AddressInfo } from "net";
import { atendimentoRepository } from "../repositories/atendimentoRepository";
import { criarEnviadorWhatsApp, EnviadorGraphApi, EnviadorSimulado } from "./enviador";
import { assinaturaValida, extrairMensagens, processarPayloadWhatsApp, verificarWebhook } from "./webhook";
import { criarRotasWhatsApp } from "../routes/whatsappRoutes";

/** Payload no formato oficial da Meta (entry/changes/value/messages). */
function payloadOficial(texto: string, id = "wamid.TESTE1") {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1234567890",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "5533999990000", phone_number_id: "987654321" },
              contacts: [{ profile: { name: "Maria Silva" }, wa_id: "5533988887777" }],
              messages: [
                { from: "5533988887777", id, timestamp: "1735000000", type: "text", text: { body: texto } },
              ],
            },
          },
        ],
      },
    ],
  };
}

async function subirServidorDeTeste(enviador: EnviadorSimulado): Promise<{ base: string; fechar: () => Promise<void> }> {
  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      },
    })
  );
  app.use("/webhooks/whatsapp", criarRotasWhatsApp({ enviador, verifyToken: "token-de-teste" }));
  const servidor = app.listen(0);
  await new Promise<void>((resolve) => servidor.once("listening", resolve));
  const porta = (servidor.address() as AddressInfo).port;
  return {
    base: `http://127.0.0.1:${porta}/webhooks/whatsapp`,
    fechar: () => new Promise<void>((resolve) => servidor.close(() => resolve())),
  };
}

test("verificação do webhook: token certo devolve o challenge", async () => {
  assert.equal(
    verificarWebhook(
      { "hub.mode": "subscribe", "hub.verify_token": "token-de-teste", "hub.challenge": "12345" },
      "token-de-teste"
    ),
    "12345"
  );
  const enviador = new EnviadorSimulado();
  const { base, fechar } = await subirServidorDeTeste(enviador);
  try {
    const r = await fetch(`${base}?hub.mode=subscribe&hub.verify_token=token-de-teste&hub.challenge=12345`);
    assert.equal(r.status, 200);
    assert.equal(await r.text(), "12345");
  } finally {
    await fechar();
  }
});

test("verificação do webhook: token errado é recusado com 403", async () => {
  assert.equal(
    verificarWebhook(
      { "hub.mode": "subscribe", "hub.verify_token": "errado", "hub.challenge": "12345" },
      "token-de-teste"
    ),
    null
  );
  assert.equal(verificarWebhook({ "hub.mode": "subscribe" }, undefined), null);
  const enviador = new EnviadorSimulado();
  const { base, fechar } = await subirServidorDeTeste(enviador);
  try {
    const r = await fetch(`${base}?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=12345`);
    assert.equal(r.status, 403);
  } finally {
    await fechar();
  }
});

test("extrai mensagem de texto do payload oficial com nome do contato", () => {
  const mensagens = extrairMensagens(payloadOficial("Quero agendar amanhã às 14h30"));
  assert.equal(mensagens.length, 1);
  assert.equal(mensagens[0].de, "5533988887777");
  assert.equal(mensagens[0].nome, "Maria Silva");
  assert.equal(mensagens[0].texto, "Quero agendar amanhã às 14h30");
  assert.equal(mensagens[0].id, "wamid.TESTE1");
});

test("payload só com status de entrega não gera mensagem nem resposta", async () => {
  const payloadStatus = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "1234567890",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              statuses: [{ id: "wamid.TESTE1", status: "delivered", recipient_id: "5533988887777" }],
            },
          },
        ],
      },
    ],
  };
  assert.deepEqual(extrairMensagens(payloadStatus), []);
  const enviador = new EnviadorSimulado();
  const resultados = await processarPayloadWhatsApp(payloadStatus, { enviador, idsProcessados: new Set() });
  assert.deepEqual(resultados, []);
  assert.equal(enviador.enviadas.length, 0);
});

test("mensagem oficial passa pelo motor e a resposta sai pelo envio simulado", async () => {
  atendimentoRepository.limpar();
  const enviador = new EnviadorSimulado();
  const { base, fechar } = await subirServidorDeTeste(enviador);
  try {
    const r = await fetch(base, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payloadOficial("Quero agendar amanhã às 14h30")),
    });
    assert.equal(r.status, 200);
    const corpo = (await r.json()) as any;
    assert.equal(corpo.processadas, 1);
    assert.equal(corpo.resultados[0].status, "agendado");
    assert.equal(corpo.resultados[0].envio, "simulado");
    assert.equal(enviador.enviadas.length, 1);
    assert.equal(enviador.enviadas[0].para, "5533988887777");
    assert.match(enviador.enviadas[0].texto, /Maria/);
    assert.match(enviador.enviadas[0].texto, /14:30/);
    assert.equal(atendimentoRepository.listar()[0].canal, "whatsapp");
  } finally {
    await fechar();
  }
});

test("mensagem repetida (reenvio da Meta) não responde duas vezes", async () => {
  atendimentoRepository.limpar();
  const enviador = new EnviadorSimulado();
  const ids = new Set<string>();
  const payload = payloadOficial("Bom dia!", "wamid.REPETIDA");
  const primeira = await processarPayloadWhatsApp(payload, { enviador, idsProcessados: ids });
  const segunda = await processarPayloadWhatsApp(payload, { enviador, idsProcessados: ids });
  assert.equal(primeira.length, 1);
  assert.equal(segunda.length, 0);
  assert.equal(enviador.enviadas.length, 1);
});

test("áudio recebido escala para humano em vez de ficar sem resposta", async () => {
  atendimentoRepository.limpar();
  const enviador = new EnviadorSimulado();
  const payload = payloadOficial("", "wamid.AUDIO");
  (payload.entry[0].changes[0].value.messages[0] as any).type = "audio";
  delete (payload.entry[0].changes[0].value.messages[0] as any).text;
  const resultados = await processarPayloadWhatsApp(payload, { enviador, idsProcessados: new Set() });
  assert.equal(resultados[0].status, "escalado_humano");
  assert.equal(enviador.enviadas.length, 1);
});

test("enviador Graph API monta a requisição oficial (fetch falso, sem rede)", async () => {
  const chamadas: Array<{ url: string; init: any }> = [];
  const fetchFalso = (async (url: string, init: any) => {
    chamadas.push({ url, init });
    return {
      ok: true,
      status: 200,
      json: async () => ({ messages: [{ id: "wamid.SAIDA" }] }),
      text: async () => "",
    };
  }) as unknown as typeof fetch;

  const enviador = new EnviadorGraphApi({
    accessToken: "token-falso-de-teste",
    phoneNumberId: "987654321",
    fetchFn: fetchFalso,
  });
  const resultado = await enviador.enviarTexto("5533988887777", "Olá, Maria!");
  assert.equal(resultado.simulado, false);
  assert.equal(resultado.id, "wamid.SAIDA");
  assert.equal(chamadas.length, 1);
  assert.match(chamadas[0].url, /^https:\/\/graph\.facebook\.com\/v21\.0\/987654321\/messages$/);
  assert.equal(chamadas[0].init.headers.Authorization, "Bearer token-falso-de-teste");
  const corpo = JSON.parse(chamadas[0].init.body);
  assert.equal(corpo.messaging_product, "whatsapp");
  assert.equal(corpo.to, "5533988887777");
  assert.equal(corpo.type, "text");
  assert.equal(corpo.text.body, "Olá, Maria!");
});

test("envio real só liga por variável de ambiente; padrão é simulado", () => {
  assert.ok(criarEnviadorWhatsApp({}) instanceof EnviadorSimulado);
  assert.ok(criarEnviadorWhatsApp({ WHATSAPP_MODO_ENVIO: "simulado" }) instanceof EnviadorSimulado);
  // Credenciais presentes sem o modo real explícito NÃO ligam o envio.
  assert.ok(
    criarEnviadorWhatsApp({ WHATSAPP_ACCESS_TOKEN: "x", WHATSAPP_PHONE_NUMBER_ID: "1" }) instanceof EnviadorSimulado
  );
  assert.throws(() => criarEnviadorWhatsApp({ WHATSAPP_MODO_ENVIO: "real" }), /WHATSAPP_ACCESS_TOKEN/);
  assert.throws(
    () => criarEnviadorWhatsApp({ WHATSAPP_MODO_ENVIO: "real", WHATSAPP_ACCESS_TOKEN: "x" }),
    /WHATSAPP_PHONE_NUMBER_ID/
  );
  assert.ok(
    criarEnviadorWhatsApp({
      WHATSAPP_MODO_ENVIO: "real",
      WHATSAPP_ACCESS_TOKEN: "x",
      WHATSAPP_PHONE_NUMBER_ID: "1",
    }) instanceof EnviadorGraphApi
  );
  assert.throws(() => criarEnviadorWhatsApp({ WHATSAPP_MODO_ENVIO: "whatsapp-web" }), /inválido/);
});

test("assinatura X-Hub-Signature-256 válida passa, inválida não", () => {
  const corpo = JSON.stringify(payloadOficial("Bom dia!"));
  const segredo = "app-secret-de-teste";
  const assinatura = "sha256=" + crypto.createHmac("sha256", segredo).update(corpo).digest("hex");
  assert.equal(assinaturaValida(corpo, assinatura, segredo), true);
  assert.equal(assinaturaValida(corpo, "sha256=0000", segredo), false);
  assert.equal(assinaturaValida(corpo, undefined, segredo), false);
  assert.equal(assinaturaValida(corpo + " ", assinatura, segredo), false);
});
