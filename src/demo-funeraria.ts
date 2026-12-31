import readline from "readline";
import { AtendimentoFuneraria } from "./funeraria/assinatura";
import { EntregadorSimuladoSistema } from "./funeraria/payload-sistema";

/**
 * Demonstração da IA de WhatsApp da funerária — 100% simulada.
 *
 * Uso:
 *   npm run demo:funeraria            conversa interativa no terminal
 *   npm run demo:funeraria -- --roteiro   conversa de exemplo pronta
 *
 * Nenhum número real é acionado, nenhuma cobrança é gerada e nenhum dado
 * é gravado: a assinatura fecha só como intenção de teste. Ao confirmar, a
 * demonstração mostra também o payload validado que seria entregue ao
 * sistema interno (ponte em modo de teste) e a entrega simulada dele,
 * inclusive a idempotência ao entregar a mesma referência de novo. Use
 * dados fictícios ao testar (nome inventado, CPF de exemplo
 * 529.982.247-25).
 */
const ROTEIRO = [
  "Bom dia!",
  "Quanto custa o plano de vocês?",
  "Como funciona o convênio?",
  "Caiu um boleto de 35 reais no meu aplicativo do banco, é do plano?",
  "Posso pagar pelo aplicativo?",
  "Quero assinar o plano Essencial",
  "Maria Exemplo da Silva",
  "529.982.247-25",
  "Bom Jesus do Galho",
  "(33) 90000-0000",
  "João Exemplo da Silva",
  "Ana Exemplo da Silva",
  "Pedro Exemplo da Silva",
  "pronto",
  "boleto com Pix",
  "sim",
];

function mostrar(ia: AtendimentoFuneraria, texto: string): void {
  const r = ia.responder(texto);
  console.log(`Você: ${texto}`);
  console.log(`IA: ${r.resposta}\n`);
  if (r.escalado) console.log(`[escalado para humano: ${r.motivoEscalacao}]\n`);
}

/**
 * Mostra o payload que seria entregue ao sistema interno e entrega ele no
 * entregador simulado (em memória, sem rede). Entrega duas vezes de
 * propósito: a segunda, com a mesma referência externa, volta
 * `jaExistia: true` sem duplicar o registro — é a idempotência da ponte.
 */
async function mostrarPonteComSistema(ia: AtendimentoFuneraria): Promise<void> {
  const payload = ia.ultimoPayloadSistema;
  if (!payload) return;
  console.log(
    "Payload que seria entregue ao sistema interno (POST /ponte/assinatura-whatsapp, modo teste):"
  );
  console.log(JSON.stringify(payload, null, 2));
  const entregador = new EntregadorSimuladoSistema();
  const primeira = await entregador.entregar(payload);
  console.log("\nEntrega simulada ao sistema:", JSON.stringify(primeira));
  const segunda = await entregador.entregar(payload);
  console.log(
    "Entregando a mesma referência de novo (idempotência):",
    JSON.stringify(segunda),
    `— registros no entregador simulado: ${entregador.entregas.length}`
  );
}

async function main(): Promise<void> {
  const ia = new AtendimentoFuneraria();
  console.log("IA da Funerária e Assistencial Bom Jesus — modo de teste (simulado)\n");

  if (process.argv.includes("--roteiro")) {
    for (const texto of ROTEIRO) mostrar(ia, texto);
    console.log("Intenções registradas no teste:", JSON.stringify(ia.intencoesTeste, null, 2));
    console.log();
    await mostrarPonteComSistema(ia);
    return;
  }

  console.log("Converse como se fosse um cliente. Ctrl+C para sair.");
  console.log('Sugestões: "quanto custa o plano?", "caiu um boleto de 35 reais no meu banco, é do plano?", "quero assinar o Essencial", "quero falar com um atendente".\n');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: "Você: " });
  rl.prompt();
  let referenciaMostrada: string | undefined;
  rl.on("line", async (linha) => {
    const texto = linha.trim();
    if (texto) {
      const r = ia.responder(texto);
      console.log(`IA: ${r.resposta}\n`);
      if (r.escalado) console.log(`[escalado para humano: ${r.motivoEscalacao}]\n`);
      // Confirmou uma assinatura nova: mostra o payload da ponte e a
      // entrega simulada, igual ao roteiro (confirmação repetida, não).
      if (r.payloadSistema && r.payloadSistema.referenciaExterna !== referenciaMostrada) {
        referenciaMostrada = r.payloadSistema.referenciaExterna;
        await mostrarPonteComSistema(ia);
        console.log();
      }
    }
    rl.prompt();
  });
}

void main();
