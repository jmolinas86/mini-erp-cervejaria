import { Icon } from "@/components/icon";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { argumentosRelatorio, dataVenda, lerFiltrosVendas, margemVenda, statusVenda, urlRelatorio, type RelatorioVendas } from "@/lib/vendas-relatorio";
import { litros, moeda } from "../modelo";

const caminho = "/vendas/relatorio";
const limite = 25;

function valorMonetario(valor: number | null) {
  return valor === null ? "—" : moeda(valor);
}

function Indicadores({ totais }: { totais: RelatorioVendas["totais"] }) {
  return (
    <section className="panel-card" aria-labelledby="indicadores-vendas">
      <div className="section-header">
        <div><h2 id="indicadores-vendas">Indicadores de vendas</h2><p>Apenas vendas confirmadas entram nos totais.</p></div>
      </div>
      <dl className="sale-summary sale-report-metrics">
        <div><dt>Vendas confirmadas</dt><dd>{totais.vendas_confirmadas}</dd></div>
        <div><dt>Volume vendido</dt><dd>{litros(totais.volume_ml)}</dd></div>
        <div><dt>Faturamento</dt><dd>{moeda(totais.faturamento)}</dd></div>
        <div><dt>Custo total</dt><dd>{valorMonetario(totais.custo_total)}</dd></div>
        <div><dt>Lucro bruto</dt><dd className={(totais.lucro_bruto ?? 0) < 0 ? "negative" : undefined}>{valorMonetario(totais.lucro_bruto)}</dd></div>
        <div><dt>Margem bruta</dt><dd>{margemVenda(totais.margem_pct)}</dd></div>
      </dl>
      {totais.custo_total === null ? <p className="section-help">Há vendas confirmadas sem custo registrado para este filtro.</p> : null}
    </section>
  );
}

