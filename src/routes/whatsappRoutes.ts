import { Router } from "express";
import { criarControladoresWhatsApp, OpcoesWebhook } from "../controllers/whatsappController";

/** Rotas do webhook oficial do WhatsApp: GET verifica, POST recebe. */
export function criarRotasWhatsApp(opcoes: OpcoesWebhook = {}): Router {
  const { verificar, receber } = criarControladoresWhatsApp(opcoes);
  const router = Router();
  router.get("/", verificar);
  router.post("/", receber);
  return router;
}

export default criarRotasWhatsApp();
