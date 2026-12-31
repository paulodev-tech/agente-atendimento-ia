/**
 * Ponte IA de WhatsApp → sistema interno da funerária — MODO DE TESTE.
 *
 * Quando o cliente confirma a assinatura na conversa (ver assinatura.ts),
 * os dados coletados viram um payload validado neste contrato fixo, que o
 * sistema interno vai receber em `POST /ponte/assinatura-whatsapp` com a
 * chave compartilhada no cabeçalho `x-ponte-chave`. O sistema será feito
 * para este contrato — mudar campo aqui é mudar o contrato dos dois lados.
 *
 * Enquanto o sistema não muda de casa, nada é entregue de verdade:
 * - o padrão é o `EntregadorSimuladoSistema`, que só registra em memória;
 * - o `EntregadorHttpSistema` só existe se for construído explicitamente
 *   com URL e chave por quem implanta. Não há URL nem chave padrão neste
 *   código, e a chave nunca vai no corpo nem em mensagem de erro.
 *
 * `referenciaExterna` é a chave de idempotência: derivada do protocolo da
 * conversa, estável numa confirmação repetida. Entregar o mesmo payload
 * duas vezes não pode criar dois clientes/contratos no sistema.
 */
import {
  cpfValido,
  normalizarTelefoneBrasileiro,
  PLANOS_FUNERARIA,
  type PlanoFuneraria,
} from "./assinatura";

export type PlanoIdSistema = PlanoFuneraria["id"];
export type FormaPagamentoSistema = "boleto_pix" | "pix_automatico";

export interface DependentePayloadSistema {
  nome: string;
}

/** Contrato fixo do payload entregue ao sistema interno. */
export interface PayloadAssinaturaSistema {
  /** Idempotência, sem espaços. Ex.: "whatsapp-teste-TESTE-0001". */
  referenciaExterna: string;
  origem: "whatsapp";
  modo: "teste";
  protocolo: string;
  nome: string;
  /** Só os 11 dígitos, sem pontuação. */
  cpf: string;
  /** Exibição "(33) 90000-0000" ou e164 "+5533900000000". */
  telefone: string;
  cidade: string;
  dependentes: DependentePayloadSistema[];
  planoId: PlanoIdSistema;
  formaPagamento: FormaPagamentoSistema;
  diaVencimento: 10;
  /** "AAAA-MM-DD". */
  dataInicio: string;
}

/** Dados da conversa confirmada, antes de virar payload do contrato. */
export interface DadosPayloadAssinatura {
  protocolo: string;
  nome: string;
  /** Com ou sem pontuação; o payload guarda só os dígitos. */
  cpf: string;
  /** Qualquer formato brasileiro aceito pela coleta; sai normalizado. */
  telefone: string;
  cidade: string;
  /** Nomes coletados na conversa (ou já no formato do contrato). */
  dependentes: Array<string | DependentePayloadSistema>;
  planoId: PlanoIdSistema;
  formaPagamento: FormaPagamentoSistema;
  /** Padrão: hoje. */
  dataInicio?: string;
  /** Padrão: derivada do protocolo ("whatsapp-teste-<protocolo>"). */
  referenciaExterna?: string;
}

function invalido(campo: string, detalhe: string): never {
  throw new Error(`payload de assinatura inválido: campo "${campo}" ${detalhe}`);
}

function textoObrigatorio(valor: unknown, campo: string): string {
  if (typeof valor !== "string" || !valor.trim()) {
    invalido(campo, "é obrigatório e precisa ser um texto não vazio");
  }
  return (valor as string).trim().replace(/\s+/g, " ");
}

function nomeCompleto(valor: unknown, campo: string): string {
  const nome = textoObrigatorio(valor, campo);
  if (nome.split(" ").length < 2) {
    invalido(campo, "precisa do nome completo, com nome e sobrenome");
  }
  return nome;
}

function dataValida(valor: unknown): string {
  const data = textoObrigatorio(valor, "dataInicio");
  const m = data.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) invalido("dataInicio", `precisa estar no formato AAAA-MM-DD (veio "${data}")`);
  const [, ano, mes, dia] = m as unknown as [string, string, string, string];
  const d = new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia)));
  if (
    d.getUTCFullYear() !== Number(ano) ||
    d.getUTCMonth() !== Number(mes) - 1 ||
    d.getUTCDate() !== Number(dia)
  ) {
    invalido("dataInicio", `"${data}" não é uma data de verdade`);
  }
  return data;
}

