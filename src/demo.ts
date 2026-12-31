import { processarMensagem, gerarRelatorio } from "./services/atendimentoService";
import { atendimentoRepository } from "./repositories/atendimentoRepository";
import { carregarConfiguracao } from "./config/empresa";
import path from "path";

/**
 * Demonstração com mensagens de exemplo (dados fictícios), já com uma
 * empresa fictícia configurada (`empresa.exemplo.json`) para mostrar como
 * o agente responde com nome, serviços e horários do negócio.
 */
// Mesma ordem do roteiro de demonstração: cumprimento, preço, agendamento
// sem horário, agendamento com horário, pedido fora do expediente (não
// confirma, informa o funcionamento do dia), confirmação, cancelamento,
// reclamação, pedido de falar com humano e pergunta fora do escopo
// (os dois últimos escalam para humano).
const exemplos = [
  { cliente: "Maria Silva", texto: "Bom dia!" },
  { cliente: "Carlos Lima", texto: "Quanto custa o corte + barba?" },
  { cliente: "Ana Costa", texto: "Quero marcar um corte essa semana" },
  { cliente: "Maria Silva", texto: "Oi, quero agendar um horário amanhã às 14h" },
  { cliente: "Carlos Lima", texto: "Quero agendar sábado às 20h" },
  { cliente: "João Pedro", texto: "Confirmo, estarei aí" },
  { cliente: "Ana Costa", texto: "Preciso cancelar meu horário de amanhã" },
  { cliente: "Fernanda Reis", texto: "Tive um problema, atrasou tudo hoje" },
  { cliente: "Carlos Lima", texto: "Quero falar com um atendente, por favor" },
  { cliente: "Roberto Alves", texto: "Vocês têm estacionamento aí perto?" },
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
