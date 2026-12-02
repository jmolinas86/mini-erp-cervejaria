export type DadosVenda = {
  brassagem: string;
  formato: string;
  quantidade: string;
  preco: string;
  data: string;
  cliente: string;
};

export type PreviaVenda = {
  chave: string;
  brassagem: string;
  formato: string;
  volume_ml: number;
  disponivel_ml: number;
  receita: number;
  custo_cerveja: number;
  custo_componentes: number;
  problemas: string[];
  componentes: {
    nome: string;
    unidade: string;
    necessario: number;
    ja_baixado: number;
    baixa_venda: number;
    faltante: number;
    custo: number;
  }[];
};

const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const real = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export function litros(ml: number) {
  return `${decimal.format(ml / 1000)} L`;
}

export function quantidadeFormatada(valor: number, unidade: string) {
  return `${decimal.format(valor)} ${unidade}`;
}

export function moeda(valor: number) {
  return real.format(valor);
}
