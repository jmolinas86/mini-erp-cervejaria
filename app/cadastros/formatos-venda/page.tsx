import { Icon } from "@/components/icon";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { SearchableSelect } from "@/components/searchable-select";
import { createClient } from "@/lib/supabase/server";
import { alternarFormato, desvincularComponente, salvarComponente, salvarFormato } from "./actions";

const caminho = "/cadastros/formatos-venda";
const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

type Formato = { id: string; nome: string; volume_ml: number; ativo: boolean };
type Embalagem = { id: string; nome: string; codigo_item: string; codigo_unidade: string };
type Componente = {
  id_item: string;
  codigo_unidade: string;
  quantidade: number | string;
  itens: { nome: string; codigo_item: string; tipo: string; ativo: boolean } | null;
};

function volumeFormatado(volume: number) {
  return volume < 1000 ? `${decimal.format(volume)} mL` : `${decimal.format(volume / 1000)} L`;
}

function CamposComponente({ formato, item }: { formato: string; item?: string }) {
  return <>
    <input type="hidden" name="id_formato_venda" value={formato} />
    {item ? <input type="hidden" name="id_item" value={item} /> : null}
  </>;
}

export default async function FormatosVendaPage({
  searchParams,
}: {
  searchParams: Promise<{ formato?: string; novo?: string; mensagem?: string; erro?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const { data: sessao } = await supabase.auth.getClaims();
  if (!sessao?.claims) redirect(`/login?next=${encodeURIComponent(caminho)}`);
  const email = typeof sessao.claims.email === "string" ? sessao.claims.email : undefined;

  const [{ data: perfil }, { data: dadosFormatos, error: erroFormatos }] = await Promise.all([
    supabase.from("usuarios_app").select("id").eq("id_usuario_auth", sessao.claims.sub).eq("ativo", true).maybeSingle(),
    supabase.from("formatos_venda").select("id,nome,volume_ml,ativo").order("ativo", { ascending: false }).order("nome"),
  ]);
  const formatos = (dadosFormatos ?? []) as Formato[];
  const formato = params.novo === "1" ? undefined : formatos.find((item) => item.id === params.formato);
  const criar = params.novo === "1" || formatos.length === 0;
  const podeGerenciar = Boolean(perfil) && !erroFormatos;

  const [consultaComponentes, consultaEmbalagens] = formato && podeGerenciar
    ? await Promise.all([
      supabase.from("componentes_formatos_venda")
        .select("id_item,codigo_unidade,quantidade,itens(nome,codigo_item,tipo,ativo)")
        .eq("id_formato_venda", formato.id),
      supabase.from("itens").select("id,nome,codigo_item,codigo_unidade").eq("tipo", "embalagem").eq("ativo", true).order("nome"),
    ])
    : [{ data: null, error: null }, { data: null, error: null }];

  const componentes = ((consultaComponentes.data ?? []) as unknown as Componente[])
    .sort((a, b) => (a.itens?.nome ?? "").localeCompare(b.itens?.nome ?? "", "pt-BR"));
  const vinculados = new Set(componentes.map((item) => item.id_item));
  const embalagens = (consultaEmbalagens.data ?? []) as Embalagem[];
  const opcoes = embalagens.filter((item) => !vinculados.has(item.id)).map((item) => ({
    value: item.id,
    label: `${item.codigo_item} · ${item.nome} (${item.codigo_unidade})`,
  }));

  return (
    <AppShell active="cadastros" userEmail={email} contextLabel="Cadastros" contextCurrent="Formatos de venda">
      <main className="page-shell sale-formats">
        <div className="page-content">
          <header className="page-header">
            <div>
              <h1>Formatos de venda</h1>
              <p className="intro">Defina o volume e os componentes usados em cada formato, como garrafa, tampa e rótulo.</p>
            </div>
            <div className="page-header-actions">
              <Link className="button secondary" href="/cadastros">Voltar aos cadastros</Link>
              {podeGerenciar && !criar ? <Link className="button primary" href={`${caminho}?novo=1#formato`}><Icon name="plus" /> Novo formato</Link> : null}
            </div>
          </header>

          {params.erro ? <p className="form-message error" role="alert">{params.erro}</p> : null}
          {params.mensagem ? <p className="form-message success" role="status">{params.mensagem}</p> : null}
          {erroFormatos ? <p className="form-message error">Não foi possível carregar os formatos de venda.</p> : null}
          {!perfil && !erroFormatos ? <p className="form-message error">Seu usuário precisa de um perfil ativo para gerenciar formatos de venda.</p> : null}
          {podeGerenciar && params.formato && !formato && !criar ? <p className="form-message error">Formato não encontrado.</p> : null}

          {podeGerenciar && (criar || formato) ? (
            <section className="panel-card" id="formato">
              <div className="section-header">
                <div><h2>{formato ? formato.nome : "Novo formato"}</h2></div>
                {formato ? <span className={`table-pill ${formato.ativo ? "ok" : "inativo"}`}>{formato.ativo ? "Ativo" : "Inativo"}</span> : null}
              </div>
              <form key={formato?.id ?? "novo"} className="form-grid" action={salvarFormato}>
                <input type="hidden" name="id_formato_venda" value={formato?.id ?? ""} />
                <label className="form-field">
                  <span>Nome do formato</span>
                  <input name="nome" required maxLength={100} placeholder="Ex. Garrafa 600 mL" defaultValue={formato?.nome} />
                </label>
                <label className="form-field">
                  <span>Volume por unidade (mL)</span>
                  <input name="volume_ml" type="number" inputMode="numeric" min={1} max={2147483647} step={1} required placeholder="600" defaultValue={formato?.volume_ml} />
                  <small>1 litro equivale a 1.000 mL.</small>
                </label>
                <div className="form-actions form-field-wide">
                  <button className="button primary" type="submit">{formato ? "Salvar alterações" : "Cadastrar formato"}</button>
                  {formatos.length ? <Link className="button secondary" href={caminho}>Voltar à lista</Link> : null}
                </div>
              </form>
              {formato ? (
                <form className="sale-format-status" action={alternarFormato}>
                  <CamposComponente formato={formato.id} />
                  <input type="hidden" name="ativo" value={String(!formato.ativo)} />
                  <button className="button secondary" type="submit">{formato.ativo ? "Inativar formato" : "Reativar formato"}</button>
                </form>
              ) : null}
            </section>
          ) : null}

          {formato && podeGerenciar ? (
            <section className="panel-card" id="componentes">
              <div className="section-header">
                <div><h2>Componentes por unidade vendida</h2><p>Vincule os itens de embalagem usados em uma unidade deste formato.</p></div>
              </div>
              {consultaComponentes.error || consultaEmbalagens.error ? (
                <p className="form-message error">Não foi possível carregar os componentes e embalagens.</p>
              ) : (
                <>
                  {componentes.length ? (
                    <ul className="sale-component-list">
                      {componentes.map((componente) => (
                        <li key={componente.id_item} className="sale-component">
                          <div>
                            <strong>{componente.itens?.nome ?? "Item indisponível"}</strong>
                            <small>{componente.itens?.codigo_item ?? "—"} · {decimal.format(Number(componente.quantidade))} {componente.codigo_unidade}</small>
                            {!componente.itens?.ativo || componente.itens.tipo !== "embalagem" ? <small>Item indisponível para novas vendas</small> : null}
                          </div>
                          <details>
                            <summary>Editar componente</summary>
                            <form className="form-grid sale-component-edit" action={salvarComponente}>
                              <CamposComponente formato={formato.id} item={componente.id_item} />
                              <input type="hidden" name="editar" value="1" />
                              <label className="form-field">
                                <span>Quantidade ({componente.codigo_unidade})</span>
                                <input name="quantidade" type="number" inputMode="decimal" min="0.001" max="999999999.999" step="0.001" required defaultValue={componente.quantidade} />
                              </label>
                              <button className="button secondary" type="submit">Salvar quantidade</button>
                            </form>
                            <form action={desvincularComponente}>
                              <CamposComponente formato={formato.id} item={componente.id_item} />
                              <button className="text-danger-button" type="submit">Desvincular componente</button>
                            </form>
                          </details>
                        </li>
                      ))}
                    </ul>
                  ) : <p className="section-help">Nenhum componente vinculado a este formato.</p>}

                  {opcoes.length ? (
                    <form className="form-grid" action={salvarComponente} key={`${formato.id}:${componentes.length}`}>
                      <CamposComponente formato={formato.id} />
                      <div className="form-field">
                        <label htmlFor="componente-venda">Item de embalagem</label>
                        <SearchableSelect id="componente-venda" name="id_item" options={opcoes} required placeholder="Selecione o item" />
                      </div>
                      <label className="form-field">
                        <span>Quantidade na unidade do item</span>
                        <input name="quantidade" type="number" inputMode="decimal" min="0.001" max="999999999.999" step="0.001" required defaultValue="1" />
                      </label>
                      <div className="form-actions form-field-wide">
                        <button className="button primary" type="submit">Vincular componente</button>
                      </div>
                    </form>
                  ) : (
                    <p className="section-help">
                      {embalagens.length ? "Todos os itens de embalagem ativos já estão vinculados. " : "Ainda não há itens de embalagem ativos. "}
                      <Link href="/cadastros/itens">Abrir cadastro de itens <Icon name="arrowRight" /></Link>
                    </p>
                  )}
                </>
              )}
            </section>
          ) : null}

          {podeGerenciar && formatos.length ? (
            <section className="panel-card">
              <div className="section-header"><div><h2>Formatos cadastrados</h2></div></div>
              <ul className="sale-format-list">
                {formatos.map((item) => (
                  <li key={item.id}>
                    <Link className="sale-format-link" href={`${caminho}?formato=${item.id}#formato`} aria-current={item.id === formato?.id ? "page" : undefined}>
                      <strong>{item.nome}</strong>
                      <span>{volumeFormatado(item.volume_ml)}</span>
                      <span className={`table-pill ${item.ativo ? "ok" : "inativo"}`}>{item.ativo ? "Ativo" : "Inativo"}</span>
                      <span aria-hidden="true"><Icon name="chevron" /></span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </main>
    </AppShell>
  );
}
