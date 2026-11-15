"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { editarItem } from "@/app/cadastros/itens/actions";
import { converterCustoUnitario, converterQuantidadeUnidade, fatorQuantidadeEntreUnidades, type UnidadeConversao } from "@/lib/unit-conversion";

type ItemEdicao = {
  id: string;
  nome: string;
  codigo_item: string;
  codigo_grupo: string;
  tipo: "ingrediente" | "embalagem" | "produto_acabado";
  codigo_unidade: string;
  estoque_minimo: number | string;
  custo_referencia: number | string | null;
  observacoes: string | null;
  imagem_url: string | null;
};

type UnidadeEdicao = UnidadeConversao & { nome: string; casas_decimais: number };
type GrupoEdicao = { codigo: string; nome: string; codigo_categoria: string; categoria_label: string };

const tipoLabel: Record<ItemEdicao["tipo"], string> = {
  ingrediente: "Ingrediente",
  embalagem: "Embalagem",
  produto_acabado: "Produto acabado"
};

function entradaNumero(value: number | string | null | undefined) {
  return value === null || value === undefined ? "" : String(value);
}

function numero(value: string) {
  const result = Number(value.replace(",", "."));
  return Number.isFinite(result) ? result : null;
}

function formatarEntrada(value: number, casas: number) {
  return value.toFixed(casas).replace(/\.?0+$/, "");
}

export function ItemEditForm({
  item,
  grupos,
  unidades,
  fecharHref
}: {
  item: ItemEdicao;
  grupos: GrupoEdicao[];
  unidades: UnidadeEdicao[];
  fecharHref: string;
}) {
  const unidadePorCodigo = useMemo(() => new Map(unidades.map((unidade) => [unidade.codigo, unidade])), [unidades]);
  const unidadeOriginal = unidadePorCodigo.get(item.codigo_unidade);
  const [codigoUnidade, setCodigoUnidade] = useState(item.codigo_unidade);
  const [estoqueMinimo, setEstoqueMinimo] = useState(entradaNumero(item.estoque_minimo));
  const [custoReferencia, setCustoReferencia] = useState(entradaNumero(item.custo_referencia));
  const [mensagemConversao, setMensagemConversao] = useState<string | null>(null);

  function alterarUnidade(novoCodigo: string) {
    const unidadeAtual = unidadePorCodigo.get(codigoUnidade);
    const unidadeNova = unidadePorCodigo.get(novoCodigo);
    if (!unidadeAtual || !unidadeNova) return;

    const fator = fatorQuantidadeEntreUnidades(unidadeAtual, unidadeNova);
    if (fator === null) return;

    const minimoAtual = numero(estoqueMinimo);
    const custoAtual = numero(custoReferencia);
    const minimoConvertido = minimoAtual === null ? null : converterQuantidadeUnidade(minimoAtual, unidadeAtual, unidadeNova);
    const custoConvertido = custoAtual === null ? null : converterCustoUnitario(custoAtual, unidadeAtual, unidadeNova);

    if (minimoConvertido !== null) setEstoqueMinimo(formatarEntrada(minimoConvertido, 3));
    if (custoConvertido !== null) setCustoReferencia(formatarEntrada(custoConvertido, 4));
    setCodigoUnidade(novoCodigo);
    setMensagemConversao(
      unidadeAtual.codigo === unidadeNova.codigo
        ? null
        : `Conversão aplicada: quantidades × ${formatarEntrada(fator, 6)} e custos por unidade ÷ ${formatarEntrada(fator, 6)}.`
    );
  }

  return <form className="form-grid item-edit-form" action={editarItem} encType="multipart/form-data">
    <input type="hidden" name="id" value={item.id} />
    <label className="form-field"><span>Código do item</span><input name="codigo_item" defaultValue={item.codigo_item} readOnly /></label>
    <label className="form-field"><span>Nome</span><input name="nome" defaultValue={item.nome} required /></label>
    <label className="form-field"><span>Tipo</span><select name="tipo" defaultValue={item.tipo}>{Object.entries(tipoLabel).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <label className="form-field"><span>Grupo</span><select name="codigo_grupo" defaultValue={item.codigo_grupo}>{grupos.map((grupo) => <option value={grupo.codigo} key={grupo.codigo}>{grupo.codigo} · {grupo.nome} ({grupo.categoria_label})</option>)}</select></label>
    <label className="form-field"><span>Unidade</span><select name="codigo_unidade" value={codigoUnidade} onChange={(event) => alterarUnidade(event.target.value)}>{unidades.map((unidade) => {
      const compativel = unidadeOriginal ? fatorQuantidadeEntreUnidades(unidadeOriginal, unidade) !== null : unidade.codigo === item.codigo_unidade;
      return <option key={unidade.codigo} value={unidade.codigo} disabled={!compativel}>{unidade.codigo} · {unidade.nome}{compativel ? "" : " (incompatível)"}</option>;
    })}</select></label>
    <label className="form-field"><span>Estoque mínimo ({codigoUnidade})</span><input name="estoque_minimo" type="number" min="0" step="0.001" value={estoqueMinimo} onChange={(event) => setEstoqueMinimo(event.target.value)} required /></label>
    <label className="form-field"><span>Custo referência (R$/{codigoUnidade})</span><input name="custo_referencia" type="number" min="0" step="0.0001" value={custoReferencia} onChange={(event) => setCustoReferencia(event.target.value)} /></label>
    {mensagemConversao ? <p className="form-message info form-field-wide" role="status" aria-live="polite">{mensagemConversao} O estoque e o histórico serão convertidos ao salvar.</p> : null}
    <label className="form-field form-field-wide"><span>Substituir imagem</span><input name="imagem" type="file" accept="image/jpeg,image/png,image/webp,image/gif" />{item.imagem_url ? <img className="item-edit-preview" src={item.imagem_url} alt={`Imagem atual de ${item.nome}`} /> : <small>Nenhuma imagem cadastrada.</small>}</label>
    <label className="form-field form-field-wide"><span>Observações</span><textarea name="observacoes" rows={2} defaultValue={item.observacoes ?? ""} /></label>
    <div className="form-actions form-field-wide"><button className="button primary" type="submit">Salvar alterações</button><Link className="button secondary" href={fecharHref}>Cancelar</Link></div>
  </form>;
}
