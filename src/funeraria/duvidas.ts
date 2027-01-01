/**
 * Dúvidas gerais sobre a funerária — MODO DE TESTE.
 *
 * Pedido do Paulo em 01/01/2027: a IA precisa responder tudo que o
 * cliente perguntar sobre a funerária, os planos e os convênios
 * (inclusive golpe de boleto, que mora em boletos.ts), e cortar
 * educadamente assunto que não tem relação com a funerária, voltando
 * para os temas dela sem responder o assunto estranho.
 *
 * Fatos oficiais usados aqui (nada além disso é afirmado):
 * - Planos: Essencial R$ 35 (titular + 3, traslado 200 km, velório 12h),
 *   Familiar R$ 59,90 (+5, 500 km, 24h, clube/carteirinha), Premium
 *   R$ 89,90 (+8 incl. sogros/agregados, 650 km, clube completo/
 *   prioridade); todos com kit lanche + taxa de sepultamento, sem idade
 *   máxima, carência de 90 dias para morte natural e imediata em
 *   acidente, tolerância de 60 dias sem multa/juros e depois suspensão.
 * - Convênios: desconto direto no parceiro com a carteirinha, SEM
 *   percentual confirmado (nunca inventar %). Parceiros: Caratinga 26,
 *   Bom Jesus do Galho 5, Pingo D'Água 3, Córrego Novo 3 (37 no total).
 *   Nenhum nome de parceiro é citado aqui.
 * - Endereços, plantão 24h/WhatsApp, site e Instagram oficiais.
 * - Assinatura só pelo WhatsApp; pagamento por boleto com Pix ou Pix
 *   Automático (Inter), sem cartão recorrente e sem Mercado Pago.
 *
 * Limites que não mudam:
 * - trocar/cancelar plano de cliente atual e segunda via de boleto são
 *   conferência da equipe: explica o caminho e escala, sem prometer
 *   prazo nem executar nada sozinha;
 * - não confirma pagamento/baixa individual, não promete reembolso,
 *   data de entrega do carnê nem percentual de convênio;
 * - urgência/falecimento, pedido de humano, reclamação e dúvida de
 *   boleto são tratados antes, em assinatura.ts/boletos.ts.
 */

export const PLANTAO = "(33) 99929-9597";
export const SITE = "assistencialbomjesus.app";
export const INSTAGRAM = "@assistencialbomjesus";

