import { Classificacao, Intencao } from "../types/atendimento";

const REGRAS: Array<{ intencao: Intencao; termos: string[] }> = [
  { intencao: "cancelamento", termos: ["cancelar", "cancela", "desmarcar", "não vou conseguir", "nao vou conseguir"] },
  { intencao: "confirmacao", termos: ["confirmo", "confirmado", "pode confirmar", "estarei aí", "estarei ai", "ok, vou"] },
  { intencao: "agendamento", termos: ["agendar", "marcar", "horário", "horario", "agenda", "remarcar", "quero um horário"] },
  { intencao: "preco", termos: ["preço", "preco", "quanto custa", "valor", "orçamento", "orcamento", "tabela"] },
  { intencao: "reclamacao", termos: ["reclamação", "reclamacao", "problema", "não funcionou", "nao funcionou", "atrasou", "péssimo", "pessimo"] },
];

const HORAS_POR_EXTENSO: Record<string, number> = {
  uma: 1, um: 1, duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6,
  sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
};

/** Hora citada com período do dia ("3 da tarde") na escala de 24h; `undefined` se não fecha. */
function converterPeriodo(hora: number, periodo: string): number | undefined {
  if (hora < 1 || hora > 23) return undefined;
  if (periodo === "manha") {
    if (hora > 12) return undefined; // "15 da manhã" não é horário, é erro de digitação
    return hora === 12 ? 0 : hora;
  }
  if (periodo === "noite" && hora === 12) return 0; // "12 da noite" é meia-noite
  return hora < 12 ? hora + 12 : hora; // tarde/noite: 3 vira 15; "15h da tarde" já vem em 24h
}

/**
 * Horário pedido na mensagem: formato clássico ("14h30", "14:30", "9h") e o
 * jeito que cliente escreve no WhatsApp ("3 da tarde", "duas e meia da
 * tarde", "7 da noite", "meio-dia", "meia-noite"). Sem período nem "h", hora
 * solta ("às 3") continua de fora: é ambígua entre manhã e tarde, e o agente
 * perguntar de novo é melhor que agendar 12h errado. Vale a primeira menção
 * válida; horário inválido ("25h") é ignorado sem esconder um válido depois.
 */
export function extrairHorario(texto: string): string | undefined {
  const t = semAcentos(texto.toLowerCase());
  const candidatos: Array<{ indice: number; prioridade: number; horario: string }> = [];
  const registrar = (indice: number, prioridade: number, hora: number, minuto: number): void => {
    if (hora > 23 || minuto > 59) return;
    candidatos.push({
      indice,
      prioridade,
      horario: `${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}`,
    });
  };

  for (const m of t.matchAll(/\bmeio[-\s]dia\b/g)) registrar(m.index, 0, 12, 0);
  for (const m of t.matchAll(/\bmeia[-\s]noite\b/g)) registrar(m.index, 0, 0, 0);

  // Número com período: "3 da tarde", "3h30 da tarde", "3 e meia da tarde".
  const numericoPeriodo =
    /(?<!\d)(\d{1,2})(?:\s*[:h]\s*(\d{2}))?(\s+e\s+meia)?\s+(?:da|de)\s+(manha|tarde|noite)\b/g;
  for (const m of t.matchAll(numericoPeriodo)) {
    const hora = converterPeriodo(Number(m[1]), m[4]);
    if (hora !== undefined) registrar(m.index, 0, hora, m[2] ? Number(m[2]) : m[3] ? 30 : 0);
  }
  // Hora por extenso com período: "duas e meia da tarde", "uma da tarde".
  const extensoPeriodo =
    /\b(uma|um|duas|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze)(\s+e\s+meia)?\s+(?:da|de)\s+(manha|tarde|noite)\b/g;
  for (const m of t.matchAll(extensoPeriodo)) {
    const hora = converterPeriodo(HORAS_POR_EXTENSO[m[1]], m[3]);
    if (hora !== undefined) registrar(m.index, 0, hora, m[2] ? 30 : 0);
  }
  // Formato clássico; (?<!\d)/(?!\d) evitam ler pedaço de número maior ("100h").
  for (const m of t.matchAll(/(?<!\d)(\d{1,2})\s*(?:h|:)\s*(\d{1,2})?(?!\d)/g)) {
    registrar(m.index, 1, Number(m[1]), m[2] ? Number(m[2].padStart(2, "0")) : 0);
  }

  // Primeira menção vence; no mesmo ponto, período ("3h da tarde") vence o
  // formato clássico que leria só o "3h".
  candidatos.sort((a, b) => a.indice - b.indice || a.prioridade - b.prioridade);
  return candidatos[0]?.horario;
}

