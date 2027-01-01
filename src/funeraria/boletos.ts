/**
 * Dúvidas sobre os boletos registrados do carnê — MODO DE TESTE.
 *
 * Fato real de 29/12/2026: uma cliente chamou no WhatsApp da empresa
 * porque um boleto de R$ 35 da B L S Serviços Funerários apareceu no
 * aplicativo do banco dela e perguntou se era do plano. Os boletos
 * registrados de 2027 aparecem automaticamente no aplicativo de quem tem
 * o DDA ativo no banco, ligados ao CPF, antes mesmo da entrega dos
 * carnês. A IA precisa saber explicar isso e orientar, sem assustar e
 * sem deixar a pessoa pagar duas vezes.
 *
 * Limites que não mudam:
 * - a IA NÃO confirma pagamento nem baixa sem o sistema: quem confere um
 *   pagamento específico é a equipe (escala para humano);
 * - pagamento duplicado escala para humano, sem prometer estorno
 *   automático nem prazo;
 * - nunca pede CPF, senha ou código no chat para "conferir" boleto;
 * - não inventa dado do cliente: mensalidade atual do carnê é R$ 35 e
 *   quem tem dois planos paga R$ 70, sem assumir qual é o caso de quem
 *   pergunta;
 * - vencimentos antes do dia 10 mudam para o dia 10: boleto antigo
 *   cancelado não se paga, valem os novos.
 */

export const BENEFICIARIO_BOLETO = "B L S Serviços Funerários Ltda";
export const WHATSAPP_PLANTAO = "(33) 99929-9597";

export type IntencaoBoleto =
  | "caiu_no_banco"
  | "golpe"
  | "pagar_pelo_aplicativo"
  | "ja_paguei"
  | "baixa_especifica"
  | "pagamento_duplicado"
  | "vencimento_antigo"
  | "nao_reconheco"
  | "entrega_carne"
  | "segunda_via";

export interface RespostaBoleto {
  intencao: IntencaoBoleto;
  resposta: string;
  /** true quando uma pessoa da equipe precisa conferir o caso. */
  escalarHumano: boolean;
}

