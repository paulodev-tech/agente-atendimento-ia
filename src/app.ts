import express from "express";
import cors from "cors";
import path from "path";
import atendimentoRoutes from "./routes/atendimentoRoutes";
import whatsappRoutes from "./routes/whatsappRoutes";

const app = express();
app.use(cors());
// Guarda o corpo cru: a assinatura do webhook da Meta (X-Hub-Signature-256)
// é calculada sobre os bytes originais, não sobre o JSON já interpretado.
app.use(
  express.json({
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  })
);
app.use(express.static(path.join(__dirname, "..", "public")));
app.get("/saude", (_req, res) => res.json({ status: "ok", servico: "agente-atendimento-ia" }));
app.use("/api", atendimentoRoutes);
// Webhook oficial do WhatsApp Cloud API (Meta): GET verifica, POST recebe.
app.use("/webhooks/whatsapp", whatsappRoutes);
export default app;
