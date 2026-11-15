import pdfParse from "pdf-parse/lib/pdf-parse.js";

export type IngredienteImportado = {
  nome: string;
  grupo: "Malte" | "Lúpulo" | "Levedura" | "Diversos";
  codigoGrupo: "MAL" | "LUP" | "LEV" | "DIV";
  quantidade: number;
  unidade: string;
  etapa: "mostura" | "fervura" | "fermentacao";
  observacoes: string | null;
  itemExistente?: boolean;
  cadastrar?: boolean;
};

export type ReceitaImportada = {
  nome: string;
  estilo: string | null;
  volumeLitros: number;
  og: number | null;
  fg: number | null;
  abv: number | null;
  ibu: number | null;
  ingredientes: IngredienteImportado[];
};

function numero(valor: string) {
  const limpo = valor.includes(",") ? valor.replace(/\./g, "").replace(",", ".") : valor;
  const resultado = Number(limpo);
  return Number.isFinite(resultado) ? resultado : 0;
}

function numeroDecimal(valor: string) {
  const resultado = Number(valor.replace(",", "."));
  return Number.isFinite(resultado) ? resultado : 0;
}

function normalizarUnidade(unidade: string) {
  return unidade.trim().toLocaleLowerCase();
}

export function unidadesCompativeis(origem: string, destino: string) {
  const a = normalizarUnidade(origem);
  const b = normalizarUnidade(destino);
  if (a === b) return true;
  return (a === "g" || a === "kg") && (b === "g" || b === "kg")
    || (a === "ml" || a === "l") && (b === "ml" || b === "l");
}

export function converterQuantidade(quantidade: number, origem: string, destino: string) {
  const a = normalizarUnidade(origem);
  const b = normalizarUnidade(destino);
  if (a === b) return quantidade;
  if (a === "kg" && b === "g") return quantidade * 1000;
  if (a === "g" && b === "kg") return quantidade / 1000;
  if (a === "l" && b === "ml") return quantidade * 1000;
  if (a === "ml" && b === "l") return quantidade / 1000;
  return quantidade;
}

