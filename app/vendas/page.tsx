import { Icon } from "@/components/icon";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { createClient } from "@/lib/supabase/server";
import { CancelamentoVenda, NovaVenda } from "./formularios";
import { litros, moeda } from "./modelo";

type Linha = {
  id: string;
  nome_formato: string;
  volume_unitario_ml: number;
  quantidade: number;
  preco_unitario: number;
  custo_cerveja: number | null;
  custo_componentes: number | null;
  brassagens: { numero_brassagem: string } | null;
};

type Venda = {
  id: string;
  data_venda: string;
  nome_cliente: string | null;
  status: "confirmada" | "cancelada";
  motivo_cancelamento: string | null;
  itens_venda: Linha[];
};

const porPagina = 20;
const formatoData = new Intl.DateTimeFormat("pt-BR", { timeZone: "UTC" });

function RegistroVenda({ venda, pagina }: { venda: Venda; pagina: number }) {
  const cancelada = venda.status === "cancelada";
  return (
    <li className="sale-component" id={`venda-${venda.id}`}>
      <div className="sale-item-heading">
        <div>
          <strong>Venda {venda.id.slice(0, 8).toUpperCase()}</strong>
          <small>{formatoData.format(new Date(`${venda.data_venda}T00:00:00Z`))}{venda.nome_cliente ? ` · ${venda.nome_cliente}` : ""}</small>
        </div>
        <span className={`table-pill ${cancelada ? "inativo" : "ok"}`}>{cancelada ? "Cancelada" : "Confirmada"}</span>
      </div>
      {venda.itens_venda.map((linha) => {
        const custo = linha.custo_cerveja === null || linha.custo_componentes === null
          ? null : Number(linha.custo_cerveja) + Number(linha.custo_componentes);
        return (
          <div key={linha.id} className="sale-history-line">
            <div>
              <strong>{linha.quantidade} × {linha.nome_formato}</strong>
              <small>{linha.brassagens?.numero_brassagem ?? "Brassagem"} · {litros(linha.quantidade * linha.volume_unitario_ml)}</small>
            </div>
            <div>
              <strong>{moeda(linha.quantidade * linha.preco_unitario)}</strong>
              {custo === null ? null : <small>Custo {moeda(custo)}</small>}
            </div>
          </div>
        );
      })}
      <Link className="sale-detail-link" href={`/vendas/${venda.id}`}>Ver detalhes da venda <Icon name="arrowRight" /></Link>
      {cancelada ? <p className="section-help">Motivo do cancelamento · {venda.motivo_cancelamento ?? "Não informado"}</p> : <CancelamentoVenda id={venda.id} pagina={pagina} />}
    </li>
  );
}

