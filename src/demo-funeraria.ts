import readline from "readline";
import { AtendimentoFuneraria } from "./funeraria/assinatura";

/**
 * Demonstração da IA de WhatsApp da funerária — 100% simulada.
 *
 * Uso:
 *   npm run demo:funeraria            conversa interativa no terminal
 *   npm run demo:funeraria -- --roteiro   conversa de exemplo pronta
 *
 * Nenhum número real é acionado, nenhuma cobrança é gerada e nenhum dado
 * é gravado: a assinatura fecha só como intenção de teste. Use dados
 * fictícios ao testar (nome inventado, CPF de exemplo 529.982.247-25).
 */
const ROTEIRO = [
  "Bom dia!",
  "Quanto custa o plano de vocês?",
  "Como funciona o convênio?",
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

function main(): void {
  const ia = new AtendimentoFuneraria();
  console.log("IA da Funerária e Assistencial Bom Jesus — modo de teste (simulado)\n");

  if (process.argv.includes("--roteiro")) {
    for (const texto of ROTEIRO) mostrar(ia, texto);
    console.log("Intenções registradas no teste:", JSON.stringify(ia.intencoesTeste, null, 2));
    return;
  }

  console.log("Converse como se fosse um cliente. Ctrl+C para sair.");
  console.log('Sugestões: "quanto custa o plano?", "quero assinar o Essencial", "quero falar com um atendente".\n');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: "Você: " });
  rl.prompt();
  rl.on("line", (linha) => {
    const texto = linha.trim();
    if (texto) {
      const r = ia.responder(texto);
      console.log(`IA: ${r.resposta}\n`);
      if (r.escalado) console.log(`[escalado para humano: ${r.motivoEscalacao}]\n`);
    }
    rl.prompt();
  });
}

main();
