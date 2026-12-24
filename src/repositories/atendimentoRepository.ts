import { Atendimento } from "../types/atendimento";

/** Armazenamento em memória para demonstração. Em produção, trocar por banco SQL. */
class AtendimentoRepository {
  private itens: Atendimento[] = [];
  salvar(atendimento: Atendimento): Atendimento {
    this.itens.push(atendimento);
    return atendimento;
  }
  listar(): Atendimento[] {
    return [...this.itens].reverse();
  }
  limpar(): void {
    this.itens = [];
  }
}

export const atendimentoRepository = new AtendimentoRepository();
