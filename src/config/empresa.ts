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
  | "agendamentoForaDoHorario"
  | "confirmacao"
  | "cancelamento"
  | "preco"
  | "reclamacao"
  | "falarComHumano"
  | "naoEntendido"
  | "outro";

export interface ConfiguracaoEmpresa {
  nome: string;
  horarios?: string;
  servicos: Servico[];
  /** Textos personalizados; o que faltar usa o padrão. Placeholders: {nome}, {empresa}, {horario}, {horarios}, {funcionamento}, {servicos}. */
  mensagens: Partial<Record<ChaveMensagem, string>>;
}

const CHAVES_MENSAGEM: ChaveMensagem[] = [
  "cumprimento",
  "agendamentoComHorario",
  "agendamentoSemHorario",
  "agendamentoForaDoHorario",
  "confirmacao",
  "cancelamento",
  "preco",
  "reclamacao",
  "falarComHumano",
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

/** Troca os placeholders {nome}, {empresa}, {horario}, {horarios}, {funcionamento} e {servicos} do texto. */
export function aplicarModelo(
  modelo: string,
  variaveis: {
    nome: string;
    empresa: string;
    horario?: string;
    horarios?: string;
    funcionamento?: string;
    servicos?: string;
  }
): string {
  return modelo
    .replaceAll("{nome}", variaveis.nome)
    .replaceAll("{empresa}", variaveis.empresa)
    .replaceAll("{horario}", variaveis.horario ?? "")
    .replaceAll("{horarios}", variaveis.horarios ?? "")
    .replaceAll("{funcionamento}", variaveis.funcionamento ?? "")
    .replaceAll("{servicos}", variaveis.servicos ?? "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Nomes dos dias da semana, índice 0 = domingo (igual ao `getDay()` do Date). */
export const NOMES_DIA_SEMANA = [
  "domingo",
  "segunda-feira",
  "terça-feira",
  "quarta-feira",
  "quinta-feira",
  "sexta-feira",
  "sábado",
];

/** Faixa de atendimento de um dia, em minutos desde a meia-noite. */
export interface FaixaFuncionamento {
  abreMinutos: number;
  fechaMinutos: number;
}

/** Grade da semana: índice 0 = domingo ... 6 = sábado; `null` = fechado naquele dia. */
export type FuncionamentoSemanal = Array<FaixaFuncionamento | null>;

const DIA_POR_TOKEN: Record<string, number> = {
  dom: 0,
  domingo: 0,
  seg: 1,
  segunda: 1,
  ter: 2,
  "terça": 2,
  terca: 2,
  qua: 3,
  quarta: 3,
  qui: 4,
  quinta: 4,
  sex: 5,
  sexta: 5,
  sab: 6,
  "sáb": 6,
  sabado: 6,
  "sábado": 6,
};

/** Palavras que podem aparecer antes da faixa sem indicar dia ("das 8h às 18h" = todo dia). */
const PALAVRAS_SEM_DIA = new Set(["das", "de", "do", "da", "todos", "os", "dias", "dia"]);

function tokensDe(texto: string): string[] {
  return texto.split(/[^a-záéíóúâêôãõç]+/).filter(Boolean);
}

/** Dias citados num trecho: faixa ("seg a sex"), lista ("seg, qua e sex") ou dia único. */
function diasDoTrecho(antesDaFaixa: string): number[] | undefined {
  const tokens = tokensDe(antesDaFaixa);
  const dias = tokens.filter((t) => t in DIA_POR_TOKEN).map((t) => DIA_POR_TOKEN[t]);
  if (dias.length === 0) {
    // Sem dia citado só vale se o trecho for só conectivo ("das 8h às 18h"):
    // texto livre tipo "horário comercial" não vira grade inventada.
    return tokens.every((t) => PALAVRAS_SEM_DIA.has(t)) ? [0, 1, 2, 3, 4, 5, 6] : undefined;
  }
  const iA = tokens.indexOf("a");
  if (dias.length === 2 && iA > 0 && tokens[iA - 1] in DIA_POR_TOKEN && tokens[iA + 1] in DIA_POR_TOKEN) {
    const faixa: number[] = [];
    for (let d = dias[0]; ; d = (d + 1) % 7) {
      faixa.push(d);
      if (d === dias[1]) break;
    }
    return faixa;
  }
  return [...new Set(dias)];
}

/**
 * Interpreta o texto de `horarios` como grade semanal, para conferir se o
 * horário pedido pelo cliente cai dentro do expediente. Formato reconhecido:
 * trechos separados por ";", cada um com dias (faixa, lista ou dia único) e
 * faixa de horas — ex.: "seg a sex, das 9h às 19h; sáb, das 8h às 17h".
 * Dia não citado é dia fechado; trecho "dom fechado" também é aceito.
 * Texto fora desse padrão devolve `undefined`: sem grade confiável, o agente
 * não barra agendamento nenhum (melhor não conferir do que inventar horário).
 */
export function interpretarHorarios(horarios?: string): FuncionamentoSemanal | undefined {
  if (!horarios?.trim()) return undefined;
  const semana: FuncionamentoSemanal = [null, null, null, null, null, null, null];
  let temFaixa = false;
  for (const trechoBruto of horarios.split(";")) {
    const trecho = trechoBruto.trim().toLowerCase();
    if (!trecho) continue;
    const m = trecho.match(
      /(\d{1,2})(?:h(\d{2})?|:(\d{2}))?\s*(?:às|as|-|–|a)\s*(\d{1,2})(?:h(\d{2})?|:(\d{2}))?/
    );
    if (!m) {
      // Único trecho sem faixa aceito é dia fechado explícito ("dom fechado").
      const dias = trecho.includes("fechado") ? diasDoTrecho(trecho.replace("fechado", "")) : undefined;
      if (!dias || dias.length === 7) return undefined;
      for (const d of dias) semana[d] = null;
      continue;
    }
    const abre = Number(m[1]) * 60 + Number(m[2] ?? m[3] ?? 0);
    const fecha = Number(m[4]) * 60 + Number(m[5] ?? m[6] ?? 0);
    if (Number(m[1]) > 23 || Number(m[4]) > 24 || abre >= fecha || fecha > 24 * 60) return undefined;
    if (Number(m[2] ?? m[3] ?? 0) > 59 || Number(m[5] ?? m[6] ?? 0) > 59) return undefined;
    const dias = diasDoTrecho(trecho.slice(0, m.index));
    if (!dias) return undefined;
    for (const d of dias) semana[d] = { abreMinutos: abre, fechaMinutos: fecha };
    temFaixa = true;
  }
  return temFaixa ? semana : undefined;
}

/** 540 -> "9h", 570 -> "9h30" (jeito que o cliente lê no WhatsApp). */
export function formatarHora(minutos: number): string {
  const hora = Math.floor(minutos / 60);
  const minuto = minutos % 60;
  return minuto === 0 ? `${hora}h` : `${hora}h${String(minuto).padStart(2, "0")}`;
}
