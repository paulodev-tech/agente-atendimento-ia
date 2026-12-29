import { processarMensagem, gerarRelatorio } from "./services/atendimentoService";
import { atendimentoRepository } from "./repositories/atendimentoRepository";
import { carregarConfiguracao } from "./config/empresa";
import path from "path";

/**
 * Demonstração com mensagens de exemplo (dados fictícios), já com uma
 * empresa fictícia configurada (`empresa.exemplo.json`) para mostrar como
 * o agente responde com nome, serviços e horários do negócio.
 */
const exemplos = [
  { cliente: "Maria Silva", texto: "Bom dia!" },
  { cliente: "Maria Silva", texto: "Oi, quero agendar um horário amanhã às 14h" },
  { cliente: "João Pedro", texto: "Confirmo, estarei aí" },
  { cliente: "Ana Costa", texto: "Preciso cancelar, não vou conseguir ir" },
  { cliente: "Carlos Lima", texto: "Quanto custa o serviço?" },
  { cliente: "Fernanda Reis", texto: "Tive um problema, atrasou tudo hoje" },
];

async function main(): Promise<void> {
  const config = carregarConfiguracao(path.join(process.cwd(), "empresa.exemplo.json"));
  console.log(`Empresa configurada: ${config.nome} (${config.horarios})\n`);
  for (const exemplo of exemplos) {
    const a = await processarMensagem(exemplo, config);
    console.log(`[${a.intencao}/${a.status}] ${a.cliente}: "${a.texto}"`);
    console.log(`  -> ${a.respostaSugerida}`);
  }
  console.log("\nRelatório:", JSON.stringify(gerarRelatorio(atendimentoRepository.listar()), null, 2));
}

main();