function semAcentos(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

const EXPLICACAO_DDA =
  "É do plano mesmo. Estamos organizando os pagamentos para 2027 e a mensalidade " +
  `agora é por boleto registrado, em nome de ${BENEFICIARIO_BOLETO}. ` +
  "Quando o boleto é registrado, ele aparece automaticamente no aplicativo do banco " +
  "de quem tem o serviço DDA ativo, ligado ao CPF — por isso chegou a notificação, " +
  "mesmo antes de entregarmos o carnê. A mensalidade atual do carnê é de R$ 35 " +
  "(quem tem dois planos paga R$ 70).";

const COMO_PAGAR =
  "Você pode pagar pelo aplicativo do banco ou pelo carnê, mas pague uma vez só " +
  "cada mês. Se pagar pelo aplicativo, manda o comprovante aqui no WhatsApp para " +
  "a gente dar baixa. E não tem multa nem juros se atrasar um pouco: dá para " +
  "pagar até 60 dias depois do vencimento.";

const NAO_RECONHECEU =
  "Se o nome ou o valor estiver diferente disso, ou se você não reconhecer o " +
  `boleto, não pague: chama nossa equipe aqui mesmo ou no plantão 24 horas, ` +
  `${WHATSAPP_PLANTAO}, que a gente confere com você. Nunca pedimos senha nem ` +
  "código do banco pelo WhatsApp.";

const RESPOSTAS: Record<IntencaoBoleto, RespostaBoleto> = {
  caiu_no_banco: {
    intencao: "caiu_no_banco",
    escalarHumano: false,
    resposta: `${EXPLICACAO_DDA} ${COMO_PAGAR}`,
  },
  golpe: {
    intencao: "golpe",
    escalarHumano: false,
    resposta:
      `Boa pergunta — conferir antes de pagar é o certo. Não é golpe: o boleto do ` +
      `plano é registrado em nome de ${BENEFICIARIO_BOLETO} e aparece sozinho no ` +
      "aplicativo de quem tem o DDA ativo no banco, ligado ao CPF. A mensalidade " +
      "atual do carnê é de R$ 35 (quem tem dois planos paga R$ 70). " +
      `${COMO_PAGAR} ${NAO_RECONHECEU}`,
  },
  pagar_pelo_aplicativo: {
    intencao: "pagar_pelo_aplicativo",
    escalarHumano: false,
    resposta:
      `Pode sim. O boleto que aparece no aplicativo é o mesmo do carnê, registrado ` +
      `em nome de ${BENEFICIARIO_BOLETO}. ${COMO_PAGAR}`,
  },
  ja_paguei: {
    intencao: "ja_paguei",
    escalarHumano: false,
    resposta:
      "Obrigado por avisar! Manda o comprovante aqui no WhatsApp que nossa equipe " +
      "confere e dá a baixa. Eu não consigo confirmar a baixa por aqui, mas com o " +
      "comprovante a equipe resolve rapidinho. E lembra: pagando pelo aplicativo, " +
      "não precisa pagar o mesmo mês de novo no carnê.",
  },
  baixa_especifica: {
    intencao: "baixa_especifica",
    escalarHumano: true,
    resposta:
      "Para conferir a baixa de um pagamento específico, já passei seu caso para " +
      "nossa equipe, que verifica e te responde por aqui. Se tiver o comprovante, " +
      "manda aqui que ajuda na conferência. Não precisa pagar de novo enquanto a " +
      "equipe confere.",
  },
  pagamento_duplicado: {
    intencao: "pagamento_duplicado",
    escalarHumano: true,
    resposta:
      "Sinto muito pela confusão. Já passei seu caso para nossa equipe conferir os " +
      "dois pagamentos e te responder por aqui com a solução. Se tiver os " +
      "comprovantes, manda aqui que ajuda. Não pague mais nada deste mês enquanto " +
      "a equipe confere.",
  },
  vencimento_antigo: {
    intencao: "vencimento_antigo",
    escalarHumano: false,
    resposta:
      "Isso tem explicação: os vencimentos que caíam antes do dia 10 estão mudando " +
      "para o dia 10 de cada mês. Os boletos com o vencimento antigo são cancelados " +
      "e não devem ser pagos — valem os novos, com vencimento no dia 10. Se no seu " +
      "aplicativo ainda aparecer um boleto antigo, ou se você ficar em dúvida sobre " +
      `qual pagar, chama nossa equipe aqui ou no plantão 24 horas, ${WHATSAPP_PLANTAO}, ` +
      "antes de pagar, que a gente confere com você.",
  },
  entrega_carne: {
    intencao: "entrega_carne",
    escalarHumano: false,
    resposta:
      "Estamos organizando a entrega dos carnês de 2027 e vamos avisar aqui no " +
      "WhatsApp quando o seu estiver pronto para retirar ou receber. Enquanto isso, " +
      "você não precisa esperar o carnê para pagar: pode pagar pelo aplicativo do " +
      "banco, é o mesmo boleto registrado em nome de " + BENEFICIARIO_BOLETO + ". " +
      COMO_PAGAR,
  },
  segunda_via: {
    intencao: "segunda_via",
    escalarHumano: true,
    resposta:
      "Para emitir uma segunda via do boleto, já passei seu caso para nossa equipe, " +
      "que confere e te manda por aqui. Não precisa pagar nada enquanto a equipe " +
      "não te passar a segunda via certinha.",
  },
  nao_reconheco: {
    intencao: "nao_reconheco",
    escalarHumano: true,
    resposta:
      `Então não pague por enquanto. O boleto do plano é registrado em nome de ` +
      `${BENEFICIARIO_BOLETO}, de R$ 35 por mês (R$ 70 para quem tem dois planos), ` +
      "e aparece no aplicativo de quem tem o DDA ativo. Já passei seu caso para " +
      "nossa equipe conferir com você por aqui; se preferir ligar, nosso plantão " +
      `é 24 horas: ${WHATSAPP_PLANTAO}. Nunca pedimos senha nem código do banco ` +
      "pelo WhatsApp.",
  },
};

// Ordem importa: casos que escalam e dúvidas específicas vencem a
// explicação geral. Os padrões exigem contexto de boleto/banco/pagamento
// para não capturar a conversa de assinatura ("boleto com Pix" como forma
// de pagamento, por exemplo, não é dúvida de boleto registrado).
const PADROES: Array<{ intencao: IntencaoBoleto; padroes: RegExp[] }> = [
  {
    intencao: "pagamento_duplicado",
    padroes: [
      /\b(paguei|pago) (duas vezes|2 vezes|duplicado|em dobro)\b/,
      /\bpagamento duplicado\b/,
      /\bpaguei (no|pelo) (aplicativo|app|banco) e (no|pelo) carne\b/,
      /\bpaguei (no|pelo) carne e (no|pelo) (aplicativo|app|banco)\b/,
    ],
  },
  {
    intencao: "baixa_especifica",
    padroes: [
      /\b(deu baixa|baixou|confirmou|consta|caiu ai|receberam) (o |meu |esse )?(pagamento|boleto)?\b.*\b(paguei|pagamento|boleto)\b/,
      /\bmeu pagamento (consta|foi confirmado|deu baixa)\b/,
      /\b(ja )?deu baixa\b/,
      /\bconfirm(a|ou) (ai )?(meu|o) pagamento\b/,
    ],
  },
  {
    intencao: "nao_reconheco",
    padroes: [
      /\bnao (reconheco|conheco|sei o que e) (esse|este|o) boleto\b/,
      /\bboleto (desconhecido|que nao (reconheco|conheco|fiz))\b/,
      /\bnao (e|eh) meu (esse )?boleto\b/,
      /\bnunca (fiz|contratei|assinei) (esse|isso|nada)\b.*\bboleto\b/,
    ],
  },
  {
    intencao: "vencimento_antigo",
    padroes: [
      /\bvencimento (antigo|errado|diferente|mudou|antes)\b/,
      /\bboleto (com|de) vencimento (antigo|errado)\b/,
      /\bdata (errada|antiga|diferente) (do|no) boleto\b/,
      /\bboleto (vencido|cancelado) (no|pelo) (aplicativo|app|banco)\b/,
      /\bpor ?que (o )?vencimento (mudou|esta diferente)\b/,
    ],
  },
  {
    intencao: "ja_paguei",
    padroes: [
      /\bja paguei\b/,
      /\bpaguei (o boleto|pelo aplicativo|pelo app|no aplicativo|no banco|agora)\b/,
      /\b(e agora|o que (eu )?faco)\b.*\b(paguei|pagamento)\b/,
    ],
  },
  {
    intencao: "golpe",
    padroes: [
      /\b(e|eh|isso e|pode ser) golpe\b/,
      /\bgolpe\b.*\b(boleto|banco|plano)\b/,
      /\b(boleto|banco|plano)\b.*\bgolpe\b/,
      /\bfraude\b.*\bboleto\b/,
    ],
  },
  {
    intencao: "pagar_pelo_aplicativo",
    padroes: [
      /\b(posso|da pra|consigo) pagar (pelo|no) (aplicativo|app|banco|celular)\b/,
      /\bpagar (pelo|no) (aplicativo|app)\b/,
    ],
  },
  {
    intencao: "entrega_carne",
    padroes: [
      /\b(quando|qnd|que dia) (voces )?(vao |vam )?(entregar|entrega|entregam) o carne\b/,
      /\bentrega do carne\b/,
      /\b(carne|carnet) (novo )?(chega|vem|fica pronto|quando)\b/,
      /\b(pegar|retirar|buscar) o carne\b/,
      /\bcade o (meu )?carne\b/,
    ],
  },
  {
    intencao: "segunda_via",
    padroes: [
      /\bsegunda via\b/,
      /\b(perdi|extraviei) (o |meu )?(boleto|carne)\b/,
      /\bboleto (novo|de novo|outra vez)\b.*\b(manda|envia|preciso)\b/,
    ],
  },
  {
    intencao: "caiu_no_banco",
    padroes: [
      /\b(caiu|apareceu|chegou|recebi) (um |uma )?(boleto|notificacao|cobranca)\b/,
      /\bboleto\b.*\b(no|pelo) (meu )?(banco|aplicativo|app|bradesco|celular)\b/,
      /\b(notificacao|aviso) de boleto\b/,
      /\bboleto de (35|70)( reais)?\b/,
      /\b(e|eh) (do|sobre o) plano\b.*\bboleto\b/,
      /\bboleto\b.*\b(e|eh) (do|sobre o) plano\b/,
      /\bdda\b/,
      /\bboleto registrado\b/,
      /\bb ?l ?s servicos funerarios\b/,
    ],
  },
];

/**
 * Detecta dúvida sobre boleto registrado/DDA e devolve a resposta pronta,
 * ou `null` se a mensagem não é sobre isso (a conversa segue normal).
 * Recebe o texto bruto; a normalização é interna.
 */
export function responderDuvidaBoleto(textoBruto: string): RespostaBoleto | null {
  const t = semAcentos(textoBruto);
  for (const { intencao, padroes } of PADROES) {
    if (padroes.some((p) => p.test(t))) return RESPOSTAS[intencao];
  }
  return null;
}
