import express from "express";
import cors from "cors";
import path from "path";
import atendimentoRoutes from "./routes/atendimentoRoutes";

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "..", "public")));
app.get("/saude", (_req, res) => res.json({ status: "ok", servico: "agente-atendimento-ia" }));
app.use("/api", atendimentoRoutes);
export default app;
