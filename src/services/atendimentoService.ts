import { Atendimento, Classificacao, MensagemRecebida, Relatorio } from "../types/atendimento";
import { classificar } from "./classificadorService";
import { atendimentoRepository } from "../repositories/atendimentoRepository";
import {
  aplicarModelo,
  ChaveMensagem,
  CONFIGURACAO_PADRAO,
  ConfiguracaoEmpresa,
  configuracaoAtual,
  formatarHora,
  interpretarHorarios,
  listarServicos,
  NOMES_DIA_SEMANA,
} from "../config/empresa";

/** Abaixo deste limiar o agente não entendeu a mensagem: quem responde é humano. */
export const CONFIANCA_MINIMA = 0.5;

/**
 * Mensagem sem texto útil: vazia, só emoji ("👍", "😀") ou só pontuação
 * ("???", "..."). Não tem pedido nenhum para classificar — e emoji sozinho
 * é ambíguo demais para virar confirmação ou cancelamento no chute —, mas
 * também não é caso de escalar para humano: basta pedir para a pessoa
 * escrever o que precisa. Emoji acompanhado de texto ("👍 confirmo") tem
 * letra e segue o fluxo normal de classificação.
 */
export function mensagemSemTextoUtil(texto: string): boolean {
  return !/[\p{L}\p{N}]/u.test(texto);
}

/** Textos padrão; a empresa pode trocar qualquer um no arquivo de configuração. */
const MENSAGENS_PADRAO: Record<ChaveMensagem, string> = {
  cumprimento: "Olá, {nome}! Como posso ajudar?",
  agendamentoComHorario: "Olá, {nome}! Agendei para as {horario}. Se precisar mudar, é só avisar.",
  agendamentoSemHorario: "Olá, {nome}! Posso agendar sim. Qual dia e horário você prefere?",
  agendamentoForaDoHorario:
    "Olá, {nome}! Às {horario} fica fora do nosso expediente: {funcionamento}. Pode me passar outro dia ou horário?",
  confirmacao: "Perfeito, {nome}, confirmado! Te esperamos.",
  cancelamento: "Sem problema, {nome}, cancelei por aqui. Quando quiser remarcar, é só chamar.",
  preco: "Olá, {nome}! Já te passo os valores. Me conta rapidinho o que você precisa?",
  reclamacao:
    "Sinto muito pelo transtorno, {nome}. Já passei seu caso para nossa equipe, que te responde em seguida.",
  falarComHumano:
    "Claro, {nome}! Já te passo para uma pessoa da nossa equipe, que continua o atendimento daqui. Só um instante.",
  naoEntendido:
    "Olá, {nome}! Recebi sua mensagem e já passei para nossa equipe, que te responde em seguida.",
  outro: "Olá, {nome}! Recebi sua mensagem e já te respondo.",
};

const PREPOSICAO_DIA = ["no", "na", "na", "na", "na", "na", "no"];

/**
 * Confere o horário pedido contra o funcionamento configurado da empresa.
 * Dentro do expediente (ou sem grade interpretável) devolve `undefined` e o
 * agendamento segue; fora, devolve a frase do funcionamento daquele dia
 * ("no sábado atendemos das 8h às 17h", "amanhã (domingo) não abrimos") para
 * a resposta pedir outro horário sem confirmar fora do expediente.
 * Horário de abertura vale; o de fechamento, não (começaria na hora de fechar).
 * Sem dia na mensagem, só barra horário fora de todos os dias da grade.
 */
function funcionamentoForaDoPedido(
  classificacao: Classificacao,
  config: ConfiguracaoEmpresa
): string | undefined {
  const semana = interpretarHorarios(config.horarios);
  if (!semana || !classificacao.horarioSugerido) return undefined;
  const [hora, minuto] = classificacao.horarioSugerido.split(":").map(Number);
  const pedido = hora * 60 + minuto;
  const dentro = (faixa: (typeof semana)[number]): boolean =>
    faixa !== null && pedido >= faixa.abreMinutos && pedido < faixa.fechaMinutos;

  const dia = classificacao.diaSemanaSugerido;
  if (dia === undefined) {
    return semana.some(dentro) ? undefined : `atendemos ${config.horarios}`;
  }
  const faixa = semana[dia];
  if (dentro(faixa)) return undefined;
  const nomeDia = NOMES_DIA_SEMANA[dia];
  const rotulo = classificacao.rotuloDiaSugerido;
  const referencia =
    rotulo && rotulo !== nomeDia ? `${rotulo} (${nomeDia})` : `${PREPOSICAO_DIA[dia]} ${nomeDia}`;
  if (!faixa) return `${referencia} não abrimos`;
  return `${referencia} atendemos das ${formatarHora(faixa.abreMinutos)} às ${formatarHora(faixa.fechaMinutos)}`;
}

