import { Atendimento, Classificacao, MensagemRecebida, Relatorio } from "../types/atendimento";
import { classificar } from "./classificadorService";
import { atendimentoRepository } from "../repositories/atendimentoRepository";
import {
  aplicarModelo,
  ChaveMensagem,
  CONFIGURACAO_PADRAO,
  ConfiguracaoEmpresa,
  configuracaoAtual,
  listarServicos,
} from "../config/empresa";

/** Abaixo deste limiar o agente não entendeu a mensagem: quem responde é humano. */
export const CONFIANCA_MINIMA = 0.5;

/** Textos padrão; a empresa pode trocar qualquer um no arquivo de configuração. */
const MENSAGENS_PADRAO: Record<ChaveMensagem, string> = {
  cumprimento: "Olá, {nome}! Como posso ajudar?",
  agendamentoComHorario: "Olá, {nome}! Agendei para as {horario}. Se precisar mudar, é só avisar.",
  agendamentoSemHorario: "Olá, {nome}! Posso agendar sim. Qual dia e horário você prefere?",
  confirmacao: "Perfeito, {nome}, confirmado! Te esperamos.",
  cancelamento: "Sem problema, {nome}, cancelei por aqui. Quando quiser remarcar, é só chamar.",
  preco: "Olá, {nome}! Já te passo os valores. Me conta rapidinho o que você precisa?",
  reclamacao:
    "Sinto muito pelo transtorno, {nome}. Já passei seu caso para nossa equipe, que te responde em seguida.",
  naoEntendido:
    "Olá, {nome}! Recebi sua mensagem e já passei para nossa equipe, que te responde em seguida.",
  outro: "Olá, {nome}! Recebi sua mensagem e já te respondo.",
};

export function respostaPara(
  classificacao: Classificacao,
  cliente: string,
  config: ConfiguracaoEmpresa = CONFIGURACAO_PADRAO
): { status: Atendimento["status"]; resposta: string } {
  const nome = cliente.split(" ")[0];
  const texto = (chave: ChaveMensagem, padraoExtra?: string): string =>
    aplicarModelo(config.mensagens[chave] ?? padraoExtra ?? MENSAGENS_PADRAO[chave], {
      nome,
      empresa: config.nome,
      horario: classificacao.horarioSugerido,
      horarios: config.horarios,
      servicos: listarServicos(config),
    });

  if (classificacao.confianca < CONFIANCA_MINIMA) {
    // Confiança baixa: o robô não chuta resposta, escala para a equipe.
    return { status: "escalado_humano", resposta: texto("naoEntendido") };
  }
  switch (classificacao.intencao) {
    case "agendamento":
      if (classificacao.horarioSugerido) {
        return { status: "agendado", resposta: texto("agendamentoComHorario") };
      }
      // Sem horário na mensagem, cita o funcionamento da empresa se ela configurou.
      return {
        status: "aguardando_resposta",
        resposta: texto(
          "agendamentoSemHorario",
          config.horarios
            ? "Olá, {nome}! Posso agendar sim. Atendemos {horarios}. Qual dia e horário você prefere?"
            : undefined
        ),
      };
    case "confirmacao":
      return { status: "confirmado", resposta: texto("confirmacao") };
    case "cancelamento":
      return { status: "cancelado", resposta: texto("cancelamento") };
    case "preco":
      // Com serviços configurados, o agente já responde a tabela em vez de
      // deixar o cliente esperando a equipe passar os valores.
      return {
        status: "aguardando_resposta",
        resposta: texto(
          "preco",
          config.servicos.length
            ? "Olá, {nome}! Nossos serviços: {servicos}. Quer agendar algum deles?"
            : undefined
        ),
      };
    case "cumprimento":
      // Saudação isolada não escala: responde curto e puxa o assunto,
      // pra pessoa dizer o que quer. Escalação fica pra não entendido
      // e pra reclamação. Com empresa configurada, se apresenta pelo nome.
      return {
        status: "aguardando_resposta",
        resposta: texto(
          "cumprimento",
          config.nome ? "Olá, {nome}! Aqui é da {empresa}. Como posso ajudar?" : undefined
        ),
      };
    case "reclamacao":
      // Reclamação nunca é resolvida sozinha pelo robô: escala para humano.
      return { status: "escalado_humano", resposta: texto("reclamacao") };
    default:
      return { status: "aguardando_resposta", resposta: texto("outro") };
  }
}

export async function processarMensagem(
  mensagem: MensagemRecebida,
  config: ConfiguracaoEmpresa = configuracaoAtual()
): Promise<Atendimento> {
  if (!mensagem.cliente?.trim() || !mensagem.texto?.trim()) {
    throw new Error("cliente e texto são obrigatórios");
  }
  const classificacao = await classificar(mensagem.texto);
  const { status, resposta } = respostaPara(classificacao, mensagem.cliente, config);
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
