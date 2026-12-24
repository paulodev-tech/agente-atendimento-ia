import { processarMensagem, gerarRelatorio } from "./services/atendimentoService";
import { atendimentoRepository } from "./repositories/atendimentoRepository";

/** Demonstração com mensagens de exemplo (dados fictícios). */
const exemplos = [
  { cliente: "Maria Silva", texto: "Oi, quero agendar um horário amanhã às 14h" },
  { cliente: "João Pedro", texto: "Confirmo, estarei aí" },
  { cliente: "Ana Costa", texto: "Preciso cancelar, não vou conseguir ir" },
  { cliente: "Carlos Lima", texto: "Quanto custa o serviço?" },
  { cliente: "Fernanda Reis", texto: "Tive um problema, atrasou tudo hoje" },
];

async function main(): Promise<void> {
  for (const exemplo of exemplos) {
    const a = await processarMensagem(exemplo);
    console.log(`[${a.intencao}/${a.status}] ${a.cliente}: "${a.texto}"`);
    console.log(`  -> ${a.respostaSugerida}`);
  }
  console.log("\nRelatório:", JSON.stringify(gerarRelatorio(atendimentoRepository.listar()), null, 2));
}

main();