export function respostaPara(
  classificacao: Classificacao,
  cliente: string,
  config: ConfiguracaoEmpresa = CONFIGURACAO_PADRAO
): { status: Atendimento["status"]; resposta: string } {
  const nome = cliente.split(" ")[0];
  const texto = (chave: ChaveMensagem, padraoExtra?: string, funcionamento?: string): string =>
    aplicarModelo(config.mensagens[chave] ?? padraoExtra ?? MENSAGENS_PADRAO[chave], {
      nome,
      empresa: config.nome,
      horario: classificacao.horarioSugerido,
      horarios: config.horarios,
      funcionamento: funcionamento ?? config.horarios,
      servicos: listarServicos(config),
    });

  if (classificacao.confianca < CONFIANCA_MINIMA) {
    // Confiança baixa: o robô não chuta resposta, escala para a equipe.
    return { status: "escalado_humano", resposta: texto("naoEntendido") };
  }
  switch (classificacao.intencao) {
    case "agendamento":
      if (classificacao.horarioSugerido) {
        // Horário fora do expediente não confirma: informa o funcionamento
        // daquele dia e pede outro, em vez de agendar com a empresa fechada.
        const funcionamento = funcionamentoForaDoPedido(classificacao, config);
        if (funcionamento !== undefined) {
          return {
            status: "aguardando_resposta",
            resposta: texto("agendamentoForaDoHorario", undefined, funcionamento),
          };
        }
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
    case "falar_com_humano":
      // O cliente pediu uma pessoa: escala na hora, com a mensagem original
      // registrada no atendimento para a equipe continuar com contexto.
      return { status: "escalado_humano", resposta: texto("falarComHumano") };
    default:
      return { status: "aguardando_resposta", resposta: texto("outro") };
  }
}

export async function processarMensagem(
  mensagem: MensagemRecebida,
  config: ConfiguracaoEmpresa = configuracaoAtual(),
  // `agora` é a referência para "hoje"/"amanhã"; injetável para teste e demo
  // determinísticos, no uso real é o relógio do servidor.
  opcoes: { agora?: Date } = {}
): Promise<Atendimento> {
  if (!mensagem.cliente?.trim()) {
    throw new Error("cliente é obrigatório");
  }
  const texto = typeof mensagem.texto === "string" ? mensagem.texto.trim() : "";
  // Sem texto útil não há o que classificar (nem com IA): pede esclarecimento
  // e aguarda a pessoa escrever, em vez de escalar ou adivinhar a intenção.
  const semTextoUtil = mensagemSemTextoUtil(texto);
  const classificacao: Classificacao = semTextoUtil
    ? { intencao: "outro", confianca: 0.95, fonte: "regras" }
    : await classificar(texto, opcoes.agora);
  const { status, resposta }: { status: Atendimento["status"]; resposta: string } = semTextoUtil
    ? {
        status: "aguardando_resposta",
        resposta:
          `Olá, ${mensagem.cliente.trim().split(" ")[0]}! Recebi sua mensagem, mas ela veio ` +
          "sem texto — só emoji ou símbolos — e não quero adivinhar o que você precisa. " +
          "Pode me escrever o que você quer? Se for agendar, confirmar, cancelar ou se " +
          "aconteceu algum problema, é só me contar aqui.",
      }
    : respostaPara(classificacao, mensagem.cliente, config);
  const atendimento: Atendimento = {
    id: `atd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    cliente: mensagem.cliente.trim(),
    texto,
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
    agendamento: 0, confirmacao: 0, cancelamento: 0, preco: 0, reclamacao: 0, cumprimento: 0, falar_com_humano: 0, outro: 0,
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
