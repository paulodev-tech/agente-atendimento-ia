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

// Cumprimento isolado ("bom dia", "olá") não é mensagem não entendida:
// no WhatsApp quase toda conversa começa assim. Ele só vale quando não há
// outra intenção na mesma mensagem ("bom dia, quero agendar" é agendamento).
const CUMPRIMENTO_ISOLADO =
  /^(bom dia|boa tarde|boa noite|olá|ola|oi|opa|e aí|e ai|hey|hello)[\s!.,]*$/;

export function classificarPorRegras(texto: string): Classificacao {
  const t = texto.toLowerCase().trim();
  let melhor: { intencao: Intencao; pontos: number } = { intencao: "outro", pontos: 0 };
  for (const regra of REGRAS) {
    const pontos = regra.termos.filter((termo) => t.includes(termo)).length;
    if (pontos > melhor.pontos) melhor = { intencao: regra.intencao, pontos };
  }
  if (melhor.pontos === 0 && CUMPRIMENTO_ISOLADO.test(t)) {
    return { intencao: "cumprimento", confianca: 0.95, fonte: "regras" };
  }
  return {
    intencao: melhor.intencao,
    confianca: melhor.pontos === 0 ? 0.3 : Math.min(0.6 + melhor.pontos * 0.15, 0.95),
    fonte: "regras",
    horarioSugerido: extrairHorario(texto),
  };
}

/**
 * Classificação com IA (OpenAI ou Gemini) quando há chave no ambiente.
 * Sem chave — ou se a chamada falhar — usa as regras. Nunca quebra o fluxo.
 */
export async function classificar(texto: string): Promise<Classificacao> {
  const openai = process.env.OPENAI_API_KEY;
  const gemini = process.env.GEMINI_API_KEY;
  if (!openai && !gemini) return classificarPorRegras(texto);
  try {
    const prompt =
      "Classifique a intenção da mensagem de um cliente em uma destas categorias: " +
      "agendamento, confirmacao, cancelamento, preco, reclamacao, cumprimento, outro. " +
      "Cumprimento é só a saudação isolada, sem outro pedido na mensagem. " +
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
    const validas: Intencao[] = ["agendamento", "confirmacao", "cancelamento", "preco", "reclamacao", "cumprimento", "outro"];
    if (!validas.includes(intencao)) return classificarPorRegras(texto);
    return { intencao, confianca: 0.9, fonte: "ia", horarioSugerido: extrairHorario(texto) };
  } catch {
    return classificarPorRegras(texto);
  }
}
