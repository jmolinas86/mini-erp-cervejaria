import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { dataVenda, idValido, margemVenda, statusVenda, type LinhaRelatorioVendas, type RelatorioVendas } from "@/lib/vendas-relatorio";
import { litros, moeda, quantidadeFormatada } from "../modelo";

type Alocacao = {
  id: string;
  codigo_unidade: string;
  quantidade: number;
  custo_unitario: number;
  id_movimento_producao: string | null;
  itens: { nome: string; codigo_item: string } | null;
  lotes_itens: { codigo_lote: string } | null;
};

const custoUnitario = new Intl.NumberFormat("pt-BR", {
  style: "currency", currency: "BRL", maximumFractionDigits: 4,
});

function valor(valorRegistrado: number | null) {
  return valorRegistrado === null ? "—" : moeda(valorRegistrado);
}

function DetalheLinha({ linha, componentes }: { linha: LinhaRelatorioVendas; componentes: Alocacao[] }) {
  return (
    <section className="panel-card">
      <div className="section-header">
        <div>
          <h2>{linha.nome_formato}</h2>
          <p>{linha.quantidade} un. · {litros(linha.volume_ml)} · {moeda(linha.preco_unitario)} por unidade</p>
        </div>
        <Link className="sale-detail-link" href={`/brassagens/${linha.id_brassagem}`}>{linha.numero_brassagem} →</Link>
      </div>
      <dl className="sale-summary">
        <div><dt>Valor da venda</dt><dd>{moeda(linha.faturamento)}</dd></div>
        <div><dt>Custo da cerveja</dt><dd>{valor(linha.custo_cerveja)}</dd></div>
        <div><dt>Embalagens e rótulos</dt><dd>{valor(linha.custo_componentes)}</dd></div>
        <div><dt>Custo total</dt><dd>{valor(linha.custo_total)}</dd></div>
        <div><dt>Lucro bruto</dt><dd className={(linha.lucro_bruto ?? 0) < 0 ? "negative" : undefined}>{valor(linha.lucro_bruto)}</dd></div>
        <div><dt>Margem bruta</dt><dd>{margemVenda(linha.margem_pct)}</dd></div>
      </dl>
      {componentes.length ? (
        <details>
          <summary className="sale-detail-link">Detalhar custo por componente e lote</summary>
          <ul className="sale-component-list">
            {componentes.map((item) => (
              <li className="sale-component" key={item.id}>
                <div className="sale-item-heading">
                  <div>
                    <strong>{item.itens?.nome ?? "Componente"}</strong>
                    <small>{item.itens?.codigo_item ?? "—"} · Lote {item.lotes_itens?.codigo_lote ?? "—"}</small>
                  </div>
                  <strong>{moeda(item.quantidade * item.custo_unitario)}</strong>
                </div>
                <div className="sale-item-quantities">
                  <span>{quantidadeFormatada(item.quantidade, item.codigo_unidade)} × {custoUnitario.format(item.custo_unitario)}</span>
                  <span>{item.id_movimento_producao ? "Baixado na produção" : "Baixado na venda"}</span>
                </div>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}

export default async function DetalheVendaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!idValido(id)) notFound();

  const supabase = await createClient();
  const { data: sessao } = await supabase.auth.getClaims();
  if (!sessao?.claims) redirect(`/login?next=${encodeURIComponent(`/vendas/${id}`)}`);
  const email = typeof sessao.claims.email === "string" ? sessao.claims.email : undefined;

  const [consulta, alocacoes] = await Promise.all([
    supabase.rpc("relatorio_vendas", { p_id_venda: id, p_limite: null }),
    supabase.from("itens_venda").select("id,componentes_itens_venda(id,codigo_unidade,quantidade,custo_unitario,id_movimento_producao,itens(nome,codigo_item),lotes_itens(codigo_lote))").eq("id_venda", id),
  ]);
  const linhas = (consulta.data as RelatorioVendas | null)?.linhas ?? [];
  const primeira = linhas[0];
  if (!consulta.error && !primeira) notFound();

  const itens = (alocacoes.data ?? []) as unknown as { id: string; componentes_itens_venda: Alocacao[] }[];
  const porLinha = new Map(itens.map((item) => [item.id, item.componentes_itens_venda]));

  return (
    <AppShell active="vendas" userEmail={email} contextLabel="Vendas" contextCurrent="Detalhe">
      <main className="page-shell sale-formats sale-report">
        <div className="page-content">
          <header className="page-header">
            <div>
              <h1>Venda {id.slice(0, 8).toUpperCase()}</h1>
              {primeira ? <p className="intro">{dataVenda(primeira.data_venda)}{primeira.nome_cliente ? ` · ${primeira.nome_cliente}` : ""} · {statusVenda(primeira.status)}</p> : null}
            </div>
            <div className="page-header-actions">
              <Link className="button secondary" href="/vendas#historico-vendas">Histórico de vendas</Link>
              <Link className="button secondary" href="/vendas/relatorio">Relatório</Link>
            </div>
          </header>
          {consulta.error ? <p className="form-message error" role="alert">Não foi possível carregar esta venda.</p> : null}
          {alocacoes.error ? <p className="form-message error" role="alert">Não foi possível detalhar os componentes desta venda.</p> : null}
          {primeira?.status === "cancelada" ? (
            <p className="section-help">Venda cancelada. Os valores exibidos são os da confirmação.{primeira.motivo_cancelamento ? ` Motivo: ${primeira.motivo_cancelamento}` : ""}</p>
          ) : null}
          {linhas.map((linha) => <DetalheLinha key={linha.id_linha} linha={linha} componentes={porLinha.get(linha.id_linha) ?? []} />)}
        </div>
      </main>
    </AppShell>
  );
}