/**
 * Valida um payload contra o contrato e devolve uma cópia normalizada só
 * com os campos do contrato (telefone em e164 quando há DDD). Qualquer
 * campo fora do contrato recusa com erro dizendo qual campo e por quê —
 * payload inválido nunca é entregue, nem no modo simulado.
 */
export function validarPayloadAssinatura(payload: unknown): PayloadAssinaturaSistema {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw new Error("payload de assinatura inválido: precisa ser um objeto");
  }
  const p = payload as Record<string, unknown>;

  const referenciaExterna = textoObrigatorio(p.referenciaExterna, "referenciaExterna");
  if (/\s/.test(referenciaExterna)) {
    invalido("referenciaExterna", "não pode ter espaços (é a chave de idempotência)");
  }
  if (p.origem !== "whatsapp") invalido("origem", 'precisa ser "whatsapp"');
  if (p.modo !== "teste") invalido("modo", 'precisa ser "teste" enquanto a ponte não é oficial');

  const protocolo = textoObrigatorio(p.protocolo, "protocolo");
  if (/\s/.test(protocolo)) invalido("protocolo", "não pode ter espaços");

  const nome = nomeCompleto(p.nome, "nome");

  const cpf = textoObrigatorio(p.cpf, "cpf");
  if (!/^\d{11}$/.test(cpf)) {
    invalido("cpf", "precisa ter só os 11 dígitos, sem pontuação");
  }
  if (!cpfValido(cpf)) invalido("cpf", "não conferiu nos dígitos verificadores");

  const telefoneBruto = textoObrigatorio(p.telefone, "telefone");
  const telefone = normalizarTelefoneBrasileiro(telefoneBruto);
  if (!telefone) {
    invalido("telefone", `"${telefoneBruto}" não é um telefone brasileiro válido (DDD + número)`);
  }

  const cidade = textoObrigatorio(p.cidade, "cidade");
  if (cidade.length < 2) invalido("cidade", "precisa do nome da cidade");

  const plano = PLANOS_FUNERARIA.find((pl) => pl.id === p.planoId);
  if (!plano) {
    invalido(
      "planoId",
      `precisa ser um de ${PLANOS_FUNERARIA.map((pl) => `"${pl.id}"`).join(", ")} (veio "${String(p.planoId)}")`
    );
  }
  if (p.formaPagamento !== "boleto_pix" && p.formaPagamento !== "pix_automatico") {
    invalido("formaPagamento", `precisa ser "boleto_pix" ou "pix_automatico" (veio "${String(p.formaPagamento)}")`);
  }

  if (!Array.isArray(p.dependentes)) {
    invalido("dependentes", "precisa ser uma lista (vazia quando não há dependente)");
  }
  const dependentes = (p.dependentes as unknown[]).map((dep, i) => {
    const nomeDep =
      typeof dep === "object" && dep !== null ? (dep as Record<string, unknown>).nome : undefined;
    return { nome: nomeCompleto(nomeDep, `dependentes[${i}].nome`) };
  });
  if (dependentes.length > plano!.maxDependentes) {
    invalido(
      "dependentes",
      `o plano ${plano!.nome} cobre até ${plano!.maxDependentes} dependentes e vieram ${dependentes.length}`
    );
  }

  if (p.diaVencimento !== 10) {
    invalido("diaVencimento", `precisa ser 10 (veio ${String(p.diaVencimento)})`);
  }

  return {
    referenciaExterna,
    origem: "whatsapp",
    modo: "teste",
    protocolo,
    nome,
    cpf,
    telefone: telefone!.e164 ?? telefone!.exibicao,
    cidade,
    dependentes,
    planoId: plano!.id,
    formaPagamento: p.formaPagamento as FormaPagamentoSistema,
    diaVencimento: 10,
    dataInicio: dataValida(p.dataInicio),
  };
}

function hojeISO(): string {
  const agora = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;
}

/**
 * Monta o payload do contrato a partir dos dados confirmados na conversa.
 * A referência externa é estável (derivada do protocolo), o vencimento é
 * sempre dia 10 e a data de início é hoje, salvo se informada. O resultado
 * passa pela mesma validação da entrega: dado fora do contrato recusa aqui,
 * com o campo nomeado, em vez de ir para o sistema.
 */