function linhasComTexto(texto: string) {
  return texto
    .split(/\r?\n/)
    .map((linha) => linha.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function grupo(nome: string) {
  const normalizado = nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (normalizado.includes("lupulo") || normalizado.includes("hop")) return { nome: "Lúpulo" as const, codigo: "LUP" as const };
  if (normalizado.includes("levedura") || normalizado.includes("yeast")) return { nome: "Levedura" as const, codigo: "LEV" as const };
  if (normalizado.includes("malte") || normalizado.includes("malt")) return { nome: "Malte" as const, codigo: "MAL" as const };
  return { nome: "Diversos" as const, codigo: "DIV" as const };
}

function limparNome(nome: string) {
  return nome
    .replace(/\s+\d+(?:[.,]\d+)?\s*EBC.*$/i, "")
    .replace(/\s+\([\d.,]+%\).*$/, "")
    .replace(/\s+(?:Grain|Grão)\s*$/i, "")
    .replace(/\s+-\s*$/, "")
    .trim();
}

type SecaoIngredientes = "fermentaveis" | "lupulos" | "diversos" | "levedura";

function identificarSecao(linha: string): SecaoIngredientes | null {
  if (/^(?:Fermentáveis|Fermentaveis|Malts?)(?:\s*\(|$)/i.test(linha)) return "fermentaveis";
  if (/^(?:Lúpulos|Lupulos|Hops?)(?:\s*\(|$)/i.test(linha)) return "lupulos";
  if (/^(?:Diversos|Miscs?)(?:\s*\(|$)/i.test(linha)) return "diversos";
  if (/^(?:Leveduras?|Yeasts?)(?:\s*\(|$)/i.test(linha)) return "levedura";
  return null;
}

function partesDaLinha(linha: string) {
  return linha.split(/\s+(?:—|–|-)\s+/).map((parte) => parte.trim()).filter(Boolean);
}

function quantidadeDaParte(parte: string) {
  const encontrado = parte.match(/^([\d.,]+)\s*(kg|g|ml|l|pct|pkg|pack|un)(?:\s+\([^)]*\))?$/i);
  if (!encontrado) return null;
  const unidadeBruta = encontrado[2].toLocaleLowerCase();
  const unidade = ["pkg", "pack"].includes(unidadeBruta) ? "pct" : unidadeBruta;
  return { quantidade: numero(encontrado[1]), unidade };
}

function extrairLinhas(texto: string) {
  const linhas = linhasComTexto(texto);
  const resultado: string[] = [];
  let secao: SecaoIngredientes | null = null;
  for (const linha of linhas) {
    const novaSecao = identificarSecao(linha);
    if (novaSecao) {
      secao = novaSecao;
      resultado.push(linha);
      continue;
    }
    if (secao && partesDaLinha(linha).some((parte) => quantidadeDaParte(parte))) {
      resultado.push(linha);
    }
  }
  return resultado;
}

function parseIngredientes(linhas: string[]) {
  const ingredientes: IngredienteImportado[] = [];
  let secao: SecaoIngredientes | null = null;
  for (const linha of linhas) {
    const novaSecao = identificarSecao(linha);
    if (novaSecao) { secao = novaSecao; continue; }

    const partes = partesDaLinha(linha);
    const indiceQuantidade = partes.findIndex((parte) => quantidadeDaParte(parte));
    const quantidade = indiceQuantidade >= 0 ? quantidadeDaParte(partes[indiceQuantidade]) : null;
    if (!quantidade) continue;

    if (secao === "fermentaveis") {
      const nome = limparNome(partes[indiceQuantidade + 1] ?? "");
      ingredientes.push({ nome, grupo: "Malte", codigoGrupo: "MAL", quantidade: quantidade.quantidade, unidade: quantidade.unidade, etapa: "mostura", observacoes: null });
      continue;
    }

    if (secao === "lupulos") {
      const nome = limparNome(partes[indiceQuantidade + 1] ?? "").replace(/\s+\d+(?:[.,]\d+)?%\s*$/, "").trim();
      const processo = partes.filter((_, indice) => indice !== indiceQuantidade && indice !== indiceQuantidade + 1).join(" · ") || null;
      ingredientes.push({ nome, grupo: "Lúpulo", codigoGrupo: "LUP", quantidade: quantidade.quantidade, unidade: quantidade.unidade, etapa: "fervura", observacoes: processo });
      continue;
    }

    if (secao === "diversos") {
      const nome = limparNome(partes[indiceQuantidade + 1] ?? "");
      const aplicacao = partes[indiceQuantidade === 0 ? 2 : 0] ?? null;
      ingredientes.push({ nome, grupo: "Diversos", codigoGrupo: "DIV", quantidade: quantidade.quantidade, unidade: quantidade.unidade, etapa: "mostura", observacoes: aplicacao });
      continue;
    }

    if (secao === "levedura") {
      const nome = limparNome(partes[indiceQuantidade + 1] ?? "").replace(/\s+\d+(?:[.,]\d+)?%\s*$/, "").trim();
      ingredientes.push({ nome, grupo: "Levedura", codigoGrupo: "LEV", quantidade: quantidade.quantidade, unidade: quantidade.unidade, etapa: "fermentacao", observacoes: null });
    }
  }
  return ingredientes.filter((item) => item.nome && item.quantidade > 0);
}

function chaveIngrediente(nome: string) {
  return nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase();
}

/**
 * O Brewfather imprime cada adição de lúpulo em uma linha diferente. Como o
 * HopFlow controla a receita (e não o cronograma de processo), as adições do
 * mesmo lúpulo devem virar um único ingrediente com a quantidade total.
 */
export function consolidarIngredientes(ingredientes: IngredienteImportado[]) {
  const agrupados = new Map<string, IngredienteImportado>();
  for (const ingrediente of ingredientes) {
    const eLupulo = ingrediente.grupo === "Lúpulo";
    const unidadeMassa = ingrediente.unidade === "g" || ingrediente.unidade === "kg";
    const chave = eLupulo
      ? `${ingrediente.codigoGrupo}:${chaveIngrediente(ingrediente.nome)}:${unidadeMassa ? "massa" : ingrediente.unidade}`
      : `${ingrediente.codigoGrupo}:${chaveIngrediente(ingrediente.nome)}:${ingrediente.unidade}:${ingrediente.etapa}`;
    const atual = agrupados.get(chave);
    if (!atual) {
      agrupados.set(chave, { ...ingrediente });
      continue;
    }

    const quantidadeAtual = atual.unidade === "kg" ? atual.quantidade * 1000 : atual.quantidade;
    const quantidadeNova = ingrediente.unidade === "kg" ? ingrediente.quantidade * 1000 : ingrediente.quantidade;
    atual.quantidade = Math.round((quantidadeAtual + quantidadeNova) * 1_000_000_000) / 1_000_000_000;
    if (eLupulo && unidadeMassa) atual.unidade = "g";
    atual.observacoes = [atual.observacoes, ingrediente.observacoes].filter(Boolean).join(" · ") || null;
    atual.itemExistente = Boolean(atual.itemExistente && ingrediente.itemExistente);
    atual.cadastrar = Boolean(atual.cadastrar || ingrediente.cadastrar);
  }
  return Array.from(agrupados.values());
}

export async function extrairTextoPdf(buffer: ArrayBuffer) {
  const resultado = await pdfParse(Buffer.from(buffer));
  return resultado.text;
}

export function interpretarReceita(texto: string): ReceitaImportada {
  const linhas = linhasComTexto(texto);
  const textoLinear = linhas.join("\n");
  const indiceTituloLegado = linhas.findIndex((linha) => /\s-\s*[\d.,]+%\s*$/.test(linha));
  const indiceAbvModerno = linhas.findIndex((linha) => /^[\d.,]+%\s*ABV$/i.test(linha));
  const tituloLegado = indiceTituloLegado >= 0 ? linhas[indiceTituloLegado] : "";
  const titulo = tituloLegado
    ? tituloLegado.replace(/\s-\s*[\d.,]+%\s*$/, "").trim()
    : indiceAbvModerno >= 2 ? linhas[indiceAbvModerno - 2] : "Receita importada do Brewfather";
  const estilo = tituloLegado
    ? linhas[indiceTituloLegado + 1] ?? null
    : indiceAbvModerno >= 1 ? linhas[indiceAbvModerno - 1] : null;
  const volume = numeroDecimal(textoLinear.match(/(?:Volume do Lote|Batch Volume)\s*:?\s*([\d.,]+)\s*L/i)?.[1] ?? "0");
  const og = numeroDecimal(textoLinear.match(/(?:Densidade Original|Original Gravity)\s*:?\s*([\d.,]+)/i)?.[1] ?? "0") || null;
  const fg = numeroDecimal(textoLinear.match(/(?:Densidade Final|Final Gravity)\s*:?\s*([\d.,]+)/i)?.[1] ?? "0") || null;
  const ibu = numeroDecimal(textoLinear.match(/(?:^|\n)IBU\s*:?\s*([\d.,]+)/i)?.[1] ?? "0") || null;
  const abv = numeroDecimal((tituloLegado || linhas[indiceAbvModerno] || "").match(/([\d.,]+)%/)?.[1] ?? "0") || null;
  const ingredientes = consolidarIngredientes(parseIngredientes(extrairLinhas(texto)));
  return { nome: titulo || "Receita importada do Brewfather", estilo: estilo?.trim() || null, volumeLitros: volume, og, fg, abv, ibu, ingredientes };
}
