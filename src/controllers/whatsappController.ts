import { Request, Response } from "express";
import { criarEnviadorWhatsApp, EnviadorWhatsApp } from "../whatsapp/enviador";
import { assinaturaValida, processarPayloadWhatsApp, verificarWebhook } from "../whatsapp/webhook";

export interface OpcoesWebhook {
  enviador?: EnviadorWhatsApp;
  verifyToken?: string;
  appSecret?: string;
}

/**
 * Controladores do webhook oficial do WhatsApp (Meta).
 * Dependências injetáveis para teste; sem elas, lê do ambiente na primeira
 * chamada (enviador simulado, salvo `WHATSAPP_MODO_ENVIO=real`).
 */
export function criarControladoresWhatsApp(opcoes: OpcoesWebhook = {}) {
  let enviador = opcoes.enviador;

  /** GET /webhooks/whatsapp — verificação da Meta (hub.mode/verify_token/challenge). */
  function verificar(req: Request, res: Response): void {
    const challenge = verificarWebhook(
      req.query as Record<string, unknown>,
      opcoes.verifyToken ?? process.env.WHATSAPP_VERIFY_TOKEN
    );
    if (challenge === null) {
      res.status(403).send("verificação do webhook recusada");
      return;
    }
    res.status(200).type("text/plain").send(challenge);
  }

  /** POST /webhooks/whatsapp — mensagens no formato oficial da Meta. */
  async function receber(req: Request, res: Response): Promise<void> {
    const appSecret = opcoes.appSecret ?? process.env.WHATSAPP_APP_SECRET;
    if (appSecret) {
      const corpoCru = (req as Request & { rawBody?: Buffer }).rawBody;
      const assinatura = req.header("x-hub-signature-256");
      if (!corpoCru || !assinaturaValida(corpoCru, assinatura, appSecret)) {
        res.status(401).json({ erro: "assinatura do webhook inválida" });
        return;
      }
    }
    try {
      enviador ??= criarEnviadorWhatsApp();
      const resultados = await processarPayloadWhatsApp(req.body ?? {}, { enviador });
      // 200 sempre que o payload foi entendido: erro de envio de uma
      // mensagem vai no corpo, sem fazer a Meta reenviar o lote inteiro.
      res.status(200).json({ status: "ok", processadas: resultados.length, resultados });
    } catch (erro) {
      console.error("erro ao processar webhook do WhatsApp:", erro);
      res.status(500).json({ erro: "erro ao processar webhook" });
    }
  }

  return { verificar, receber };
}

const padrao = criarControladoresWhatsApp();
export const verificarWebhookWhatsApp = padrao.verificar;
export const receberWebhookWhatsApp = padrao.receber;