export default async function RelatorioVendasPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parametros = await searchParams;
  const { filtros, erro } = lerFiltrosVendas(parametros);
  const numeroPagina = Number(parametros.pagina);
  const pagina = Number.isInteger(numeroPagina) && numeroPagina > 0 && numeroPagina <= 999999 ? numeroPagina : 1;

  const supabase = await createClient();
  const { data: sessao } = await supabase.auth.getClaims();
  if (!sessao?.claims) redirect(`/login?next=${encodeURIComponent(caminho)}`);
  const email = typeof sessao.claims.email === "string" ? sessao.claims.email : undefined;
  const { data: perfil, error: erroPerfil } = await supabase.from("usuarios_app")
    .select("id").eq("id_usuario_auth", sessao.claims.sub).eq("ativo", true).maybeSingle();

  const [brassagens, formatos, consulta] = perfil ? await Promise.all([
    supabase.from("brassagens").select("id,numero_brassagem").order("criado_em", { ascending: false }),
    supabase.from("formatos_venda").select("id,nome,ativo").order("nome"),
    erro ? { data: null, error: null } : supabase.rpc("relatorio_vendas", argumentosRelatorio(filtros, (pagina - 1) * limite, limite)),
  ]) : [null, null, null];
  const relatorio = consulta?.data as RelatorioVendas | null | undefined;
  const paginas = Math.max(1, Math.ceil((relatorio?.totais.registros ?? 0) / limite));

  return (
    <AppShell active="vendas" userEmail={email} contextLabel="Vendas" contextCurrent="Relatório">
      <main className="page-shell sale-formats sale-report">
        <div className="page-content">
          <header className="page-header">
            <div><h1>Relatório de vendas</h1><p className="intro">Acompanhe faturamento, custos e margem por período, brassagem e formato.</p></div>
            <div className="page-header-actions">
              <Link className="button secondary" href="/vendas">Voltar às vendas</Link>
              {relatorio?.totais.registros ? <a className="button primary" href={urlRelatorio(`${caminho}/exportar`, filtros)}><Icon name="download" /> Exportar CSV</a> : null}
            </div>
          </header>
          {erroPerfil ? <p className="form-message error" role="alert">Não foi possível verificar seu perfil.</p> : null}
          {!erroPerfil && !perfil ? <p className="form-message error" role="alert">Seu usuário precisa de um perfil ativo para consultar as vendas.</p> : null}
          {perfil ? (
            <section className="panel-card">
              <div className="section-header"><div><h2>Filtros</h2></div></div>
              <form className="form-grid sale-report-filters" method="get" action={caminho}>
                <label className="form-field"><span>Data inicial</span><input type="date" name="inicio" defaultValue={filtros.inicio} /></label>
                <label className="form-field"><span>Data final</span><input type="date" name="fim" defaultValue={filtros.fim} /></label>
                <label className="form-field"><span>Brassagem</span><select name="brassagem" defaultValue={filtros.brassagem}>
                  <option value="">Todas</option>
                  {(brassagens?.data ?? []).map((item) => <option key={item.id} value={item.id}>{item.numero_brassagem}</option>)}
                </select></label>
                <label className="form-field"><span>Formato</span><select name="formato" defaultValue={filtros.formato}>
                  <option value="">Todos</option>
                  {(formatos?.data ?? []).map((item) => <option key={item.id} value={item.id}>{item.nome}{item.ativo ? "" : " (inativo)"}</option>)}
                </select></label>
                <div className="form-actions form-field-wide">
                  <button className="button primary" type="submit">Aplicar filtros</button>
                  <Link className="button secondary" href={caminho}>Limpar</Link>
                </div>
              </form>
              {erro ? <p className="form-message error" role="alert">{erro}</p> : null}
              {brassagens?.error || formatos?.error ? <p className="form-message error" role="alert">Não foi possível carregar todas as opções de filtro.</p> : null}
            </section>
          ) : null}
          {consulta?.error ? <p className="form-message error" role="alert">Não foi possível carregar o relatório.</p> : null}
          {relatorio ? (
            <>
              <Indicadores totais={relatorio.totais} />
              <section className="panel-card" id="resultado-vendas">
                <div className="section-header">
                  <div><h2>Vendas no período</h2><p>{relatorio.totais.vendas_canceladas} cancelada(s) no histórico deste filtro.</p></div>
                </div>
                {relatorio.linhas.length ? (
                  <div className="table-wrap sale-report-table" role="region" aria-label="Listagem de vendas" tabIndex={0}>
                    <table>
                      <thead><tr>
                        <th scope="col">Venda</th><th scope="col">Brassagem</th><th scope="col">Formato</th>
                        <th scope="col">Volume</th><th scope="col">Valor</th><th scope="col">Custo</th>
                        <th scope="col">Lucro bruto</th><th scope="col">Margem</th><th scope="col">Status</th>
                      </tr></thead>
                      <tbody>{relatorio.linhas.map((linha) => (
                        <tr key={linha.id_linha}>
                          <td><Link href={`/vendas/${linha.id_venda}`}><strong>{linha.id_venda.slice(0, 8).toUpperCase()}</strong></Link><span>{dataVenda(linha.data_venda)}</span></td>
                          <td>{linha.numero_brassagem}</td>
                          <td><strong>{linha.nome_formato}</strong><span>{linha.quantidade} un.</span></td>
                          <td>{litros(linha.volume_ml)}</td>
                          <td>{moeda(linha.faturamento)}</td>
                          <td>{valorMonetario(linha.custo_total)}</td>
                          <td>{valorMonetario(linha.lucro_bruto)}</td>
                          <td>{margemVenda(linha.margem_pct)}</td>
                          <td><span className={`table-pill ${linha.status === "cancelada" ? "inativo" : "ok"}`}>{statusVenda(linha.status)}</span></td>
                        </tr>
                      ))}</tbody>
                    </table>
                  </div>
                ) : <p className="section-help">{pagina > 1 ? "Nenhum registro nesta página." : "Nenhuma venda para os filtros selecionados."}</p>}
                {pagina > 1 || pagina < paginas ? (
                  <nav className="sale-pagination" aria-label="Páginas do relatório">
                    {pagina > 1 ? <Link className="button secondary" href={`${urlRelatorio(caminho, filtros, Math.min(pagina - 1, paginas))}#resultado-vendas`}><Icon name="arrowLeft" /> Anterior</Link> : null}
                    <span>Página {pagina}</span>
                    {pagina < paginas ? <Link className="button secondary" href={`${urlRelatorio(caminho, filtros, pagina + 1)}#resultado-vendas`}>Próxima <Icon name="arrowRight" /></Link> : null}
                  </nav>
                ) : null}
              </section>
            </>
          ) : null}
        </div>
      </main>
    </AppShell>
  );
}
