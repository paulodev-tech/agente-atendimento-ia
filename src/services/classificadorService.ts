import { Classificacao, Intencao } from "../types/atendimento";

const REGRAS: Array<{ intencao: Intencao; termos: string[] }> = [
  { intencao: "cancelamento", termos: ["cancelar", "cancela", "desmarcar", "não vou conseguir", "nao vou conseguir"] },
  { intencao: "confirmacao", termos: ["confirmo", "confirmado", "pode confirmar", "estarei aí", "estarei ai", "ok, vou"] },
  { intencao: "agendamento", termos: ["agendar", "marcar", "horário", "horario", "agenda", "remarcar", "quero um horário"] },
  { intencao: "preco", termos: ["preço", "preco", "quanto custa", "valor", "orçamento", "orcamento", "tabela"] },
  { intencao: "reclamacao", termos: ["reclamação", "reclamacao", "problema", "não funcionou", "nao funcionou", "atrasou", "péssimo", "pessimo"] },
];

export function extrairHorario(texto: string): string | undefined {
  const m = texto.toLowerCase().match(/(\d{1,2})\s*(?:h|:)(\d{2})?/);
  if (!m) return undefined;
  const hora = m[1].padStart(2, "0");
  const minuto = (m[2] ?? "00").padStart(2, "0");
  if (Number(hora) > 23 || Number(minuto) > 59) return undefined;
  return `${hora}:${minuto}`;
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