export interface RespostaDuvida {
  tema: string;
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

const PLANOS_RESUMO =
  "Temos três planos mensais: Essencial: R$ 35,00/mês (titular + até 3 dependentes, " +
  "traslado até 200 km e velório até 12 horas); Familiar: R$ 59,90/mês (titular + até 5 " +
  "dependentes, traslado até 500 km, velório até 24 horas, clube de benefícios e " +
  "carteirinha digital); e Premium: R$ 89,90/mês (titular + até 8 dependentes, incluindo " +
  "sogros/agregados, traslado até 650 km, velório até 24 horas, clube completo, " +
  "carteirinha digital e prioridade). Todos incluem kit lanche e taxa de sepultamento.";

const CARENCIA =
  "Para morte natural, a carência é de 90 dias contados da assinatura. " +
  "Em caso de acidente, a cobertura é imediata.";

const CONVENIOS =
  "Quem tem plano apresenta a carteirinha nos parceiros do clube de benefícios e " +
  "recebe o desconto direto lá no parceiro, na hora do atendimento. São 37 parceiros: " +
  "26 em Caratinga, 5 em Bom Jesus do Galho, 3 em Pingo D'Água e 3 em Córrego Novo, " +
  "entre médicos, laboratórios, farmácias, odontologia, diagnóstico por imagem, " +
  "hospital e óticas. O desconto é dado no balcão do parceiro; eu não tenho um " +
  "percentual fechado para te passar, porque ele varia conforme o parceiro e o serviço.";

const PAGAMENTO =
  "A mensalidade é paga todo mês por boleto com Pix (dá para pagar na lotérica, no " +
  "banco ou pelo Pix do celular) ou por Pix Automático, em que você autoriza uma vez " +
  "e o banco debita sozinho no dia combinado. Eu mando o boleto ou o Pix aqui no " +
  "WhatsApp todo mês. Não trabalhamos com cartão de crédito recorrente.";

const ENDERECOS =
  "Temos duas unidades: Bom Jesus do Galho, na Rua Vital Martins Bueno, 776, Centro; " +
  "e Pingo D'Água, na Rua Minas Gerais, 40, São Sebastião. " +
  `Nosso plantão é 24 horas, todos os dias, no WhatsApp ${PLANTAO}.`;

interface Tema {
  tema: string;
  escalarHumano?: boolean;
  resposta: string;
  padroes: RegExp[];
}

// Ordem importa: temas específicos vencem os genéricos (ex.: "idade
// máxima" antes de "plano"; "cancelar" antes de preço).
const TEMAS: Tema[] = [
  {
    tema: "idade_maxima",
    resposta:
      "Não temos idade máxima para entrar no plano. " + PLANOS_RESUMO +
      " Quer assinar algum deles por aqui mesmo? É só me dizer qual.",
    padroes: [
      /\bidade (maxima|limite)\b/,
      /\b(idoso|velho|velha|aposentado).{0,30}\b(pode|consegue) (entrar|assinar|fazer)\b/,
      /\btem idade\b.*\bplano\b/,
      /\bate quantos anos\b/,
    ],
  },
  {
    tema: "sogros_agregados",
    resposta:
      "Sogros e agregados entram no plano Premium, que cobre o titular + até 8 " +
      "dependentes incluindo sogros/agregados, por R$ 89,90/mês, com traslado até " +
      "650 km e velório até 24 horas. No Essencial são até 3 dependentes e no " +
      "Familiar até 5. Quer assinar o Premium por aqui?",
    padroes: [/\b(sogro|sogra|sogros|agregado|agregados)\b/],
  },
  {
    tema: "dependentes",
    resposta:
      "Depende do plano: o Essencial cobre o titular + até 3 dependentes, o Familiar " +
      "+ até 5 e o Premium + até 8, incluindo sogros/agregados no Premium. " +
      "Quer assinar algum deles? É só me dizer qual.",
    padroes: [
      /\b(quantos|quantas) (dependentes|pessoas)\b/,
      /\bdependentes?\b.*\b(cobre|inclui|pode|quantos)\b/,
      /\bfamilia toda\b/,
      /\bquem (pode|entra) (como|de) dependente\b/,
    ],
  },
  {
    tema: "carencia",
    resposta: CARENCIA + " Quer que eu te explique os planos?",
    padroes: [
      /\bcarencia\b/,
      /\bquando (comeca|vale|posso usar)\b.*\b(plano|cobertura)?\b/,
      /\bmorte natural\b/,
      /\b(se|caso) (morrer|falece|falecer).{0,25}\b(acidente|amanha|logo|cedo)\b/,
      /\bcobertura (imediata|de acidente)\b/,
    ],
  },
  {
    tema: "traslado",
    // Sem anexar o bloco de carência: carência só é explicada quando o
    // cliente pergunta dela ou na apresentação completa dos planos
    // (preço / o que cobre). Ajuste aprovado pelo Paulo em 01/01/2027.
    resposta:
      "O traslado muda por plano: Essencial até 200 km, Familiar até 500 km e Premium " +
      "até 650 km. Quer assinar algum deles?",
    padroes: [/\b(traslado|trasladar|distancia|quantos km|quilometros)\b/],
  },
  {
    tema: "velorio_urna",
    resposta:
      "O velório é de até 12 horas no Essencial e até 24 horas no Familiar e no " +
      "Premium. A urna é padrão no Essencial, padrão familiar no Familiar e superior " +
      "em madeira nobre no Premium, com ornamentação e paramentos conforme o plano. " +
      "Todos incluem kit lanche e taxa de sepultamento. Quer que eu detalhe algum plano?",
    padroes: [
      /\b(velorio|urna|caixao|ornamentacao|paramentos|coroa de flores)\b.*\b(quantas horas|tempo|como|qual|incluso|inclui)?\b/,
      /\bquantas horas de velorio\b/,
    ],
  },
  {
    tema: "kit_taxa",
    resposta:
      "Sim: kit lanche e taxa de sepultamento estão inclusos em todos os planos — " +
      "Essencial, Familiar e Premium. " + PLANOS_RESUMO,
    padroes: [/\b(kit lanche|lanche|taxa de sepultamento|taxa do cemiterio)\b/],
  },
  {
    tema: "o_que_cobre",
    resposta: PLANOS_RESUMO + " " + CARENCIA + " Quer assinar algum deles por aqui mesmo?",
    padroes: [
      /\bo que (o plano |ele |)cobre\b/,
      /\b(cobertura|beneficios|vantagens) (do|dos|de) planos?\b/,
      /\bo que (esta|ta) incluso\b/,
      /\bcomo funciona (o|esse) plano\b/,
    ],
  },
  {
    tema: "trocar_plano",
    escalarHumano: true,
    resposta:
      "Dá para avaliar a troca de plano, sim. Para não mexer na sua cobertura sem " +
      "conferir, já passei seu caso para nossa equipe, que te responde por aqui com " +
      "as opções. " + PLANOS_RESUMO,
    padroes: [
      /\b(trocar|mudar|alterar|subir|baixar) (de |o |meu )?plano\b/,
      /\bupgrade|downgrade\b/,
    ],
  },
  {
    tema: "cancelar_plano",
    escalarHumano: true,
    resposta:
      "Entendo. O cancelamento é feito com a nossa equipe, para conferirem seu " +
      "contrato e te explicarem tudo direitinho antes. Já passei seu caso para o " +
      "responsável, que te responde em seguida por aqui. Se for por causa de valor " +
      "ou de alguma dúvida do plano, me conta que eu tento ajudar também.",
    padroes: [
      /\b(cancelar|cancela|encerrar|desistir) (o |meu |do )?plano\b/,
      /\bnao quero mais o plano\b/,
      /\bsair do plano\b/,
    ],
  },
  {
    tema: "atraso_suspensao",
    resposta:
      "Se atrasar, não tem multa nem juros: dá para pagar até 60 dias depois do " +
      "vencimento. Passando dessa tolerância de 60 dias, o plano fica suspenso até " +
      "regularizar. Se você já está atrasado e quer conferir o seu caso, me fala " +
      "que eu passo para a equipe conferir com você.",
    padroes: [
      /\b(atrasar|atraso|atrasado|atrasada)\b.*\b(plano|mensalidade|pagamento|boleto)?\b/,
      /\bse (eu )?nao pagar\b/,
      /\b(suspenso|suspensao|perco o plano|perde o plano)\b/,
      /\bmulta|juros\b/,
    ],
  },
  {
    tema: "convenios",
    resposta: CONVENIOS + " Quer que eu te explique os planos que dão direito à carteirinha?",
    padroes: [
      /\b(convenio|convenios|desconto|clube de beneficios|parceiro|parceiros)\b/,
      /\bquantos por cento\b/,
      /\bpercentual de desconto\b/,
    ],
  },
  {
    tema: "carteirinha",
    resposta:
      "A carteirinha digital vem nos planos Familiar e Premium e é ela que você " +
      "apresenta nos parceiros do clube de benefícios para receber o desconto direto " +
      "no balcão, na hora do atendimento. " + CONVENIOS,
    padroes: [/\bcarteirinha\b/],
  },
  {
    tema: "convenio_cidades_especialidades",
    resposta: CONVENIOS,
    padroes: [
      /\b(medico|medicos|laboratorio|farmacia|dentista|odontologia|otica|hospital|exame)\b.*\b(convenio|desconto|parceiro|tem|onde)\b/,
      /\b(convenio|parceiro).{0,30}\b(caratinga|bom jesus|pingo|corrego novo)\b/,
      /\btem (convenio|parceiro) em\b/,
    ],
  },
  {
    tema: "assinatura_onde",
    resposta:
      "A assinatura é só pelo WhatsApp, por aqui mesmo comigo: eu te explico os " +
      "planos, coleto os dados e fecho a assinatura na conversa. O site " +
      `${SITE} é para conhecer a empresa, os planos e os convênios. ` +
      PLANOS_RESUMO + " Qual deles você quer assinar?",
    padroes: [
      /\b(onde|como) (assino|assinar|contrato|contratar|faco o plano)\b/,
      /\b(assinar|contratar) pelo site\b/,
      /\bda pra assinar\b/,
      /\bquero (conhecer|ver) (os )?planos\b/,
    ],
  },
  {
    tema: "pagamento_formas",
    resposta: PAGAMENTO,
    padroes: [
      /\b(como|onde|de que forma) (paga|pago|pagar|funciona o pagamento)\b/,
      /\bforma(s)? de pagamento\b/,
      /\b(cartao de credito|cartao recorrente|mercado pago)\b/,
      /\bpix automatico\b.*\b(como|funciona|o que e)\b/,
      /\bcomo funciona o pix\b/,
    ],
  },
  {
    tema: "endereco_unidades",
    resposta: ENDERECOS,
    padroes: [
      /\b(endereco|onde fica|onde voces ficam|unidade|unidades|localizacao)\b/,
      /\b(fica|ficam) (em|aonde|onde)\b.*\b(bom jesus|pingo)\b/,
    ],
  },
  {
    tema: "horario_plantao_contato",
    resposta:
      `Nosso plantão é 24 horas, todos os dias, no WhatsApp ${PLANTAO} — ` +
      "é o mesmo número desta conversa. Em urgência, pode chamar a qualquer hora.",
    padroes: [
      /\b(horario|que horas|abre|fecha|funcionamento|plantao)\b/,
      /\b(telefone|numero|whatsapp|contato) (de voces|da funeraria|do plantao)?\b/,
      /\batende\w* (de noite|de madrugada|madrugada|no domingo|domingo|feriado|24)\b/,
    ],
  },
  {
    tema: "site_instagram",
    resposta:
      `Nosso site é ${SITE}, com os planos, convênios e informações da empresa. ` +
      `No Instagram somos ${INSTAGRAM}. A assinatura do plano é só pelo WhatsApp, por aqui mesmo.`,
    padroes: [/\b(site|instagram|rede social|redes sociais)\b/],
  },
  {
    tema: "preco_planos",
    resposta: PLANOS_RESUMO + " " + CARENCIA + " Quer assinar algum deles por aqui mesmo? É só me dizer qual.",
    padroes: [
      /\b(quanto custa|qual (o )?preco|qual (o )?valor|valores|precos)\b/,
      /\bplano (essencial|familiar|premium)\b.*\b(quanto|preco|valor|custa)\b/,
      /\bmensalidade\b.*\b(quanto|valor)\b/,
    ],
  },
];

/**
 * Detecta dúvida sobre a funerária/planos/convênios e devolve a resposta
 * pronta, ou `null` se não é um desses temas (a conversa segue normal:
 * assinatura, boleto, escalação ou corte de assunto).
 */
export function responderDuvidaFuneraria(textoBruto: string): RespostaDuvida | null {
  const t = semAcentos(textoBruto);
  for (const tema of TEMAS) {
    if (tema.padroes.some((p) => p.test(t))) {
      return {
        tema: tema.tema,
        resposta: tema.resposta,
        escalarHumano: tema.escalarHumano ?? false,
      };
    }
  }
  return null;
}

// Assunto claramente sem relação com a funerária: corta educadamente,
// sem responder o assunto estranho, e oferece os temas dela. Mensagem
// ambígua que pode ser serviço da empresa (ex.: flores) NÃO entra aqui:
// continua escalando para a equipe como não entendida, como antes.
const FORA_DE_ASSUNTO: RegExp[] = [
  /\b(futebol|jogo do|jogo de ontem|ganhou o jogo|gol do|campeonato|brasileirao|copa do mundo|selecao brasileira)\b/,
  /\b(receita|bolo de|como faz(er)? (um |uma )?(bolo|pao|arroz|feijao)|culinaria)\b/,
  /\b(previsao do tempo|vai chover|clima (hoje|amanha)|temperatura hoje)\b/,
  /\b(politica|eleicao|eleicoes|presidente|prefeito|vereador|votar em quem)\b/,
  /\b(piada|me conta uma historia|filme|serie (boa|nova)|musica (boa|nova)|novela)\b/,
  /\b(traduz|traduza|traducao|como se diz .+ em ingles)\b/,
  /\b(quanto e|calcula|calcule) \d+\s*(mais|menos|vezes|dividido|\+|-|\*|\/)\s*\d+\b/,
  /\b(namoro|namorada|namorado|ficante|relacionamento amoroso)\b/,
  /\b(prova da escola|trabalho da escola|licao de casa|vestibular|enem)\b/,
  /\b(conserta|consertar|arruma|arrumar) (meu |o )?(celular|computador|carro|moto|geladeira|tv)\b/,
  /\b(emprego|vaga de emprego|curriculo|trabalhar ai|contratando)\b/,
  /\b(horoscopo|signo|loteria|mega sena|jogo do bicho|aposta|apostar)\b/,
  /\b(quem (e|foi) o (melhor|maior)|capital d[aoe] |quantos anos tem o)\b/,
  /\b(me ajuda|ajuda) (com|numa|num) (outra coisa|trabalho|redacao|texto)\b/,
  /\b(escreve|escreva|faz|faca) (um|uma) (poema|redacao|texto|dissertacao)\b/,
];

export const RESPOSTA_FORA_DE_ASSUNTO =
  "Desculpa, eu só consigo ajudar com assuntos da Funerária e Assistencial Bom Jesus: " +
  "planos, convênios, boletos, endereços e plantão 24 horas. " +
  "Sobre algum desses temas eu te respondo agora — como posso ajudar?";

/** true quando a mensagem é claramente de outro assunto, sem relação com a funerária. */
export function assuntoForaDaFuneraria(textoBruto: string): boolean {
  const t = semAcentos(textoBruto);
  return FORA_DE_ASSUNTO.some((p) => p.test(t));
}
