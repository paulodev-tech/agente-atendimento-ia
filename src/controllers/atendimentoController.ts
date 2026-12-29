import { Request, Response } from "express";
import { processarMensagem, gerarRelatorio } from "../services/atendimentoService";
import { atendimentoRepository } from "../repositories/atendimentoRepository";
import { configuracaoAtual } from "../config/empresa";

export async function receberMensagem(req: Request, res: Response): Promise<void> {
  try {
    const atendimento = await processarMensagem(req.body ?? {});
    res.status(201).json(atendimento);
  } catch (erro) {
    res.status(400).json({ erro: erro instanceof Error ? erro.message : "erro ao processar mensagem" });
  }
}

export function listarAtendimentos(_req: Request, res: Response): void {
  res.json(atendimentoRepository.listar());
}

export function relatorio(_req: Request, res: Response): void {
  res.json(gerarRelatorio(atendimentoRepository.listar()));
}

/** Dados públicos da empresa configurada (nome, horários, serviços) para o painel. */
export function empresa(_req: Request, res: Response): void {
  const { nome, horarios, servicos } = configuracaoAtual();
  res.json({ nome, horarios: horarios ?? null, servicos });
}
