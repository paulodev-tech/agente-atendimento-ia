import crypto from "crypto";
import { processarMensagem } from "../services/atendimentoService";
import { Atendimento } from "../types/atendimento";
import { EnviadorWhatsApp } from "./enviador";

/**
 * Webhook oficial do WhatsApp Cloud API (Meta).
 *
 * - Verificação (GET): a Meta chama com `hub.mode`, `hub.verify_token` e
 *   `hub.challenge`; só devolvemos o challenge se o token bater com o
 *   `WHATSAPP_VERIFY_TOKEN` configurado no servidor.
 * - Recebimento (POST): payload no formato oficial
 *   `entry[].changes[].value.messages[]`. Cada mensagem de texto passa pelo
 *   mesmo motor de atendimento da API/painel (`processarMensagem`) e a
 *   resposta sai pelo `EnviadorWhatsApp` (simulado por padrão).
 * - Eventos que não são mensagem do cliente (status de entrega/leitura)
 *   são ignorados, e mensagem repetida (a Meta reenvia webhook que não
 *   recebe 200 a tempo) não gera resposta duplicada.
 */

export interface MensagemWhatsApp {
  /** ID da mensagem na Meta (wamid...), usado para não responder duas vezes. */
  id: string;
  /** Telefone do cliente (wa_id), é para quem a resposta volta. */
  de: string;
  /** Nome do perfil do cliente, quando a Meta manda em `contacts`. */
  nome: string;
  tipo: string;
  texto: string;
}

/** Extrai as mensagens do cliente do payload oficial; ignora status e ruído. */
export function extrairMensagens(payload: unknown): MensagemWhatsApp[] {
  const mensagens: MensagemWhatsApp[] = [];
  const entries = (payload as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return mensagens;

  for (const entry of entries) {
    const changes = (entry as { changes?: unknown[] })?.changes;
    if (!Array.isArray(changes)) continue;
    for (const change of changes) {
      const value = (change as { value?: Record<string, unknown> })?.value;
      const brutas = value?.messages;
      if (!Array.isArray(brutas)) continue; // ex.: value.statuses (entregue/lido)

      const nomes = new Map<string, string>();
      if (Array.isArray(value?.contacts)) {
        for (const contato of value.contacts as Array<Record<string, any>>) {
          if (contato?.wa_id && contato?.profile?.name) nomes.set(String(contato.wa_id), String(contato.profile.name));
        }
      }

      for (const bruta of brutas as Array<Record<string, any>>) {
        if (!bruta?.id || !bruta?.from) continue;
        const tipo = String(bruta.type ?? "desconhecido");
        // Áudio/imagem/documento: o agente não interpreta, então registra o
        // tipo como texto — a confiança cai e o caso escala para humano,
        // em vez de o cliente ficar sem resposta.
        const texto =
          tipo === "text" && typeof bruta.text?.body === "string" && bruta.text.body.trim()
            ? bruta.text.body
            : `[mensagem do tipo ${tipo} recebida pelo WhatsApp]`;
        mensagens.push({
          id: String(bruta.id),
          de: String(bruta.from),
          nome: nomes.get(String(bruta.from)) ?? String(bruta.from),
          tipo,
          texto,
        });
      }
    }
  }
  return mensagens;
}

function igualEmTempoConstante(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

/**
 * Verificação do webhook (GET da Meta). Devolve o challenge para responder
 * em texto puro, ou `null` quando a verificação falha (responder 403).
 */
export function verificarWebhook(
  query: Record<string, unknown>,
  verifyToken: string | undefined
): string | null {
  if (!verifyToken) return null;
  if (query["hub.mode"] !== "subscribe") return null;
  const token = query["hub.verify_token"];
  const challenge = query["hub.challenge"];
  if (typeof token !== "string" || typeof challenge !== "string") return null;
  return igualEmTempoConstante(token, verifyToken) ? challenge : null;
}

/**
 * Assinatura `X-Hub-Signature-256` da Meta (HMAC-SHA256 do corpo cru com o
 * app secret). Só é exigida quando `WHATSAPP_APP_SECRET` está configurado.
 */
export function assinaturaValida(
  corpoCru: Buffer | string,
  assinatura: string | undefined,
  appSecret: string
): boolean {
  if (!assinatura?.startsWith("sha256=")) return false;
  const esperado =
    "sha256=" + crypto.createHmac("sha256", appSecret).update(corpoCru).digest("hex");
  return igualEmTempoConstante(assinatura, esperado);
}

export interface ResultadoWebhook {
  idMensagem: string;
  de: string;
  atendimentoId: string;
  status: Atendimento["status"];
  resposta: string;
  envio: "simulado" | "real" | "erro";
  erroEnvio?: string;
}

export interface DependenciasWebhook {
  enviador: EnviadorWhatsApp;
  /** Injetável para teste; padrão é o motor de atendimento de verdade. */
  processar?: typeof processarMensagem;
  /** IDs já respondidos (deduplicação). Padrão: conjunto do processo. */
  idsProcessados?: Set<string>;
}

// A Meta reenvia o webhook se não receber 200 rápido; sem isto o cliente
// receberia a mesma resposta duas vezes. Em memória: reiniciar o processo
// zera o conjunto (aceitável nesta fase, sem banco ainda).
const idsProcessadosDoProcesso = new Set<string>();
const LIMITE_IDS = 1000;

/** Processa um payload oficial: atende cada mensagem e envia a resposta. */
export async function processarPayloadWhatsApp(
  payload: unknown,
  deps: DependenciasWebhook
): Promise<ResultadoWebhook[]> {
  const processar = deps.processar ?? processarMensagem;
  const ids = deps.idsProcessados ?? idsProcessadosDoProcesso;
  const resultados: ResultadoWebhook[] = [];

  for (const mensagem of extrairMensagens(payload)) {
    if (ids.has(mensagem.id)) continue;
    ids.add(mensagem.id);
    if (ids.size > LIMITE_IDS) ids.delete(ids.values().next().value as string);

    const atendimento = await processar({
      cliente: mensagem.nome,
      texto: mensagem.texto,
      canal: "whatsapp",
    });
    try {
      const envio = await deps.enviador.enviarTexto(mensagem.de, atendimento.respostaSugerida);
      resultados.push({
        idMensagem: mensagem.id,
        de: mensagem.de,
        atendimentoId: atendimento.id,
        status: atendimento.status,
        resposta: atendimento.respostaSugerida,
        envio: envio.simulado ? "simulado" : "real",
      });
    } catch (erro) {
      // Libera o ID: se a Meta reenviar, tentamos responder de novo em vez
      // de o cliente ficar sem resposta por uma falha passageira de envio.
      ids.delete(mensagem.id);
      resultados.push({
        idMensagem: mensagem.id,
        de: mensagem.de,
        atendimentoId: atendimento.id,
        status: atendimento.status,
        resposta: atendimento.respostaSugerida,
        envio: "erro",
        erroEnvio: erro instanceof Error ? erro.message : "erro ao enviar resposta",
      });
    }
  }
  return resultados;
}