export default async function VendasPage({ searchParams }: {
  searchParams: Promise<{ pagina?: string; confirmada?: string; cancelada?: string }>;
}) {
  const params = await searchParams;
  const numeroPagina = Number(params.pagina);
  const pagina = Number.isInteger(numeroPagina) && numeroPagina > 0 && numeroPagina <= 999999 ? numeroPagina : 1;
  const inicio = (pagina - 1) * porPagina;
  const hoje = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" }).format(new Date());

  const supabase = await createClient();
  const { data: sessao } = await supabase.auth.getClaims();
  if (!sessao?.claims) redirect("/login?next=%2Fvendas");
  const email = typeof sessao.claims.email === "string" ? sessao.claims.email : undefined;

  const [{ data: perfil, error: erroPerfil }, brassagens, formatos, historico] = await Promise.all([
    supabase.from("usuarios_app").select("id").eq("id_usuario_auth", sessao.claims.sub).eq("ativo", true).maybeSingle(),
    supabase.from("brassagens").select("id,numero_brassagem,volume_final_litros,versoes_receitas(receitas(nome))")
      .eq("status", "finalizada").gt("volume_final_litros", 0).order("finalizada_em", { ascending: false }),
    supabase.from("formatos_venda").select("id,nome,volume_ml").eq("ativo", true).order("nome"),
    supabase.from("vendas")
      .select("id,data_venda,nome_cliente,status,motivo_cancelamento,itens_venda(id,nome_formato,volume_unitario_ml,quantidade,preco_unitario,custo_cerveja,custo_componentes,brassagens(numero_brassagem))", { count: "exact" })
      .in("status", ["confirmada", "cancelada"]).order("data_venda", { ascending: false })
      .order("criado_em", { ascending: false }).order("id").range(inicio, inicio + porPagina - 1),
  ]);
  const lotes = (brassagens.data ?? []) as unknown as {
    id: string; numero_brassagem: string; volume_final_litros: number;
    versoes_receitas: { receitas: { nome: string } | null } | null;
  }[];
  const vendas = (historico.data ?? []) as unknown as Venda[];
  const parcelas = formatos.data ?? [];
  const paginas = Math.ceil((historico.count ?? 0) / porPagina);

  return (
    <AppShell active="vendas" userEmail={email} contextLabel="Vendas" contextCurrent="Lançamentos">
      <main className="page-shell sale-formats">
        <div className="page-content">
          <header className="page-header">
            <div>
              <h1>Vendas</h1>
              <p className="intro">Registre vendas por brassagem e acompanhe as baixas de volume e embalagens.</p>
            </div>
            <div className="page-header-actions">
              <Link className="button secondary" href="/cadastros/formatos-venda"><Icon name="settings" /> Formatos de venda</Link>
              <Link className="button secondary" href="/vendas/relatorio"><Icon name="chart" /> Painel e relatórios</Link>
            </div>
          </header>
          {erroPerfil ? <p className="form-message error" role="alert">Não foi possível verificar seu perfil.</p> : null}
          {!erroPerfil && !perfil ? <p className="form-message error" role="alert">Seu usuário precisa de um perfil ativo para acessar as vendas.</p> : null}
          {perfil && (brassagens.error || formatos.error) ? <p className="form-message error" role="alert">Não foi possível carregar as brassagens ou os formatos.</p> : null}
          {perfil && !brassagens.error && !formatos.error ? (
            <NovaVenda
              key={params.confirmada ?? "nova"}
              hoje={hoje}
              brassagens={lotes.map((lote) => ({
                id: lote.id,
                nome: [lote.numero_brassagem, lote.versoes_receitas?.receitas?.nome, `${litros(lote.volume_final_litros * 1000)} produzidos`].filter(Boolean).join(" · "),
              }))}
              formatos={parcelas.map((formato) => ({ id: formato.id, nome: `${formato.nome} · ${litros(formato.volume_ml)}` }))}
            />
          ) : null}
          {perfil ? (
            <section className="panel-card" id="historico-vendas">
              <div className="section-header"><div><h2>Histórico de vendas</h2></div></div>
              {params.confirmada ? <p className="form-message success" role="status">Venda confirmada. Os saldos foram atualizados.</p> : null}
              {params.cancelada ? <p className="form-message success" role="status">Venda cancelada e estornada.</p> : null}
              {historico.error ? <p className="form-message error" role="alert">Não foi possível carregar o histórico.</p> : null}
              {!historico.error && vendas.length === 0 ? <p className="section-help">{pagina > 1 ? "Nenhuma venda nesta página." : "Nenhuma venda registrada."}</p> : null}
              {vendas.length ? (
                <ul className="sale-component-list">
                  {vendas.map((venda) => <RegistroVenda venda={venda} pagina={pagina} key={venda.id} />)}
                </ul>
              ) : null}
              {pagina > 1 || pagina < paginas ? (
                <nav className="sale-pagination" aria-label="Páginas do histórico">
                  {pagina > 1 ? <Link className="button secondary" href={`/vendas?pagina=${pagina - 1}#historico-vendas`}><Icon name="arrowLeft" /> Anterior</Link> : null}
                  <span>Página {pagina}</span>
                  {pagina < paginas ? <Link className="button secondary" href={`/vendas?pagina=${pagina + 1}#historico-vendas`}>Próxima <Icon name="arrowRight" /></Link> : null}
                </nav>
              ) : null}
            </section>
          ) : null}
        </div>
      </main>
    </AppShell>
  );
}
