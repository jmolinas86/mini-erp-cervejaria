"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { cancelarVenda, confirmarVenda, gerarPrevia } from "./actions";
import { litros, moeda, quantidadeFormatada, type DadosVenda, type PreviaVenda } from "./modelo";

type Opcao = { id: string; nome: string };

function ResumoPrevia({ previa }: { previa: PreviaVenda }) {
  return (
    <>
      <div className="section-header"><div><h2>Prévia da venda</h2><p>{previa.brassagem} · {previa.formato}</p></div></div>
      <dl className="sale-summary">
        <div><dt>Volume vendido</dt><dd>{litros(previa.volume_ml)}</dd></div>
        <div><dt>Saldo da brassagem</dt><dd>{litros(previa.disponivel_ml)}</dd></div>
        <div><dt>Valor da venda</dt><dd>{moeda(previa.receita)}</dd></div>
        <div><dt>Custo da cerveja</dt><dd>{moeda(previa.custo_cerveja)}</dd></div>
        <div><dt>Custo dos componentes</dt><dd>{moeda(previa.custo_componentes)}</dd></div>
        <div><dt>Custo total</dt><dd>{moeda(previa.custo_cerveja + previa.custo_componentes)}</dd></div>
      </dl>
      {previa.componentes.length ? (
        <ul className="sale-component-list">
          {previa.componentes.map((item, indice) => (
            <li className="sale-component" key={indice}>
              <div className="sale-item-heading"><strong>{item.nome}</strong><strong>{moeda(item.custo)}</strong></div>
              <div className="sale-item-quantities">
                <span>Necessário <b>{quantidadeFormatada(item.necessario, item.unidade)}</b></span>
                {item.ja_baixado > 0 ? <span>Já baixado na produção <b>{quantidadeFormatada(item.ja_baixado, item.unidade)}</b></span> : null}
                <span>Baixa na venda <b>{quantidadeFormatada(item.baixa_venda, item.unidade)}</b></span>
                {item.faltante > 0 ? <span className="negative">Falta <b>{quantidadeFormatada(item.faltante, item.unidade)}</b></span> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="section-help">Este formato não tem componentes disponíveis na prévia.</p>
      )}
      {previa.problemas.length ? (
        <div className="form-message error" role="alert">
          <strong>Revise antes de confirmar. O custo dos componentes considera as quantidades disponíveis.</strong>
          <ul>{previa.problemas.map((problema) => <li key={problema}>{problema}</li>)}</ul>
        </div>
      ) : null}
    </>
  );
}

function ConfirmacaoVenda({ id, dados, chave }: { id: string; dados: DadosVenda; chave: string }) {
  const [resultado, executar, pendente] = useActionState(confirmarVenda, null);
  return (
    <form action={executar} className="sale-confirm-form">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="chave" value={chave} />
      {Object.entries(dados).map(([campo, valor]) => <input key={campo} type="hidden" name={campo} value={valor} />)}
      {resultado?.erro ? <p className="form-message error" role="alert">{resultado.erro}</p> : null}
      <button className="button primary" type="submit" disabled={pendente}>
        {pendente ? "Confirmando..." : "Confirmar venda"}
      </button>
    </form>
  );
}

export function NovaVenda({ brassagens, formatos, hoje }: { brassagens: Opcao[]; formatos: Opcao[]; hoje: string }) {
  const [resultado, executar, pendente] = useActionState(gerarPrevia, null);
  const [desatualizada, setDesatualizada] = useState(false);
  const [dados, setDados] = useState<DadosVenda>({
    brassagem: "", formato: "", quantidade: "1", preco: "", data: hoje, cliente: "",
  });
  const alterar = (campo: keyof DadosVenda, valor: string) => {
    setDados((atual) => ({ ...atual, [campo]: valor }));
    setDesatualizada(true);
  };
  const calculo = resultado && "previa" in resultado ? resultado : null;

  return (
    <>
      <section className="panel-card">
        <div className="section-header"><div><h2>Nova venda</h2></div></div>
        {!brassagens.length || !formatos.length ? (
          <div className="sale-prerequisites">
            {!brassagens.length ? <p>Finalize uma brassagem com volume produzido para registrar uma venda. <Link href="/brassagens">Abrir Produção →</Link></p> : null}
            {!formatos.length ? <p>Cadastre ou reative um formato para registrar uma venda. <Link href="/cadastros/formatos-venda">Abrir Formatos de venda →</Link></p> : null}
          </div>
        ) : (
          <form action={executar} onSubmit={() => setDesatualizada(false)}>
            <fieldset className="form-grid sale-form" disabled={pendente}>
              <label className="form-field">
                <span>Brassagem finalizada</span>
                <select name="brassagem" required value={dados.brassagem} onChange={(event) => alterar("brassagem", event.target.value)}>
                  <option value="">Selecione a brassagem</option>
                  {brassagens.map((item) => <option value={item.id} key={item.id}>{item.nome}</option>)}
                </select>
              </label>
              <label className="form-field">
                <span>Formato de venda</span>
                <select name="formato" required value={dados.formato} onChange={(event) => alterar("formato", event.target.value)}>
                  <option value="">Selecione o formato</option>
                  {formatos.map((item) => <option value={item.id} key={item.id}>{item.nome}</option>)}
                </select>
              </label>
              <label className="form-field">
                <span>Quantidade vendida</span>
                <input name="quantidade" type="number" inputMode="numeric" min={1} max={2147483647} step={1} required value={dados.quantidade} onChange={(event) => alterar("quantidade", event.target.value)} />
              </label>
              <label className="form-field">
                <span>Preço por unidade (R$)</span>
                <input name="preco" inputMode="decimal" required maxLength={13} placeholder="Ex. 12,50" value={dados.preco} onChange={(event) => alterar("preco", event.target.value)} />
              </label>
              <label className="form-field">
                <span>Data da venda</span>
                <input name="data" type="date" required max={hoje} value={dados.data} onChange={(event) => alterar("data", event.target.value)} />
              </label>
              <label className="form-field">
                <span>Cliente (opcional)</span>
                <input name="cliente" maxLength={120} value={dados.cliente} onChange={(event) => alterar("cliente", event.target.value)} />
              </label>
              <div className="form-actions form-field-wide">
                <button className="button secondary" type="submit">{pendente ? "Calculando..." : "Calcular prévia"}</button>
              </div>
            </fieldset>
          </form>
        )}
        {resultado && "erro" in resultado && !desatualizada ? <p className="form-message error" role="alert">{resultado.erro}</p> : null}
        {calculo && desatualizada ? <p className="section-help">Calcule uma nova prévia após editar a venda.</p> : null}
      </section>
      {calculo && !desatualizada && !pendente ? (
        <section className="panel-card" aria-label="Prévia da venda">
          <ResumoPrevia previa={calculo.previa} />
          {calculo.previa.problemas.length === 0 ? (
            <ConfirmacaoVenda key={calculo.id} id={calculo.id} dados={calculo.dados} chave={calculo.previa.chave} />
          ) : null}
        </section>
      ) : null}
    </>
  );
}

export function CancelamentoVenda({ id, pagina }: { id: string; pagina: number }) {
  const [resultado, executar, pendente] = useActionState(cancelarVenda, null);
  return (
    <details className="sale-cancellation">
      <summary>Cancelar venda</summary>
      <form action={executar} onSubmit={(event) => {
        if (!window.confirm("Cancelar esta venda e devolver as quantidades baixadas?")) event.preventDefault();
      }}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="pagina" value={pagina} />
        <p className="section-help">Os litros e os componentes baixados nesta venda serão devolvidos aos saldos de origem.</p>
        <label className="form-field">
          <span>Motivo do cancelamento</span>
          <textarea name="motivo" minLength={3} maxLength={500} rows={2} required />
        </label>
        {resultado?.erro ? <p className="form-message error" role="alert">{resultado.erro}</p> : null}
        <button className="button secondary" type="submit" disabled={pendente}>{pendente ? "Estornando..." : "Confirmar cancelamento"}</button>
      </form>
    </details>
  );
}
