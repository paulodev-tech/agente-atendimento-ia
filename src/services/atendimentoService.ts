import { Atendimento, Classificacao, MensagemRecebida, Relatorio } from "../types/atendimento";
import { classificar } from "./classificadorService";
import { atendimentoRepository } from "../repositories/atendimentoRepository";

/** Abaixo deste limiar o agente não entendeu a mensagem: quem responde é humano. */
export const CONFIANCA_MINIMA = 0.5;

export function respostaPara(classificacao: Classificacao, cliente: string): { status: Atendimento["status"]; resposta: string } {
  const nome = cliente.split(" ")[0];
  if (classificacao.confianca < CONFIANCA_MINIMA) {
    // Confiança baixa: o robô não chuta resposta, escala para a equipe.
    return {
      status: "escalado_humano",
      resposta: `Olá, ${nome}! Recebi sua mensagem e já passei para nossa equipe, que te responde em seguida.`,
    };
  }
  switch (classificacao.intencao) {
    case "agendamento":
      return {
        status: "agendado",
        resposta: classificacao.horarioSugerido
          ? `Olá, ${nome}! Agendei para as ${classificacao.horarioSugerido}. Se precisar mudar, é só avisar.`
          : `Olá, ${nome}! Posso agendar sim. Qual dia e horário você prefere?`,
      };
    case "confirmacao":
      return { status: "confirmado", resposta: `Perfeito, ${nome}, confirmado! Te esperamos.` };
    case "cancelamento":
      return { status: "cancelado", resposta: `Sem problema, ${nome}, cancelei por aqui. Quando quiser remarcar, é só chamar.` };
    case "preco":
      return { status: "aguardando_resposta", resposta: `Olá, ${nome}! Já te passo os valores. Me conta rapidinho o que você precisa?` };
    case "cumprimento":
      // Saudação isolada não escala: responde curto e puxa o assunto,
      // pra pessoa dizer o que quer. Escalação fica pra não entendido
      // e pra reclamação.
      return { status: "aguardando_resposta", resposta: `Olá, ${nome}! Como posso ajudar?` };
    case "reclamacao":
      // Reclamação nunca é resolvida sozinha pelo robô: escala para humano.
      return { status: "escalado_humano", resposta: `Sinto muito pelo transtorno, ${nome}. Já passei seu caso para nossa equipe, que te responde em seguida.` };
    default:
      return { status: "aguardando_resposta", resposta: `Olá, ${nome}! Recebi sua mensagem e já te respondo.` };
  }
}

export async function processarMensagem(mensagem: MensagemRecebida): Promise<Atendimento> {
  if (!mensagem.cliente?.trim() || !mensagem.texto?.trim()) {
    throw new Error("cliente e texto são obrigatórios");
  }
  const classificacao = await classificar(mensagem.texto);
  const { status, resposta } = respostaPara(classificacao, mensagem.cliente);
  const atendimento: Atendimento = {
    id: `atd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    cliente: mensagem.cliente.trim(),
    texto: mensagem.texto.trim(),
    canal: mensagem.canal?.trim() || "whatsapp",
    intencao: classificacao.intencao,
    confianca: classificacao.confianca,
    fonte: classificacao.fonte,
    status,
    respostaSugerida: resposta,
    criadoEm: new Date().toISOString(),
  };
  return atendimentoRepository.salvar(atendimento);
}

export function gerarRelatorio(atendimentos: Atendimento[]): Relatorio {
  const porIntencao: Relatorio["porIntencao"] = {
    agendamento: 0, confirmacao: 0, cancelamento: 0, preco: 0, reclamacao: 0, cumprimento: 0, outro: 0,
  };
  const porStatus: Record<string, number> = {};
  for (const a of atendimentos) {
    porIntencao[a.intencao] += 1;
    porStatus[a.status] = (porStatus[a.status] ?? 0) + 1;
  }
  return {
    total: atendimentos.length,
    porIntencao,
    porStatus,
    aguardandoHumano: atendimentos.filter((a) => a.status === "escalado_humano").length,
  };
}
