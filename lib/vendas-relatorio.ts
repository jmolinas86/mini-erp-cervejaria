type Parametros = Record<string, string | string[] | undefined>;

type Filtros = {
  inicio: string;
  fim: string;
  brassagem: string;
  formato: string;
};

export type LinhaRelatorioVendas = {
  id_venda: string;
  id_linha: string;
  data_venda: string;
  nome_cliente: string | null;
  status: "confirmada" | "cancelada";
  motivo_cancelamento: string | null;
  id_brassagem: string;
  numero_brassagem: string;
  nome_formato: string;
  quantidade: number;
  volume_ml: number;
  preco_unitario: number;
  faturamento: number;
  custo_cerveja: number | null;
  custo_componentes: number | null;
  custo_total: number | null;
  lucro_bruto: number | null;
  margem_pct: number | null;
};

export type RelatorioVendas = {
  linhas: LinhaRelatorioVendas[];
  totais: {
    registros: number;
    vendas_confirmadas: number;
    vendas_canceladas: number;
    faturamento: number;
    volume_ml: number;
    custo_total: number | null;
    lucro_bruto: number | null;
    margem_pct: number | null;
  };
};

const dataBr = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });
const decimalBr = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 });
const reaisCsv = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false,
});
const litrosCsv = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3, useGrouping: false });

export function idValido(id: string) {
  return /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);
}

function dataValida(data: string) {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(data)) return false;
  const valor = new Date(`${data}T00:00:00Z`);
  return Number.isFinite(valor.getTime()) && valor.toISOString().slice(0, 10) === data;
}

export function lerFiltrosVendas(parametros: Parametros | URLSearchParams) {
  function parametro(campo: string) {
    const valor = parametros instanceof URLSearchParams ? parametros.get(campo) : parametros[campo];
    return typeof valor === "string" ? valor.trim() : "";
  }

  const filtros: Filtros = {
    inicio: parametro("inicio"),
    fim: parametro("fim"),
    brassagem: parametro("brassagem"),
    formato: parametro("formato"),
  };
  if ((filtros.inicio && !dataValida(filtros.inicio)) || (filtros.fim && !dataValida(filtros.fim))) {
    return { filtros, erro: "Informe datas válidas." };
  }
  if (filtros.inicio && filtros.fim && filtros.inicio > filtros.fim) {
    return { filtros, erro: "A data inicial deve ser igual ou anterior à data final." };
  }
  if ((filtros.brassagem && !idValido(filtros.brassagem)) || (filtros.formato && !idValido(filtros.formato))) {
    return { filtros, erro: "Selecione uma brassagem e um formato válidos." };
  }
  return { filtros, erro: null };
}

export function argumentosRelatorio(filtros: Filtros, offset: number, limite: number | null) {
  return {
    p_inicio: filtros.inicio || null,
    p_fim: filtros.fim || null,
    p_brassagem: filtros.brassagem || null,
    p_formato: filtros.formato || null,
    p_offset: offset,
    p_limite: limite,
  };
}

export function urlRelatorio(caminho: string, filtros: Filtros, pagina = 1) {
  const query = new URLSearchParams(Object.entries(filtros).filter(([, valor]) => Boolean(valor)));
  if (pagina > 1) query.set("pagina", String(pagina));
  return query.size ? `${caminho}?${query}` : caminho;
}

export function dataVenda(data: string) {
  return dataBr.format(new Date(`${data}T00:00:00Z`));
}

export function margemVenda(valor: number | null) {
  return valor === null ? "—" : `${decimalBr.format(valor)}%`;
}

export function statusVenda(status: LinhaRelatorioVendas["status"]) {
  return status === "cancelada" ? "Cancelada" : "Confirmada";
}

function celulaCsv(valor: string | null, texto = true) {
  const conteudo = valor ?? "";
  const protegido = texto && /^[\s\uFEFF]*[=+\-@＝＋－＠\t\r\n]/u.test(conteudo) ? `'${conteudo}` : conteudo;
  return `"${protegido.replaceAll('"', '""')}"`;
}

export function exportarVendasCsv(linhas: LinhaRelatorioVendas[]) {
  const colunas = [
    "Venda", "Data", "Status", "Cliente", "Brassagem", "Formato", "Quantidade", "Volume (L)",
    "Preço unitário (R$)", "Valor da venda (R$)", "Custo da cerveja (R$)",
    "Custo das embalagens e rótulos (R$)", "Custo total (R$)", "Lucro bruto (R$)", "Margem bruta (%)",
  ];
  const registros = linhas.map((linha) => [
    ...[linha.id_venda, dataVenda(linha.data_venda), statusVenda(linha.status), linha.nome_cliente,
      linha.numero_brassagem, linha.nome_formato].map((texto) => celulaCsv(texto)),
    celulaCsv(String(linha.quantidade), false),
    celulaCsv(litrosCsv.format(linha.volume_ml / 1000), false),
    ...[linha.preco_unitario, linha.faturamento, linha.custo_cerveja, linha.custo_componentes,
      linha.custo_total, linha.lucro_bruto, linha.margem_pct]
      .map((numero) => celulaCsv(numero === null ? "" : reaisCsv.format(numero), false)),
  ].join(";"));
  return `\ufeff${[colunas.map((coluna) => celulaCsv(coluna)).join(";"), ...registros].join("\r\n")}\r\n`;
}
