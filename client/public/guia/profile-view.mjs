const esc = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

function urlHttp(value) {
  const text = String(value ?? "").trim();
  if (!text) return null;
  const candidate = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(candidate);
    return ["http:", "https:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

function link(text, href) {
  const url = urlHttp(href);
  return url
    ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`
    : esc(text);
}

function valorOuAusente(value) {
  const text = String(value ?? "").trim();
  return text ? esc(text) : '<span class="perfil-nao-informado">Não informado</span>';
}

function campo(label, value) {
  return `<div class="perfil-campo"><dt>${esc(label)}</dt><dd>${valorOuAusente(value)}</dd></div>`;
}

function listaProdutos(values) {
  const produtos = Array.isArray(values) ? values.map(item => String(item).trim()).filter(Boolean) : [];
  return produtos.length
    ? `<ul>${produtos.map(produto => `<li>${esc(produto)}</li>`).join("")}</ul>`
    : '<span class="perfil-nao-informado">Não informado</span>';
}

function rotuloAbrangencia(fornecedor, cidadeBase, estadoBase) {
  switch (fornecedor.abrangenciaAtendimento) {
    case "raio": return `Cidade e raio de ${fornecedor.raioAtendimentoKm || 300} km`;
    case "estado": return `Todo o estado (${estadoBase || "UF não informada"})`;
    case "brasil": return "Todo o Brasil";
    case "cidade": return `Somente ${cidadeBase || "a cidade base"}`;
    default:
      if (fornecedor.atendeTodoMs) return "Todo o estado (MS)";
      if (fornecedor.atendeCidadesVizinhas) return `Cidade e raio de ${fornecedor.raioAtendimentoKm || 300} km`;
      return `Somente ${cidadeBase || "a cidade base"}`;
  }
}

function rotuloModalidade(modalidade) {
  if (modalidade === "com_instalacao") return "Com instalação";
  if (modalidade === "sem_instalacao") return "Sem instalação";
  if (modalidade === "ambos") return "Com ou sem instalação";
  return null;
}

function campoContato(value) {
  const contato = String(value ?? "").trim();
  if (!contato) return '<span class="perfil-nao-informado">Não informado</span>';
  const telefone = contato.replace(/[^\d+]/g, "");
  return `<a href="tel:${esc(telefone)}">${esc(contato)}</a>`;
}

export function renderPerfilFornecedor(fornecedor = {}) {
  const nome = String(fornecedor.nome ?? "Fornecedor").trim() || "Fornecedor";
  const cidadeBase = String(fornecedor.cidadeBase ?? fornecedor.cidade ?? "").trim();
  const estadoBase = String(fornecedor.estadoBase ?? fornecedor.estado ?? "").trim();
  const local = [cidadeBase, estadoBase].filter(Boolean).join(" / ");
  const logo = urlHttp(fornecedor.logoUrl);
  const instagramTexto = String(fornecedor.instagram ?? "").trim();
  const instagramHandle = instagramTexto.replace(/^@/, "");
  const instagramUrl = /^https?:\/\//i.test(instagramTexto)
    ? instagramTexto
    : instagramHandle ? `https://www.instagram.com/${encodeURIComponent(instagramHandle)}/` : "";
  const whatsappLink = urlHttp(fornecedor.whatsapp);
  const whatsappContato = String(fornecedor.whatsappContato ?? "").trim();
  const telefoneContato = String(fornecedor.telefoneContato ?? "").trim();
  const modalidade = rotuloModalidade(fornecedor.modalidadeAtendimento);
  const cidadesAtendidas = String(fornecedor.cidadesAtendidas ?? "").trim();

  return `
    <article class="perfil-fornecedor">
      <header class="perfil-cabecalho">
        ${logo ? `<img class="perfil-logo" src="${esc(logo)}" alt="Logo de ${esc(nome)}">` : ""}
        <div><p class="perfil-local">Base em ${esc(local || "Localização não informada")}</p><h2>${esc(nome)}</h2></div>
      </header>
      <section class="perfil-secao"><h3>Sobre a empresa</h3><p class="perfil-descricao">${valorOuAusente(fornecedor.descricao)}</p></section>
      <section class="perfil-secao"><h3>Atendimento</h3><dl class="perfil-grade">
        ${campo("Cidade base", cidadeBase)}
        ${campo("Estado", estadoBase)}
        ${campo("Abrangência", rotuloAbrangencia(fornecedor, cidadeBase, estadoBase))}
        ${campo("Instalação", modalidade)}
        ${cidadesAtendidas ? campo("Outras cidades informadas", cidadesAtendidas) : ""}
      </dl></section>
      <section class="perfil-secao"><h3>Produtos e serviços</h3><dl class="perfil-grade">
        <div class="perfil-campo"><dt>Produtos cadastrados</dt><dd>${listaProdutos(fornecedor.produtos)}</dd></div>
        <div class="perfil-campo"><dt>Outros produtos/serviços</dt><dd>${listaProdutos(fornecedor.outrosProdutos)}</dd></div>
      </dl></section>
      <section class="perfil-secao"><h3>Contato</h3><dl class="perfil-grade">
        <div class="perfil-campo"><dt>Telefone de contato</dt><dd>${campoContato(telefoneContato)}</dd></div>
        <div class="perfil-campo"><dt>WhatsApp informado</dt><dd>${campoContato(whatsappContato)}</dd></div>
        <div class="perfil-campo"><dt>Instagram</dt><dd>${instagramTexto ? link(instagramTexto, instagramUrl) : valorOuAusente("")}</dd></div>
        <div class="perfil-campo"><dt>Site</dt><dd>${fornecedor.site ? link(fornecedor.site, fornecedor.site) : valorOuAusente("")}</dd></div>
      </dl></section>
      ${whatsappLink ? `<a class="perfil-cta-whatsapp" data-empresa="${esc(nome)}" href="${esc(whatsappLink)}" target="_blank" rel="noopener noreferrer">Conversar pelo WhatsApp</a>` : ""}
    </article>`;
}
