import { Router } from "express";
import { receberMensagem, listarAtendimentos, relatorio } from "../controllers/atendimentoController";

const router = Router();
router.post("/mensagens", receberMensagem);
router.get("/atendimentos", listarAtendimentos);
router.get("/relatorio", relatorio);
export default router;