function semAcentos(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/**
 * Dia da semana pedido na mensagem, para conferir contra o funcionamento da
 * empresa: dia nomeado ("sábado às 10h", "segunda-feira") ou relativo
 * ("hoje", "amanhã", "depois de amanhã", resolvidos a partir de `referencia`).
 * Vale a primeira menção na mensagem. Sem dia citado, devolve `undefined` —
 * quem chama decide o que fazer só com a hora.
 */
export function extrairDiaSemana(
  texto: string,
  referencia: Date = new Date()
): { diaSemana: number; rotulo: string } | undefined {
  const t = semAcentos(texto.toLowerCase());
  const candidatos: Array<{ indice: number; diaSemana: number; rotulo: string }> = [];
  const relativo = (padrao: RegExp, deslocamento: number, rotulo: string): void => {
    const m = t.match(padrao);
    if (m?.index !== undefined) {
      candidatos.push({ indice: m.index, diaSemana: (referencia.getDay() + deslocamento) % 7, rotulo });
    }
  };
  relativo(/\bdepois de amanha\b/, 2, "depois de amanhã");
  relativo(/\bamanha\b/, 1, "amanhã");
  relativo(/\bhoje\b/, 0, "hoje");
  const nomeados: Array<[RegExp, number, string]> = [
    [/\bdomingo\b|\bdom\b/, 0, "domingo"],
    [/\bsegunda(?:-feira)?\b/, 1, "segunda-feira"],
    [/\bterca(?:-feira)?\b/, 2, "terça-feira"],
    [/\bquarta(?:-feira)?\b/, 3, "quarta-feira"],
    [/\bquinta(?:-feira)?\b/, 4, "quinta-feira"],
    [/\bsexta(?:-feira)?\b/, 5, "sexta-feira"],
    [/\bsabado\b|\bsab\b/, 6, "sábado"],
  ];
  for (const [padrao, diaSemana, rotulo] of nomeados) {
    const m = t.match(padrao);
    if (m?.index !== undefined) candidatos.push({ indice: m.index, diaSemana, rotulo });
  }
  // "depois de amanhã" contém "amanhã": a menção que começa antes é a certa.
  candidatos.sort((a, b) => a.indice - b.indice);
  const escolhido = candidatos[0];
  return escolhido ? { diaSemana: escolhido.diaSemana, rotulo: escolhido.rotulo } : undefined;
}

// Pedido explícito de falar com uma pessoa ("quero falar com um atendente",
// "não quero robô", só "atendente"). É a intenção que vence todas as outras:
// se o cliente pediu humano, insistir no robô — mesmo respondendo o preço ou
// o horário que ele citou junto — é o que mais irrita. Menção a atendente
// sem pedido ("o atendente me ligou ontem") não entra: os padrões exigem o
// verbo de pedido colado no alvo, ou a palavra sozinha na mensagem.
const PEDIDOS_HUMANO: RegExp[] = [
  /\b(?:falar|conversar) com (?:um |uma |o |a )?(?:humano|atendente|pessoa|alguem|gerente|responsavel|dono|dona)\b/,
  /\b(?:quero|preciso(?: de)?|chama|chamar) (?:um |uma |o |a )?(?:humano|atendente|pessoa|alguem|gerente|responsavel)\b/,
  /\b(?:me )?(?:passa|passar|transfere|transferir)(?:-me)? (?:pra|para|com) (?:um |uma |o |a )?(?:humano|atendente|pessoa|alguem|gerente|responsavel)\b/,
  /\batendimento humano\b|\batendente humano\b|\bpessoa de verdade\b/,
  /\bnao quero (?:falar com )?(?:um |uma )?(?:robo|bot|maquina)\b/,
  /^\s*(?:atendente|humano)[\s!.]*$/,
];

export function pediuFalarComHumano(texto: string): boolean {
  const t = semAcentos(texto.toLowerCase().trim());
  return PEDIDOS_HUMANO.some((padrao) => padrao.test(t));
}

// Cumprimento isolado ("bom dia", "olá") não é mensagem não entendida:
// no WhatsApp quase toda conversa começa assim. Ele só vale quando não há
// outra intenção na mesma mensagem ("bom dia, quero agendar" é agendamento).
const CUMPRIMENTO_ISOLADO =
  /^(bom dia|boa tarde|boa noite|olá|ola|oi|opa|e aí|e ai|hey|hello)[\s!.,]*$/;

export function classificarPorRegras(texto: string, referencia: Date = new Date()): Classificacao {
  // Pedido de humano vem antes de qualquer outra intenção da mesma mensagem.
  if (pediuFalarComHumano(texto)) {
    return { intencao: "falar_com_humano", confianca: 0.95, fonte: "regras" };
  }
  const t = texto.toLowerCase().trim();
  let melhor: { intencao: Intencao; pontos: number } = { intencao: "outro", pontos: 0 };
  for (const regra of REGRAS) {
    const pontos = regra.termos.filter((termo) => t.includes(termo)).length;
    if (pontos > melhor.pontos) melhor = { intencao: regra.intencao, pontos };
  }
  if (melhor.pontos === 0 && CUMPRIMENTO_ISOLADO.test(t)) {
    return { intencao: "cumprimento", confianca: 0.95, fonte: "regras" };
  }
  const dia = extrairDiaSemana(texto, referencia);
  return {
    intencao: melhor.intencao,
    confianca: melhor.pontos === 0 ? 0.3 : Math.min(0.6 + melhor.pontos * 0.15, 0.95),
    fonte: "regras",
    horarioSugerido: extrairHorario(texto),
    ...(dia ? { diaSemanaSugerido: dia.diaSemana, rotuloDiaSugerido: dia.rotulo } : {}),
  };
}

/**
 * Classificação com IA (OpenAI ou Gemini) quando há chave no ambiente.
 * Sem chave — ou se a chamada falhar — usa as regras. Nunca quebra o fluxo.
 */
export async function classificar(texto: string, referencia: Date = new Date()): Promise<Classificacao> {
  // Pedido explícito de humano é determinístico: nem chama a IA, para o
  // cliente nunca ficar preso no robô por uma classificação errada.
  if (pediuFalarComHumano(texto)) return classificarPorRegras(texto, referencia);
  const openai = process.env.OPENAI_API_KEY;
  const gemini = process.env.GEMINI_API_KEY;
  if (!openai && !gemini) return classificarPorRegras(texto, referencia);
  try {
    const prompt =
      "Classifique a intenção da mensagem de um cliente em uma destas categorias: " +
      "agendamento, confirmacao, cancelamento, preco, reclamacao, cumprimento, falar_com_humano, outro. " +
      "Cumprimento é só a saudação isolada, sem outro pedido na mensagem. " +
      "Falar_com_humano é o cliente pedindo para falar com uma pessoa/atendente. " +
      `Responda só com a categoria. Mensagem: "${texto}"`;
    let resposta = "";
    if (openai) {
      const r = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${openai}` },
        body: JSON.stringify({
          model: "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }],
          temperature: 0,
        }),
      });
      if (!r.ok) throw new Error(`OpenAI ${r.status}`);
      const json: any = await r.json();
      resposta = json.choices?.[0]?.message?.content ?? "";
    } else {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${gemini}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
        }
      );
      if (!r.ok) throw new Error(`Gemini ${r.status}`);
      const json: any = await r.json();
      resposta = json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    }
    const intencao = resposta.trim().toLowerCase() as Intencao;
    const validas: Intencao[] = ["agendamento", "confirmacao", "cancelamento", "preco", "reclamacao", "cumprimento", "falar_com_humano", "outro"];
    if (!validas.includes(intencao)) return classificarPorRegras(texto, referencia);
    // Dia e hora saem das regras mesmo com IA: é dado exato, não interpretação.
    const dia = extrairDiaSemana(texto, referencia);
    return {
      intencao,
      confianca: 0.9,
      fonte: "ia",
      horarioSugerido: extrairHorario(texto),
      ...(dia ? { diaSemanaSugerido: dia.diaSemana, rotuloDiaSugerido: dia.rotulo } : {}),
    };
  } catch {
    return classificarPorRegras(texto, referencia);
  }
}
