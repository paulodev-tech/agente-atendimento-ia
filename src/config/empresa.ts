import fs from "fs";
import path from "path";

/**
 * Configuração da empresa atendida pelo agente.
 *
 * É o que muda de um cliente para outro na implantação: nome, serviços
 * (com preço), horários de funcionamento e textos das respostas.
 * Tudo isso fica num arquivo JSON (`empresa.json`, ou o caminho em
 * `EMPRESA_CONFIG`) — trocar de empresa não exige mexer no código.
 * Veja `empresa.exemplo.json` na raiz do projeto.
 */
export interface Servico {
  nome: string;
  /** Preço em reais. Sem preço, o agente cita o serviço sem valor. */
  preco?: number;
}

export type ChaveMensagem =
  | "cumprimento"
  | "agendamentoComHorario"
  | "agendamentoSemHorario"
  | "confirmacao"
  | "cancelamento"
  | "preco"
  | "reclamacao"
  | "naoEntendido"
  | "outro";

export interface ConfiguracaoEmpresa {
  nome: string;
  horarios?: string;
  servicos: Servico[];
  /** Textos personalizados; o que faltar usa o padrão. Placeholders: {nome}, {empresa}, {horario}, {horarios}, {servicos}. */
  mensagens: Partial<Record<ChaveMensagem, string>>;
}

const CHAVES_MENSAGEM: ChaveMensagem[] = [
  "cumprimento",
  "agendamentoComHorario",
  "agendamentoSemHorario",
  "confirmacao",
  "cancelamento",
  "preco",
  "reclamacao",
  "naoEntendido",
  "outro",
];

/** Sem arquivo de configuração o agente roda genérico, como na demonstração. */
export const CONFIGURACAO_PADRAO: ConfiguracaoEmpresa = {
  nome: "",
  servicos: [],
  mensagens: {},
};

function erro(campo: string, problema: string): Error {
  return new Error(`configuração da empresa inválida: "${campo}" ${problema}`);
}

/** Valida os dados lidos do JSON e devolve a configuração completa. Erro diz qual campo está errado. */
export function validarConfiguracao(dados: unknown): ConfiguracaoEmpresa {
  if (typeof dados !== "object" || dados === null || Array.isArray(dados)) {
    throw erro("empresa", "precisa ser um objeto JSON");
  }
  const d = dados as Record<string, unknown>;

  if (typeof d.nome !== "string" || !d.nome.trim()) {
    throw erro("nome", "é obrigatório e não pode ficar vazio");
  }
  if (d.horarios !== undefined && typeof d.horarios !== "string") {
    throw erro("horarios", "precisa ser texto (ex.: \"seg a sex, das 8h às 18h\")");
  }

  const servicos: Servico[] = [];
  if (d.servicos !== undefined) {
    if (!Array.isArray(d.servicos)) throw erro("servicos", "precisa ser uma lista");
    d.servicos.forEach((item, i) => {
      const s = item as Record<string, unknown>;
      if (typeof item !== "object" || item === null || typeof s.nome !== "string" || !s.nome.trim()) {
        throw erro(`servicos[${i}].nome`, "é obrigatório");
      }
      if (s.preco !== undefined && (typeof s.preco !== "number" || !Number.isFinite(s.preco) || s.preco < 0)) {
        throw erro(`servicos[${i}].preco`, "precisa ser um número maior ou igual a zero");
      }
      servicos.push({ nome: s.nome.trim(), ...(s.preco !== undefined ? { preco: s.preco as number } : {}) });
    });
  }

  const mensagens: ConfiguracaoEmpresa["mensagens"] = {};
  if (d.mensagens !== undefined) {
    if (typeof d.mensagens !== "object" || d.mensagens === null || Array.isArray(d.mensagens)) {
      throw erro("mensagens", "precisa ser um objeto com os textos das respostas");
    }
    for (const [chave, valor] of Object.entries(d.mensagens as Record<string, unknown>)) {
      if (!CHAVES_MENSAGEM.includes(chave as ChaveMensagem)) {
        throw erro(`mensagens.${chave}`, `não existe; use uma de: ${CHAVES_MENSAGEM.join(", ")}`);
      }
      if (typeof valor !== "string" || !valor.trim()) {
        throw erro(`mensagens.${chave}`, "precisa ser um texto não vazio");
      }
      mensagens[chave as ChaveMensagem] = valor;
    }
  }

  return {
    nome: d.nome.trim(),
    ...(typeof d.horarios === "string" && d.horarios.trim() ? { horarios: d.horarios.trim() } : {}),
    servicos,
    mensagens,
  };
}

/**
 * Lê a configuração de um arquivo JSON.
 * Sem caminho: usa `EMPRESA_CONFIG` do ambiente, senão `empresa.json` na
 * raiz do projeto se existir, senão a configuração padrão (genérica).
 * Arquivo indicado mas inválido/ilegível é erro explícito — melhor falhar
 * na subida do que atender cliente com a configuração errada.
 */
export function carregarConfiguracao(caminho?: string): ConfiguracaoEmpresa {
  const explicito = caminho ?? process.env.EMPRESA_CONFIG;
  const arquivo = explicito ?? path.join(process.cwd(), "empresa.json");
  if (!explicito && !fs.existsSync(arquivo)) return CONFIGURACAO_PADRAO;
  let bruto: string;
  try {
    bruto = fs.readFileSync(arquivo, "utf-8");
  } catch {
    throw new Error(`não consegui ler a configuração da empresa em "${arquivo}"`);
  }
  let dados: unknown;
  try {
    dados = JSON.parse(bruto);
  } catch {
    throw new Error(`configuração da empresa em "${arquivo}" não é um JSON válido`);
  }
  return validarConfiguracao(dados);
}

let atual: ConfiguracaoEmpresa | undefined;

/** Configuração vigente do processo (lida uma vez, na primeira mensagem). */
export function configuracaoAtual(): ConfiguracaoEmpresa {
  atual ??= carregarConfiguracao();
  return atual;
}

export function formatarPreco(preco: number): string {
  return preco.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** "Corte — R$ 40,00; Barba — R$ 25,00" (serviço sem preço entra só com o nome). */
export function listarServicos(config: ConfiguracaoEmpresa): string {
  return config.servicos
    .map((s) => (s.preco !== undefined ? `${s.nome} — ${formatarPreco(s.preco)}` : s.nome))
    .join("; ");
}

/** Troca os placeholders {nome}, {empresa}, {horario}, {horarios} e {servicos} do texto. */
export function aplicarModelo(
  modelo: string,
  variaveis: { nome: string; empresa: string; horario?: string; horarios?: string; servicos?: string }
): string {
  return modelo
    .replaceAll("{nome}", variaveis.nome)
    .replaceAll("{empresa}", variaveis.empresa)
    .replaceAll("{horario}", variaveis.horario ?? "")
    .replaceAll("{horarios}", variaveis.horarios ?? "")
    .replaceAll("{servicos}", variaveis.servicos ?? "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
