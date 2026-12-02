import { createClient } from "@/lib/supabase/server";
import { argumentosRelatorio, exportarVendasCsv, lerFiltrosVendas, type RelatorioVendas } from "@/lib/vendas-relatorio";

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  const supabase = await createClient();
  const { data: sessao } = await supabase.auth.getClaims();
  if (!sessao?.claims) return new Response("Faça login para exportar o relatório.", { status: 401, headers });

  const { data: perfil, error: erroPerfil } = await supabase.from("usuarios_app")
    .select("id").eq("id_usuario_auth", sessao.claims.sub).eq("ativo", true).maybeSingle();
  if (erroPerfil) return new Response("Não foi possível verificar seu perfil.", { status: 500, headers });
  if (!perfil) return new Response("Seu usuário precisa de um perfil ativo.", { status: 403, headers });

  const { filtros, erro } = lerFiltrosVendas(new URL(request.url).searchParams);
  if (erro) return new Response(erro, { status: 400, headers });
  const { data, error } = await supabase.rpc("relatorio_vendas", argumentosRelatorio(filtros, 0, null));
  if (error || !data) return new Response("Não foi possível exportar o relatório.", { status: 500, headers });

  return new Response(exportarVendasCsv((data as RelatorioVendas).linhas), {
    headers: {
      ...headers,
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="hopflow-vendas.csv"',
      "X-Content-Type-Options": "nosniff",
    },
  });
}
