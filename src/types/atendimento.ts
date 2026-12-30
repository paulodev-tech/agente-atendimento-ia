export type Intencao =
  | "agendamento"
  | "confirmacao"
  | "cancelamento"
  | "preco"
  | "reclamacao"
  | "cumprimento"
  | "falar_com_humano"
  | "outro";

export interface MensagemRecebida {
  cliente: string;
  texto: string;
  canal?: string;
}

export interface Classificacao {
  intencao: Intencao;
  confianca: number; // 0 a 1
  fonte: "regras" | "ia";
  horarioSugerido?: string;
  /** Dia da semana pedido (0 = domingo ... 6 = sábado), quando a mensagem cita um dia. */
  diaSemanaSugerido?: number;
  /** Como o cliente chamou o dia ("amanhã", "sábado"), para a resposta falar igual. */
  rotuloDiaSugerido?: string;
}

export interface Atendimento {
  id: string;
  cliente: string;
  texto: string;
  canal: string;
  intencao: Intencao;
  confianca: number;
  fonte: "regras" | "ia";
  status: "agendado" | "confirmado" | "cancelado" | "aguardando_resposta" | "escalado_humano";
  respostaSugerida: string;
  criadoEm: string;
}

export interface Relatorio {
  total: number;
  porIntencao: Record<Intencao, number>;
  porStatus: Record<string, number>;
  aguardandoHumano: number;
}
