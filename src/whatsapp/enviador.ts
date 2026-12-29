/**
 * Envio de mensagens pelo WhatsApp — sempre pela API oficial da Meta
 * (WhatsApp Cloud API / Graph API).
 *
 * Nada de biblioteca não oficial de WhatsApp Web: além de violar os termos
 * da Meta, ela coloca o número do cliente em risco de banimento.
 *
 * O envio fica atrás da interface `EnviadorWhatsApp`:
 * - `EnviadorSimulado`: padrão. Não chama rede nenhuma, só registra o que
 *   seria enviado. É o que testes e demonstração usam.
 * - `EnviadorGraphApi`: implementação real, preparada mas DESLIGADA.
 *   Só entra em ação com `WHATSAPP_MODO_ENVIO=real` no ambiente, junto de
 *   `WHATSAPP_ACCESS_TOKEN` e `WHATSAPP_PHONE_NUMBER_ID` (ver .env.example).
 *   Sem essas variáveis, nenhum código aqui fala com a Meta.
 */

export interface ResultadoEnvio {
  /** ID da mensagem devolvido pela Meta (ou ID fictício no modo simulado). */
  id?: string;
  simulado: boolean;
}

export interface EnviadorWhatsApp {
  enviarTexto(para: string, texto: string): Promise<ResultadoEnvio>;
}

/** Enviador de teste/demonstração: registra as mensagens em vez de enviar. */
export class EnviadorSimulado implements EnviadorWhatsApp {
  readonly enviadas: Array<{ para: string; texto: string }> = [];

  async enviarTexto(para: string, texto: string): Promise<ResultadoEnvio> {
    this.enviadas.push({ para, texto });
    return { id: `simulado_${this.enviadas.length}`, simulado: true };
  }
}

export interface ConfiguracaoGraphApi {
  accessToken: string;
  phoneNumberId: string;
  /** Versão da Graph API (ex.: "v21.0"). Confira a vigente na documentação da Meta. */
  versaoApi?: string;
  /** Injetável para teste; em produção usa o fetch global do Node. */
  fetchFn?: typeof fetch;
}

/** Envio real pela WhatsApp Cloud API (Graph API da Meta). */
export class EnviadorGraphApi implements EnviadorWhatsApp {
  private readonly accessToken: string;
  private readonly phoneNumberId: string;
  private readonly versaoApi: string;
  private readonly fetchFn: typeof fetch;

  constructor(config: ConfiguracaoGraphApi) {
    if (!config.accessToken?.trim()) throw new Error("WHATSAPP_ACCESS_TOKEN é obrigatório no modo de envio real");
    if (!config.phoneNumberId?.trim()) throw new Error("WHATSAPP_PHONE_NUMBER_ID é obrigatório no modo de envio real");
    this.accessToken = config.accessToken;
    this.phoneNumberId = config.phoneNumberId;
    this.versaoApi = config.versaoApi?.trim() || "v21.0";
    this.fetchFn = config.fetchFn ?? fetch;
  }

  async enviarTexto(para: string, texto: string): Promise<ResultadoEnvio> {
    const resposta = await this.fetchFn(
      `https://graph.facebook.com/${this.versaoApi}/${this.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.accessToken}`,
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to: para,
          type: "text",
          text: { preview_url: false, body: texto },
        }),
      }
    );
    if (!resposta.ok) {
      // O corpo do erro da Meta ajuda a diagnosticar; o token nunca entra aqui.
      const detalhe = (await resposta.text()).slice(0, 300);
      throw new Error(`WhatsApp Cloud API respondeu ${resposta.status}: ${detalhe}`);
    }
    const json = (await resposta.json()) as { messages?: Array<{ id?: string }> };
    return { id: json.messages?.[0]?.id, simulado: false };
  }
}

/**
 * Escolhe o enviador pelo ambiente. Padrão é simulado — envio real exige
 * `WHATSAPP_MODO_ENVIO=real` explícito, para ninguém ligar o canal do
 * cliente por acidente só de colar as credenciais no servidor.
 */
export function criarEnviadorWhatsApp(env: NodeJS.ProcessEnv = process.env): EnviadorWhatsApp {
  const modo = env.WHATSAPP_MODO_ENVIO?.trim().toLowerCase();
  if (!modo || modo === "simulado") return new EnviadorSimulado();
  if (modo !== "real") {
    throw new Error(`WHATSAPP_MODO_ENVIO inválido: "${modo}" (use "simulado" ou "real")`);
  }
  return new EnviadorGraphApi({
    accessToken: env.WHATSAPP_ACCESS_TOKEN ?? "",
    phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID ?? "",
    versaoApi: env.WHATSAPP_GRAPH_API_VERSION,
  });
}
