import { Router } from "express";
import { receberMensagem, listarAtendimentos, relatorio, empresa } from "../controllers/atendimentoController";

const router = Router();
router.post("/mensagens", receberMensagem);
router.get("/atendimentos", listarAtendimentos);
router.get("/relatorio", relatorio);
router.get("/empresa", empresa);
export default router;