export function montarPayloadAssinatura(dados: DadosPayloadAssinatura): PayloadAssinaturaSistema {
  return validarPayloadAssinatura({
    referenciaExterna: dados.referenciaExterna ?? `whatsapp-teste-${dados.protocolo}`,
    origem: "whatsapp",
    modo: "teste",
    protocolo: dados.protocolo,
    nome: dados.nome,
    cpf: typeof dados.cpf === "string" ? dados.cpf.replace(/\D/g, "") : dados.cpf,
    telefone: dados.telefone,
    cidade: dados.cidade,
    dependentes: dados.dependentes.map((dep) =>
      typeof dep === "string" ? { nome: dep } : dep
    ),
    planoId: dados.planoId,
    formaPagamento: dados.formaPagamento,
    diaVencimento: 10,
    dataInicio: dados.dataInicio ?? hojeISO(),
  });
}

export interface ResultadoEntregaPayloadSistema {
  simulado: boolean;
  status?: number;
  resposta?: unknown;
  /** Verdadeiro quando a referência já tinha sido entregue (idempotência). */
  jaExistia?: boolean;
}

export interface EntregadorPayloadSistema {
  entregar(payload: PayloadAssinaturaSistema): Promise<ResultadoEntregaPayloadSistema>;
}

/**
 * Entregador padrão em modo de teste: registra as entregas em memória, sem
 * rede nenhuma. Idempotente por `referenciaExterna` — entregar a mesma
 * referência de novo devolve `jaExistia: true` sem duplicar o registro.
 */
export class EntregadorSimuladoSistema implements EntregadorPayloadSistema {
  readonly entregas: PayloadAssinaturaSistema[] = [];

  async entregar(payload: PayloadAssinaturaSistema): Promise<ResultadoEntregaPayloadSistema> {
    const validado = validarPayloadAssinatura(payload);
    const jaExistia = this.entregas.some(
      (e) => e.referenciaExterna === validado.referenciaExterna
    );
    if (!jaExistia) this.entregas.push(validado);
    return {
      simulado: true,
      jaExistia,
      resposta: { referenciaExterna: validado.referenciaExterna, registrado: !jaExistia },
    };
  }
}

/**
 * Entrega real ao sistema interno: POST JSON na URL recebida (a rota é
 * `/ponte/assinatura-whatsapp`), com a chave compartilhada no cabeçalho
 * `x-ponte-chave`. Só existe se construído explicitamente com URL e chave
 * por quem implanta — não há padrão neste código, e construir a classe é a
 * decisão de ligar a ponte. Erro HTTP recusa com o status, sem ecoar a
 * chave nem o corpo (que pode trazer dado pessoal de volta).
 */
export class EntregadorHttpSistema implements EntregadorPayloadSistema {
  private readonly url: string;
  private readonly chave: string;
  private readonly fetchImpl: typeof fetch;

  constructor(url: string, chave: string, fetchImpl: typeof fetch = fetch) {
    if (!url?.trim()) {
      throw new Error("EntregadorHttpSistema: URL do sistema interno é obrigatória (sem padrão no código)");
    }
    let parsed: URL;
    try {
      parsed = new URL(url.trim());
    } catch {
      throw new Error("EntregadorHttpSistema: URL do sistema interno inválida");
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("EntregadorHttpSistema: URL do sistema interno precisa ser http ou https");
    }
    if (!chave?.trim()) {
      throw new Error("EntregadorHttpSistema: chave compartilhada (x-ponte-chave) é obrigatória (sem padrão no código)");
    }
    this.url = url.trim();
    this.chave = chave.trim();
    this.fetchImpl = fetchImpl;
  }

  async entregar(payload: PayloadAssinaturaSistema): Promise<ResultadoEntregaPayloadSistema> {
    const validado = validarPayloadAssinatura(payload);
    const respostaHttp = await this.fetchImpl(this.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-ponte-chave": this.chave,
      },
      body: JSON.stringify(validado),
    });
    const texto = await respostaHttp.text().catch(() => "");
    let resposta: unknown;
    if (texto) {
      try {
        resposta = JSON.parse(texto);
      } catch {
        resposta = texto;
      }
    }
    if (!respostaHttp.ok) {
      throw new Error(
        `entrega ao sistema interno recusada: HTTP ${respostaHttp.status} (referência ${validado.referenciaExterna})`
      );
    }
    const jaExistia =
      typeof resposta === "object" &&
      resposta !== null &&
      typeof (resposta as Record<string, unknown>).jaExistia === "boolean"
        ? ((resposta as Record<string, unknown>).jaExistia as boolean)
        : undefined;
    return { simulado: false, status: respostaHttp.status, resposta, jaExistia };
  }
}
