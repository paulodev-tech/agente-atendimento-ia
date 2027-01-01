/**
 * IA de WhatsApp da Funerária e Assistencial Bom Jesus — MODO DE TESTE.
 *
 * Desenho aprovado pelo Paulo em 30/12/2026: o site é vitrine e a
 * assinatura dos planos novos é só pelo WhatsApp com IA. A IA explica os
 * planos, tira dúvidas, coleta os dados, fecha a assinatura e — quando o
 * sistema interno mudar de casa (servidor próprio, com as chaves do Inter
 * no cofre certo) — gera a cobrança no Inter e manda boleto/Pix todo mês.
 *
 * Enquanto isso, este módulo roda 100% simulado:
 * - nenhum cliente de verdade é respondido (não está ligado a número nenhum);
 * - nenhuma cobrança real é gerada e nenhum dado real é gravado — o
 *   registro da intenção guarda só plano, quantidade de dependentes e forma
 *   de pagamento, sem nome, CPF ou telefone;
 * - o envio real depende da credencial oficial do WhatsApp da empresa
 *   (WhatsApp Cloud API, ver src/whatsapp/enviador.ts) e da mudança de casa
 *   do sistema. Nada de biblioteca não oficial.
 *
 * Ligação com o sistema interno, também em modo de teste: ao confirmar a
 * assinatura, a conversa monta o payload validado do contrato fixo (ver
 * payload-sistema.ts) que o sistema interno vai receber em
 * `POST /ponte/assinatura-whatsapp` com a chave compartilhada no cabeçalho
 * `x-ponte-chave`. Por aqui o payload só fica em memória
 * (`ultimoPayloadSistema` e na resposta da confirmação) e a entrega padrão
 * é a simulada, idempotente pela referência externa derivada do protocolo —
 * confirmar de novo na mesma conversa não gera protocolo nem payload novo.
 * A entrega HTTP só existe se alguém construir o entregador explicitamente
 * com URL e chave na implantação; não há padrão neste código.
 *
 * Regras que não mudam:
 * - falecimento/urgência NUNCA é tratado como venda: acolhe e escala para
 *   uma pessoa na hora;
 * - pedido de atendente humano, reclamação e mensagem não entendida
 *   também escalam na hora;
 * - convênio é desconto direto no parceiro apresentando a carteirinha,
 *   SEM percentual — percentual nenhum foi confirmado, nunca inventar;
 * - dúvida de boleto registrado aparecendo no aplicativo do banco (DDA)
 *   é explicada e orientada (ver boletos.ts): é do plano, pode pagar pelo
 *   aplicativo ou pelo carnê uma vez só, comprovante no WhatsApp para a
 *   baixa; pagamento duplicado, baixa específica e boleto não
 *   reconhecido escalam para a equipe, sem confirmar baixa sem sistema;
 * - dúvidas gerais da funerária (planos, convênios, endereços, plantão,
 *   assinatura, pagamento, troca/cancelamento) são respondidas em
 *   duvidas.ts, inclusive no meio da coleta, retomando a pergunta
 *   aberta; assunto claramente sem relação com a funerária é cortado
 *   educadamente, sem responder o assunto estranho (pedido do Paulo em
 *   01/01/2027). Mensagem ambígua continua escalando como não entendida;
 * - tabela final aprovada em 30/12/2026: preços atuais (Essencial R$ 35,
 *   Familiar R$ 59,90, Premium R$ 89,90), benefícios antigos restaurados
 *   e SEM idade máxima; carência de 90 dias para morte natural e cobertura
 *   imediata em caso de acidente.
 */
import { pediuFalarComHumano } from "../services/classificadorService";
import { responderDuvidaBoleto } from "./boletos";
import {
  assuntoForaDaFuneraria,
  responderDuvidaFuneraria,
  RESPOSTA_FORA_DE_ASSUNTO,
} from "./duvidas";
import { EnviadorSimulado, EnviadorWhatsApp } from "../whatsapp/enviador";
import {
  montarPayloadAssinatura,
  type PayloadAssinaturaSistema,
} from "./payload-sistema";

export type { PayloadAssinaturaSistema } from "./payload-sistema";

export interface PlanoFuneraria {
  id: "essencial" | "familiar" | "premium";
  nome: string;
  valorMensal: number;
  maxDependentes: number;
  beneficios: string;
}

