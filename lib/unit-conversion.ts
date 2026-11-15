export type UnidadeConversao = {
  codigo: string;
  tipo: string;
  unidade_base: string;
  fator_para_base: number | string;
};

export function fatorQuantidadeEntreUnidades(origem: UnidadeConversao, destino: UnidadeConversao) {
  if (origem.tipo !== destino.tipo || origem.unidade_base !== destino.unidade_base) return null;
  const fatorOrigem = Number(origem.fator_para_base);
  const fatorDestino = Number(destino.fator_para_base);
  if (!Number.isFinite(fatorOrigem) || !Number.isFinite(fatorDestino) || fatorOrigem <= 0 || fatorDestino <= 0) return null;
  return fatorOrigem / fatorDestino;
}

export function converterQuantidadeUnidade(valor: number, origem: UnidadeConversao, destino: UnidadeConversao) {
  const fator = fatorQuantidadeEntreUnidades(origem, destino);
  return fator === null ? null : valor * fator;
}

export function converterCustoUnitario(valor: number, origem: UnidadeConversao, destino: UnidadeConversao) {
  const fator = fatorQuantidadeEntreUnidades(origem, destino);
  return fator === null ? null : valor / fator;
}
