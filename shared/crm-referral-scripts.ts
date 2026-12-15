export const REFERRAL_SCRIPT_MAX_LENGTH = 10_000;

// Faixas reservadas em crm_scripts. As faixas de follow-up usam 0 a 20.
export const referralScriptDefaults = {
  purchase: {
    faixa: 21,
    title: "Cenário 1 — Quem já é cliente",
    content: [
      "Fala [Nome], aqui é o Daniel da Letreiros Express. Primeiro, obrigado pela parceria que a gente vem construindo aqui.",
      "Tô selecionando alguns contatos de confiança para atender com o mesmo padrão de qualidade que a gente entrega pra vocês.",
      "Se vier alguém na sua cabeça agora que esteja precisando de letreiro ou comunicação visual bem feita, quem você me apresentaria?",
    ].join("\n\n"),
  },
  quote: {
    faixa: 22,
    title: "Cenário 2 — Quem só cotou",
    content: [
      "Oi [Nome], aqui é o Daniel da Letreiros Express. Vi que você cotou com a gente recentemente — mesmo sem termos fechado naquele momento, agradeço o espaço e o papo.",
      "Tô montando uma lista de contatos que estejam montando espaço, reformando ou precisando de letreiro.",
      "Lembra de alguém que esteja nessa fase agora e que valesse eu trocar uma ideia?",
    ].join("\n\n"),
  },
  followUp: {
    faixa: 23,
    title: "Mensagem 3 — Retorno após o áudio",
    content:
      "Oi, passando rapidinho só pra saber se você conseguiu ouvir o áudio que te mandei. Sem pressa nenhuma, só pra não passar batido mesmo.",
  },
  referredLeadIntro: {
    faixa: 24,
    title: "Primeiro contato com o indicado",
    content: [
      "Oi [Nome do Lead], tudo bem? Quem me passou seu contato foi o [Nome de quem indicou], comentando sobre o trabalho de vocês na área de comunicação visual.",
      "Aqui é o [Nome do Atendente] da Letreiros Express. A gente fabrica letreiros terceirizados com condições de revenda para gráficas e empresas de comunicação visual.",
      "Vou te mandar um áudio rápido aqui explicando como funciona a parceria e como podemos ajudar nas suas cotações.",
    ].join("\n\n"),
  },
  referredLeadPartnership: {
    faixa: 25,
    title: "Apresentação da parceria ao indicado",
    content: [
      "Oi [Nome do Lead], tudo bem? Aqui é o [Nome do Atendente], da Letreiros Express. O [Nome de quem indicou] me deu o seu toque e resolvi falar direto com você.",
      "A gente ajuda gráficas e empresas de comunicação visual de vários estados a pegarem mais projetos de letreiro e trabalharem com mais margem, entregando com alto padrão de acabamento.",
      "Hoje a gente fabrica letras em aço inox, galvanizada, latão, ACM, PVC expandido e também peças em impressão 3D. Um ponto que costuma ajudar bastante no dia a dia é que dá pra pegar a letra semiacabada ou já pronta para instalação, além de já alinhar a simulação do orçamento com frete.",
      "Faz sentido para você conhecer melhor essa parceria de terceirização? Se quiser, já te mando o link do nosso Instagram e do nosso site — me diz aqui o que você acha ou se tem alguma demanda rolando agora.",
    ].join("\n\n"),
  },
};