export const PLANOS_FUNERARIA: PlanoFuneraria[] = [
  {
    id: "essencial",
    nome: "Essencial",
    valorMensal: 35,
    maxDependentes: 3,
    beneficios:
      "titular + até 3 dependentes, traslado até 200 km, velório até 12 horas, urna padrão, ornamentação simples, carro fúnebre dentro da cidade, apoio com documentação, preparação do corpo, sepultamento, atendimento 24 horas, rede de convênios, kit lanche e taxa de sepultamento inclusos",
  },
  {
    id: "familiar",
    nome: "Familiar",
    valorMensal: 59.9,
    maxDependentes: 5,
    beneficios:
      "titular + até 5 dependentes, traslado até 500 km, velório até 24 horas, urna padrão familiar, ornamentação intermediária com coroa de flores, paramentos completos (véu, castiçais e livro de presença), carro fúnebre, preparação, sepultamento, documentação, atendimento 24 horas prioritário, rede de convênios, kit lanche e taxa de sepultamento, clube de benefícios e carteirinha digital",
  },
  {
    id: "premium",
    nome: "Premium",
    valorMensal: 89.9,
    maxDependentes: 8,
    beneficios:
      "titular + até 8 dependentes incluindo sogros/agregados, traslado até 650 km, velório até 24 horas, urna superior em madeira nobre, ornamentação completa, paramentos completos, carro fúnebre, preparação, sepultamento, documentação, atendimento 24 horas prioritário, rede de convênios, kit lanche e taxa de sepultamento, clube de benefícios completo, carteirinha digital e prioridade",
  },
];

export const EMPRESA_FUNERARIA = {
  nome: "Funerária e Assistencial Bom Jesus",
  whatsappPlantao: "(33) 99929-9597",
  unidades: [
    "Bom Jesus do Galho: Rua Vital Martins Bueno, 776, Centro",
    "Pingo D'Água: Rua Minas Gerais, 40, São Sebastião",
  ],
  carencia:
    "Para morte natural, a carência é de 90 dias contados da assinatura. Em caso de acidente, a cobertura é imediata.",
  convenios:
    "Quem tem plano apresenta a carteirinha nos parceiros do clube de benefícios (médicos, laboratórios, farmácias e outros, em Bom Jesus do Galho, Pingo D'Água, Córrego Novo e Caratinga) e recebe o desconto direto lá no parceiro, na hora do atendimento.",
  pagamento:
    "A mensalidade é paga todo mês por boleto com Pix (dá para pagar na lotérica, no banco ou pelo Pix do celular) ou por Pix Automático, em que você autoriza uma vez e o banco debita sozinho no dia combinado. Eu mando o boleto ou o Pix aqui no WhatsApp todo mês.",
} as const;

