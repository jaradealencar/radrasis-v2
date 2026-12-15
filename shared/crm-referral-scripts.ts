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
};
