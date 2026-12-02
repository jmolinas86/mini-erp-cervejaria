create function public.relatorio_vendas(
  p_inicio date default null,
  p_fim date default null,
  p_brassagem uuid default null,
  p_formato uuid default null,
  p_offset integer default 0,
  p_limite integer default 25,
  p_id_venda uuid default null
)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with linhas as materialized (
    select
      v.id as id_venda,
      iv.id as id_linha,
      v.data_venda,
      v.criado_em,
      v.nome_cliente,
      v.status,
      v.motivo_cancelamento,
      iv.id_brassagem,
      b.numero_brassagem,
      iv.nome_formato,
      iv.quantidade,
      iv.volume_unitario_ml::bigint * iv.quantidade as volume_ml,
      iv.preco_unitario,
      iv.preco_unitario * iv.quantidade as faturamento,
      iv.custo_cerveja,
      iv.custo_componentes,
      iv.custo_cerveja + iv.custo_componentes as custo_total
    from public.vendas v
    join public.itens_venda iv on iv.id_venda = v.id
    join public.brassagens b on b.id = iv.id_brassagem
    where v.status in ('confirmada', 'cancelada')
      and (p_inicio is null or v.data_venda >= p_inicio)
      and (p_fim is null or v.data_venda <= p_fim)
      and (p_brassagem is null or iv.id_brassagem = p_brassagem)
      and (p_formato is null or iv.id_formato_venda = p_formato)
      and (p_id_venda is null or v.id = p_id_venda)
  ), totais as (
    select
      count(distinct id_venda) filter (where status = 'confirmada') as vendas_confirmadas,
      count(distinct id_venda) filter (where status = 'cancelada') as vendas_canceladas,
      count(*) as registros,
      coalesce(sum(faturamento) filter (where status = 'confirmada'), 0) as faturamento,
      coalesce(sum(volume_ml) filter (where status = 'confirmada'), 0) as volume_ml,
      case when count(*) filter (where status = 'confirmada' and custo_total is null) = 0
        then coalesce(sum(custo_total) filter (where status = 'confirmada'), 0)
      end as custo_total
    from linhas
  ), pagina as (
    select linhas.*,
      faturamento - custo_total as lucro_bruto,
      round((faturamento - custo_total) * 100 / nullif(faturamento, 0), 2) as margem_pct
    from linhas
    order by data_venda desc, criado_em desc, id_venda desc, id_linha
    limit p_limite offset p_offset
  )
  select jsonb_build_object(
    'totais', to_jsonb(totais) || jsonb_build_object(
      'lucro_bruto', totais.faturamento - totais.custo_total,
      'margem_pct', round((totais.faturamento - totais.custo_total) * 100 / nullif(totais.faturamento, 0), 2)
    ),
    'linhas', coalesce((
      select jsonb_agg(to_jsonb(pagina) - 'criado_em'
        order by pagina.data_venda desc, pagina.criado_em desc, pagina.id_venda desc, pagina.id_linha)
      from pagina
    ), '[]'::jsonb)
  )
  from totais;
$$;

revoke execute on function public.relatorio_vendas(date, date, uuid, uuid, integer, integer, uuid)
  from public, anon, authenticated;
grant execute on function public.relatorio_vendas(date, date, uuid, uuid, integer, integer, uuid)
  to authenticated;