export function formatarValor(valor: number): string {
  return valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function textoPlanos(): string {
  const linhas = PLANOS_FUNERARIA.map(
    (p) => `• ${p.nome}: ${formatarValor(p.valorMensal)}/mês — ${p.beneficios}.`
  );
  return [
    "Nossos planos mensais são estes:",
    ...linhas,
    EMPRESA_FUNERARIA.carencia,
    "Quer assinar algum deles por aqui mesmo? É só me dizer qual.",
  ].join("\n");
}

/** Valida CPF pelos dígitos verificadores. Aceita com ou sem pontuação. */
export function cpfValido(cpf: string): boolean {
  const digitos = cpf.replace(/\D/g, "");
  if (digitos.length !== 11) return false;
  if (/^(\d)\1{10}$/.test(digitos)) return false;
  const conferir = (tamanho: number): boolean => {
    let soma = 0;
    for (let i = 0; i < tamanho; i++) soma += Number(digitos[i]) * (tamanho + 1 - i);
    const resto = (soma * 10) % 11;
    return (resto === 10 ? 0 : resto) === Number(digitos[tamanho]);
  };
  return conferir(9) && conferir(10);
}

export interface TelefoneBrasileiro {
  /** DDD de dois dígitos, quando informado. */
  ddd?: string;
  /** Número do assinante: 9 dígitos (celular) ou 8 (fixo). */
  numero: string;
  tipo: "celular" | "fixo";
  /** Formato de leitura para o cliente conferir: "(33) 99929-9597". */
  exibicao: string;
  /** Formato internacional (+55...), só quando o DDD foi informado. */
  e164?: string;
}

// DDDs atribuídos no Brasil; os demais (20, 52, 90...) não existem e um
// número com eles é erro de digitação, não contato válido.
const DDDS_VALIDOS = new Set([
  "11", "12", "13", "14", "15", "16", "17", "18", "19",
  "21", "22", "24", "27", "28",
  "31", "32", "33", "34", "35", "37", "38",
  "41", "42", "43", "44", "45", "46", "47", "48", "49",
  "51", "53", "54", "55",
  "61", "62", "63", "64", "65", "66", "67", "68", "69",
  "71", "73", "74", "75", "77", "79",
  "81", "82", "83", "84", "85", "86", "87", "88", "89",
  "91", "92", "93", "94", "95", "96", "97", "98", "99",
]);

/**
 * Normaliza um telefone brasileiro informado pelo cliente, ou devolve
 * `null` se não conferir — quem chama pede o número de novo em vez de
 * aceitar qualquer texto como contato. Aceita os formatos comuns: com ou
 * sem +55, com ou sem DDD, com zero de tronco ("0 33 ...") e pontuação
 * livre. Celular precisa ter 9 dígitos começando com 9; fixo, 8 dígitos
 * começando de 2 a 5. Sem DDD o número é aceito como informado, mas sem
 * formato internacional — não se inventa a região do cliente.
 */
export function normalizarTelefoneBrasileiro(texto: string): TelefoneBrasileiro | null {
  if (/[a-zA-Z]/.test(texto)) return null;
  let digitos = texto.replace(/\D/g, "");
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")) {
    digitos = digitos.slice(2); // código do país
  } else if ((digitos.length === 11 || digitos.length === 12) && digitos.startsWith("0")) {
    digitos = digitos.slice(1); // zero de tronco nacional
  }

  let ddd: string | undefined;
  let numero: string;
  if (digitos.length === 10 || digitos.length === 11) {
    ddd = digitos.slice(0, 2);
    numero = digitos.slice(2);
    if (!DDDS_VALIDOS.has(ddd)) return null;
  } else if (digitos.length === 8 || digitos.length === 9) {
    numero = digitos;
  } else {
    return null;
  }

  if (/^(\d)\1+$/.test(numero)) return null; // 99999-9999 e afins não são contato
  let tipo: TelefoneBrasileiro["tipo"];
  if (numero.length === 9) {
    if (!numero.startsWith("9")) return null;
    tipo = "celular";
  } else {
    if (!/^[2-5]/.test(numero)) return null;
    tipo = "fixo";
  }

  const corte = numero.length === 9 ? 5 : 4;
  const formatado = `${numero.slice(0, corte)}-${numero.slice(corte)}`;
  return {
    ddd,
    numero,
    tipo,
    exibicao: ddd ? `(${ddd}) ${formatado}` : formatado,
    e164: ddd ? `+55${ddd}${numero}` : undefined,
  };
}

function semAcentos(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

// Falecimento/urgência: acolher e escalar, nunca vender. Os padrões evitam
// a dúvida de carência ("morte natural") e a de benefício ("velório de
// quantas horas?"), que são perguntas normais sobre o plano.
const FALECIMENTO: RegExp[] = [
  /\b(faleceu|morreu|falecimento|obito|veio a obito)\b/,
  /\b(acabou de morrer|morreu agora|faleceu agora|faleceu hoje|morreu hoje)\b/,
  /\b(preciso|precisamos) de (um |uma )?(velorio|funeral|enterro|sepultamento)\b/,
  /\b(buscar|remover|trasladar) o corpo\b/,
  /\b(meu|minha) (pai|mae|marido|esposa|filho|filha|irmao|irma|avo|tio|tia) (faleceu|morreu)\b/,
];

const RECLAMACAO: RegExp[] = [
  /\b(reclamacao|reclamar|problema|pessimo|horrivel|vergonha|descaso)\b/,
  /\b(nao funcionou|nao foi atendido|nao me atenderam|cobranca errada|cobraram errado)\b/,
];

export type EstadoConversa =
  | "inicio"
  | "coletando"
  | "aguardando_confirmacao"
  | "concluido_teste"
  | "escalado_humano";

export type MotivoEscalacao =
  | "falecimento"
  | "pedido_humano"
  | "reclamacao"
  | "nao_entendido"
  | "pagamento_boleto"
  | "atendimento_equipe";

export interface RespostaFuneraria {
  resposta: string;
  estado: EstadoConversa;
  escalado: boolean;
  motivoEscalacao?: MotivoEscalacao;
  /** Protocolo fictício quando a intenção de assinatura é registrada (teste). */
  protocoloTeste?: string;
  /**
   * Payload validado que seria entregue ao sistema interno na confirmação
   * (modo de teste: fica em memória, entrega padrão é a simulada). Numa
   * confirmação repetida, é o mesmo payload, sem duplicar nada.
   */
  payloadSistema?: PayloadAssinaturaSistema;
}

/**
 * Registro da intenção em modo de teste: só agregados, sem dado pessoal.
 * O dado pessoal coletado vai só no payload da ponte (payload-sistema.ts),
 * em memória; quando o sistema mudar de casa, é ele que vira a criação
 * real do cliente/contrato no sistema interno e a cobrança no Inter.
 */
export interface IntencaoAssinaturaTeste {
  protocolo: string;
  planoId: PlanoFuneraria["id"];
  quantidadeDependentes: number;
  formaPagamento: "boleto_pix" | "pix_automatico";
  modo: "teste";
  criadoEm: string;
}

type EtapaColeta =
  | "plano"
  | "nome_titular"
  | "cpf_titular"
  | "cidade"
  | "telefone_contato"
  | "dependentes"
  | "forma_pagamento";

interface DadosColeta {
  plano?: PlanoFuneraria;
  nomeTitular?: string;
  cpfTitular?: string;
  cidade?: string;
  telefoneContato?: TelefoneBrasileiro;
  dependentes: string[];
  formaPagamento?: "boleto_pix" | "pix_automatico";
}

const SAUDACAO_ISOLADA =
  /^(bom dia|boa tarde|boa noite|ola|oi|opa|e ai|hey|hello)[\s!.,]*$/;

function planoCitado(t: string): PlanoFuneraria | undefined {
  return PLANOS_FUNERARIA.find((p) => t.includes(p.id));
}

/**
 * Uma conversa com a IA da funerária (simulada). Cada cliente teria a sua;
 * aqui o estado fica em memória, só para teste/demonstração.
 */
const CONFIRMACAO = /^(sim|confirmo|confirmado|pode|isso|certo|ok)[\s!.]*$/;

/** Pergunta de verdade (com "?" ou palavra de dúvida), não resposta da coleta. */
function parecePergunta(texto: string, t: string): boolean {
  return (
    texto.includes("?") ||
    /^(como|qual|quais|quanto|quantos|quantas|onde|quando|posso|tem|da pra|e verdade|voces|o plano|esse plano)\b/.test(t)
  );
}

export class AtendimentoFuneraria {
  estado: EstadoConversa = "inicio";
  readonly intencoesTeste: IntencaoAssinaturaTeste[] = [];
  /**
   * Último payload montado para o sistema interno nesta conversa (modo de
   * teste, só em memória). `null` enquanto nenhuma assinatura foi
   * confirmada; confirmação repetida não troca o payload.
   */
  ultimoPayloadSistema: PayloadAssinaturaSistema | null = null;
  private etapa: EtapaColeta = "plano";
  private dados: DadosColeta = { dependentes: [] };

  responder(textoBruto: string): RespostaFuneraria {
    const texto = textoBruto.trim();
    const t = semAcentos(texto);

    // Escalações vencem qualquer etapa, inclusive no meio da coleta:
    // ninguém fica preso no robô, e falecimento nunca vira venda.
    if (FALECIMENTO.some((p) => p.test(t))) {
      this.estado = "escalado_humano";
      return {
        estado: this.estado,
        escalado: true,
        motivoEscalacao: "falecimento",
        resposta:
          "Sinto muito pela sua perda. Receba nosso abraço neste momento difícil. " +
          `Já estou passando você para uma pessoa da nossa equipe, que te atende agora por aqui. Se preferir ligar, nosso plantão é 24 horas: ${EMPRESA_FUNERARIA.whatsappPlantao}.`,
      };
    }
    if (pediuFalarComHumano(texto)) {
      this.estado = "escalado_humano";
      return {
        estado: this.estado,
        escalado: true,
        motivoEscalacao: "pedido_humano",
        resposta:
          "Claro, já te passo para uma pessoa da nossa equipe, que continua o atendimento daqui. Só um instante.",
      };
    }
    // Dúvida de boleto registrado/DDA (boleto aparecendo no aplicativo do
    // banco): explica e orienta sem sair da conversa; pagamento duplicado,
    // baixa específica e boleto não reconhecido escalam para a equipe
    // conferir. Ver boletos.ts. Vem antes da reclamação genérica para
    // "paguei duas vezes" cair na orientação certa.
    const duvidaBoleto = responderDuvidaBoleto(texto);
    if (duvidaBoleto) {
      if (duvidaBoleto.escalarHumano) {
        this.estado = "escalado_humano";
        return {
          estado: this.estado,
          escalado: true,
          motivoEscalacao: "pagamento_boleto",
          resposta: duvidaBoleto.resposta,
        };
      }
      return {
        estado: this.estado,
        escalado: false,
        resposta: duvidaBoleto.resposta + this.retomarConversa(),
      };
    }
    if (RECLAMACAO.some((p) => p.test(t))) {
      this.estado = "escalado_humano";
      return {
        estado: this.estado,
        escalado: true,
        motivoEscalacao: "reclamacao",
        resposta:
          "Sinto muito por isso. Já passei seu caso para o responsável, que te responde em seguida por aqui.",
      };
    }

    // Dúvida geral da funerária no meio da coleta/confirmação: responde
    // e retoma a pergunta aberta, sem avançar nem cancelar a assinatura.
    // Só entra se parecer pergunta — nome, cidade e forma de pagamento
    // da coleta não são capturados. Troca/cancelamento de plano atual
    // escala para a equipe conferir.
    if (this.estado === "coletando" || this.estado === "aguardando_confirmacao") {
      if (assuntoForaDaFuneraria(texto)) {
        return {
          estado: this.estado,
          escalado: false,
          resposta: RESPOSTA_FORA_DE_ASSUNTO + this.retomarConversa(),
        };
      }
      const duvida = parecePergunta(texto, t) ? responderDuvidaFuneraria(texto) : null;
      if (duvida) {
        if (duvida.escalarHumano) {
          this.estado = "escalado_humano";
          return {
            estado: this.estado,
            escalado: true,
            motivoEscalacao: "atendimento_equipe",
            resposta: duvida.resposta,
          };
        }
        return {
          estado: this.estado,
          escalado: false,
          resposta: duvida.resposta + this.retomarConversa(),
        };
      }
    }

    if (this.estado === "aguardando_confirmacao") return this.confirmar(t);
    if (this.estado === "coletando") return this.coletar(texto, t);
    if (this.estado === "concluido_teste" && CONFIRMACAO.test(t) && this.ultimoPayloadSistema) {
      // Confirmar de novo não duplica: mesmo protocolo, mesmo payload,
      // nenhuma intenção nova — a referência externa é a idempotência.
      const payload = this.ultimoPayloadSistema;
      return {
        estado: this.estado,
        escalado: false,
        protocoloTeste: payload.protocolo,
        payloadSistema: payload,
        resposta:
          `Sua assinatura já estava registrada! Protocolo ${payload.protocolo}. ` +
          "Não precisa confirmar de novo — está tudo certo por aqui. " +
          `Qualquer dúvida, é só chamar. Nosso plantão é 24 horas: ${EMPRESA_FUNERARIA.whatsappPlantao}.`,
      };
    }
    return this.inicio(t);
  }

  /**
   * Depois de responder uma dúvida no meio da coleta/confirmação, volta
   * para a pergunta que estava aberta — a dúvida não cancela a assinatura
   * nem avança etapa nenhuma.
   */
  private retomarConversa(): string {
    if (this.estado === "aguardando_confirmacao") {
      return "\n\nVoltando à assinatura: posso fechar do jeito que resumi? Responda \"sim\" ou \"não\".";
    }
    if (this.estado !== "coletando") return "";
    const perguntas: Record<EtapaColeta, string> = {
      plano: "qual plano você quer assinar?",
      nome_titular: "me passa seu nome completo, por favor.",
      cpf_titular: "me passa o CPF do titular, por favor.",
      cidade: "em qual cidade você mora?",
      telefone_contato: "me passa o WhatsApp de contato do titular, com DDD, por favor.",
      dependentes: "me passa o próximo dependente, ou responda \"pronto\" se forem só esses.",
      forma_pagamento:
        "como você prefere pagar a mensalidade: boleto com Pix todo mês ou Pix Automático?",
    };
    return `\n\nVoltando à assinatura: ${perguntas[this.etapa]}`;
  }

  private inicio(t: string): RespostaFuneraria {
    const responder = (resposta: string): RespostaFuneraria => ({
      resposta,
      estado: this.estado,
      escalado: false,
    });

    if (SAUDACAO_ISOLADA.test(t)) {
      // Saudação isolada não escala: responde curto e puxa o assunto.
      return responder(
        `Olá! Aqui é da ${EMPRESA_FUNERARIA.nome}. Posso te explicar nossos planos, tirar dúvidas ou te ajudar a assinar por aqui mesmo. Como posso ajudar?`
      );
    }
    // Dúvida geral da funerária: planos, convênios, endereços, plantão,
    // assinatura, pagamento, troca/cancelamento (duvidas.ts). Vem antes
    // do início da coleta para "dá pra assinar pelo site?" ser respondida
    // como dúvida, e não virar coleta; "quero assinar o Essencial" não
    // casa com nenhum tema e segue para a assinatura normalmente.
    const duvida = responderDuvidaFuneraria(t);
    if (duvida) {
      if (duvida.escalarHumano) {
        this.estado = "escalado_humano";
        return {
          estado: this.estado,
          escalado: true,
          motivoEscalacao: "atendimento_equipe",
          resposta: duvida.resposta,
        };
      }
      return responder(duvida.resposta);
    }
    const plano = planoCitado(t);
    if (/\b(assinar|contratar|quero o plano|quero um plano|fazer o plano|fechar)\b/.test(t) || (plano && /\b(quero|esse|vou de)\b/.test(t))) {
      this.estado = "coletando";
      this.dados = { dependentes: [] };
      if (plano) {
        this.dados.plano = plano;
        this.etapa = "nome_titular";
        return responder(
          `Ótimo! O plano ${plano.nome} é ${formatarValor(plano.valorMensal)}/mês, com ${plano.beneficios}. ` +
            "Para assinar, me passa seu nome completo, por favor."
        );
      }
      this.etapa = "plano";
      return responder(`${textoPlanos()}\n\nQual deles você quer assinar?`);
    }
    if (plano || /\b(plano|planos|preco|quanto custa|valor|valores)\b/.test(t)) {
      return responder(textoPlanos());
    }

    // Assunto claramente sem relação com a funerária: corta
    // educadamente e volta para os temas dela, sem escalar.
    if (assuntoForaDaFuneraria(t)) {
      return responder(RESPOSTA_FORA_DE_ASSUNTO);
    }

    // Não entendeu: escala em vez de responder no chute.
    this.estado = "escalado_humano";
    return {
      estado: this.estado,
      escalado: true,
      motivoEscalacao: "nao_entendido",
      resposta:
        "Recebi sua mensagem e já passei para nossa equipe, que te responde em seguida. " +
        `Se for urgência, nosso plantão é 24 horas: ${EMPRESA_FUNERARIA.whatsappPlantao}.`,
    };
  }

  private coletar(texto: string, t: string): RespostaFuneraria {
    const responder = (resposta: string): RespostaFuneraria => ({
      resposta,
      estado: this.estado,
      escalado: false,
    });
    const plano = this.dados.plano;

    switch (this.etapa) {
      case "plano": {
        const escolhido = planoCitado(t);
        if (!escolhido) {
          return responder(
            "Não entendi qual plano você quer. Temos Essencial (R$ 35,00/mês), Familiar (R$ 59,90/mês) e Premium (R$ 89,90/mês). Qual deles?"
          );
        }
        this.dados.plano = escolhido;
        this.etapa = "nome_titular";
        return responder(
          `Plano ${escolhido.nome}, ${formatarValor(escolhido.valorMensal)}/mês. Para assinar, me passa seu nome completo, por favor.`
        );
      }
      case "nome_titular": {
        if (texto.split(/\s+/).filter(Boolean).length < 2) {
          return responder("Preciso do nome completo do titular, com nome e sobrenome. Pode me passar?");
        }
        this.dados.nomeTitular = texto;
        this.etapa = "cpf_titular";
        return responder(
          `Obrigado, ${texto.split(" ")[0]}. Agora me passa o CPF do titular, só os números ou com pontuação, como preferir.`
        );
      }
      case "cpf_titular": {
        if (!cpfValido(texto)) {
          return responder(
            "Esse CPF não conferiu. Confere os números e me manda de novo, por favor? São 11 dígitos."
          );
        }
        this.dados.cpfTitular = texto.replace(/\D/g, "");
        this.etapa = "cidade";
        return responder("CPF conferido. Em qual cidade você mora?");
      }
      case "cidade": {
        if (texto.length < 2) return responder("Me passa o nome da sua cidade, por favor.");
        this.dados.cidade = texto;
        this.etapa = "telefone_contato";
        return responder(
          "Agora me passa o WhatsApp de contato do titular, com DDD — é para esse número que mando o boleto ou o Pix todo mês. Ex.: (33) 99999-8888."
        );
      }
      case "telefone_contato": {
        const telefone = normalizarTelefoneBrasileiro(texto);
        if (!telefone) {
          // Número que não confere não vira contato: pede de novo, sem
          // escalar e sem avançar a coleta com um telefone inutilizável.
          return responder(
            "Esse número não conferiu. Me manda o WhatsApp de contato com DDD, por favor? Ex.: (33) 99999-8888 — celular tem 9 dígitos e começa com 9."
          );
        }
        this.dados.telefoneContato = telefone;
        this.etapa = "dependentes";
        return responder(
          `Anotado: ${telefone.exibicao}. ` +
            `O plano ${plano!.nome} cobre o titular + até ${plano!.maxDependentes} dependentes. ` +
            "Me passa o nome completo de um dependente de cada vez. Se não for incluir ninguém, é só responder \"nenhum\"."
        );
      }
      case "dependentes": {
        const troca = t.match(/\btrocar para (essencial|familiar|premium)\b/);
        if (troca) {
          const novo = PLANOS_FUNERARIA.find((p) => p.id === troca[1])!;
          if (this.dados.dependentes.length > novo.maxDependentes) {
            return responder(
              `O plano ${novo.nome} cobre até ${novo.maxDependentes} dependentes e você já incluiu ${this.dados.dependentes.length}. ` +
                `Quer seguir no plano ${plano!.nome}? Responda "pronto" ou me passe o próximo nome.`
            );
          }
          this.dados.plano = novo;
          return responder(
            `Trocado para o plano ${novo.nome}, ${formatarValor(novo.valorMensal)}/mês, com até ${novo.maxDependentes} dependentes. ` +
              "Me passa o próximo nome, ou responda \"pronto\" se forem só esses."
          );
        }
        if (/^(nenhum|nenhuma|pronto|so isso|acabou|nao|não)[\s!.]*$/.test(t)) {
          this.etapa = "forma_pagamento";
          return responder(
            "Combinado. Como você prefere pagar a mensalidade: boleto com Pix todo mês, ou Pix Automático (autoriza uma vez e o banco debita sozinho)?"
          );
        }
        if (this.dados.dependentes.length >= plano!.maxDependentes) {
          // Limite do plano é regra, não sugestão: recusa e oferece o próximo.
          const proximo = PLANOS_FUNERARIA.find((p) => p.maxDependentes > plano!.maxDependentes);
          return responder(
            `O plano ${plano!.nome} cobre até ${plano!.maxDependentes} dependentes, e você já incluiu ${this.dados.dependentes.length}. ` +
              (proximo
                ? `Se quiser incluir mais gente, o plano ${proximo.nome} (${formatarValor(proximo.valorMensal)}/mês) cobre até ${proximo.maxDependentes} dependentes — é só responder "trocar para ${proximo.nome}". ` +
                  "Ou responda \"pronto\" para seguir com o plano atual."
                : "Responda \"pronto\" para seguir.")
          );
        }
        if (texto.split(/\s+/).filter(Boolean).length < 2) {
          return responder("Preciso do nome completo do dependente, com nome e sobrenome. Pode me passar?");
        }
        this.dados.dependentes.push(texto);
        const restam = plano!.maxDependentes - this.dados.dependentes.length;
        return responder(
          restam > 0
            ? `Dependente incluído (${this.dados.dependentes.length} de ${plano!.maxDependentes}). Me passa o próximo nome, ou responda "pronto" se forem só esses.`
            : `Dependente incluído. Você completou os ${plano!.maxDependentes} dependentes do plano ${plano!.nome}. Responda "pronto" para seguir.`
        );
      }
      case "forma_pagamento": {
        if (/\b(automatico|debita|sozinho)\b/.test(t)) {
          this.dados.formaPagamento = "pix_automatico";
        } else if (/\b(boleto|pix)\b/.test(t)) {
          this.dados.formaPagamento = "boleto_pix";
        } else {
          return responder(
            "Não entendi a forma de pagamento. Você prefere boleto com Pix todo mês ou Pix Automático?"
          );
        }
        this.estado = "aguardando_confirmacao";
        return responder(this.resumo());
      }
    }
  }

  private resumo(): string {
    const plano = this.dados.plano!;
    const dependentes = this.dados.dependentes.length
      ? this.dados.dependentes.join(", ")
      : "nenhum";
    const pagamento =
      this.dados.formaPagamento === "pix_automatico"
        ? "Pix Automático"
        : "boleto com Pix todo mês";
    return [
      "Confere comigo se está tudo certo:",
      `• Plano: ${plano.nome} — ${formatarValor(plano.valorMensal)}/mês`,
      `• Titular: ${this.dados.nomeTitular} (${this.dados.cidade})`,
      `• WhatsApp de contato: ${this.dados.telefoneContato!.exibicao}`,
      `• Dependentes: ${dependentes}`,
      `• Pagamento: ${pagamento}`,
      `• ${EMPRESA_FUNERARIA.carencia}`,
      "Posso fechar a assinatura assim? Responda \"sim\" para confirmar ou \"não\" para corrigir.",
    ].join("\n");
  }

  private confirmar(t: string): RespostaFuneraria {
    if (CONFIRMACAO.test(t)) {
      const plano = this.dados.plano!;
      const protocolo = `TESTE-${String(this.intencoesTeste.length + 1).padStart(4, "0")}`;
      // Ponte com o sistema interno, em modo de teste: monta e valida o
      // payload do contrato (referência estável derivada do protocolo,
      // vencimento dia 10, início hoje) e guarda em memória. Nada é
      // entregue de verdade aqui — a entrega padrão é a simulada, e a HTTP
      // só existe se construída explicitamente na implantação. Na casa
      // nova, é este payload que faz nascer cliente, contrato e a cobrança
      // no Inter, e a IA manda o boleto/Pix nesta conversa.
      const payloadSistema = montarPayloadAssinatura({
        protocolo,
        nome: this.dados.nomeTitular!,
        cpf: this.dados.cpfTitular!,
        telefone: this.dados.telefoneContato!.e164 ?? this.dados.telefoneContato!.exibicao,
        cidade: this.dados.cidade!,
        dependentes: this.dados.dependentes,
        planoId: plano.id,
        formaPagamento: this.dados.formaPagamento!,
      });
      // A intenção registrada continua só agregada, sem dado pessoal e sem
      // gerar cobrança; o dado pessoal fica só no payload em memória.
      this.intencoesTeste.push({
        protocolo,
        planoId: plano.id,
        quantidadeDependentes: this.dados.dependentes.length,
        formaPagamento: this.dados.formaPagamento!,
        modo: "teste",
        criadoEm: new Date().toISOString(),
      });
      this.ultimoPayloadSistema = payloadSistema;
      this.estado = "concluido_teste";
      return {
        estado: this.estado,
        escalado: false,
        protocoloTeste: protocolo,
        payloadSistema,
        resposta:
          `Assinatura registrada! Protocolo ${protocolo}. ` +
          `Todo mês eu te mando aqui o ${this.dados.formaPagamento === "pix_automatico" ? "aviso do Pix Automático" : "boleto com Pix"} de ${formatarValor(plano.valorMensal)}. ` +
          `Qualquer dúvida, é só chamar. Nosso plantão é 24 horas: ${EMPRESA_FUNERARIA.whatsappPlantao}.`,
      };
    }
    if (/^(nao|não|corrigir|errado)[\s!.]*$/.test(t)) {
      this.estado = "inicio";
      this.dados = { dependentes: [] };
      return {
        estado: this.estado,
        escalado: false,
        resposta:
          "Sem problema, não fechei nada. Me conta o que você quer corrigir, ou me diga qual plano quer assinar que a gente começa de novo.",
      };
    }
    return {
      estado: this.estado,
      escalado: false,
      resposta: "Só para confirmar: posso fechar a assinatura do jeito que resumi? Responda \"sim\" ou \"não\".",
    };
  }
}

/**
 * Texto do lembrete mensal que a IA mandaria com o boleto/Pix.
 * O envio de verdade depende de duas coisas que ainda não existem: o
 * sistema na casa nova gerando a cobrança no Inter e a credencial oficial
 * do WhatsApp da empresa. Aqui é só o texto, para teste e aprovação.
 */
export function textoLembreteMensal(dados: {
  nome: string;
  plano: PlanoFuneraria;
  vencimento: string; // "DD/MM/AAAA", como o cliente lê
  formaPagamento: "boleto_pix" | "pix_automatico";
  linkBoleto?: string;
  codigoPix?: string;
}): string {
  const primeiroNome = dados.nome.split(" ")[0];
  const valor = formatarValor(dados.plano.valorMensal);
  if (dados.formaPagamento === "pix_automatico") {
    return (
      `Olá, ${primeiroNome}! Passando para avisar que a mensalidade do seu plano ${dados.plano.nome}, ` +
      `de ${valor}, será debitada pelo Pix Automático no dia ${dados.vencimento}. ` +
      "Não precisa fazer nada. Qualquer dúvida, é só responder por aqui."
    );
  }
  const linhas = [
    `Olá, ${primeiroNome}! Chegou a mensalidade do seu plano ${dados.plano.nome}: ${valor}, com vencimento em ${dados.vencimento}.`,
    "Você pode pagar pelo Pix ou pelo boleto, na lotérica ou no banco.",
  ];
  if (dados.linkBoleto) linhas.push(`Boleto: ${dados.linkBoleto}`);
  if (dados.codigoPix) linhas.push(`Pix copia e cola: ${dados.codigoPix}`);
  linhas.push("Depois de pagar, não precisa mandar comprovante: a baixa é automática. Obrigado!");
  return linhas.join("\n");
}

/**
 * Envia o lembrete mensal pelo enviador recebido. O padrão é o simulado —
 * nenhum número real é acionado. Ligar o envio real é decisão de
 * implantação (credencial oficial da empresa + sistema na casa nova),
 * nunca um efeito colateral de chamar esta função.
 */
export async function enviarLembreteMensal(
  para: string,
  texto: string,
  enviador: EnviadorWhatsApp = new EnviadorSimulado()
): Promise<{ simulado: boolean; id?: string }> {
  const resultado = await enviador.enviarTexto(para, texto);
  return { simulado: resultado.simulado, id: resultado.id };
}
