-- Fase 4 do modulo de notas de entrada.
-- Confirma uma nota conferida em uma unica transacao, criando um lote e uma
-- movimentacao de compra para cada linha nao ignorada.

create unique index uq_movimentacoes_estoque_origem_item_nota
  on public.movimentacoes_estoque (id_origem)
  where tabela_origem = 'nota_entrada' and id_origem is not null;

create or replace function public.confirmar_nota_entrada(
  p_id_nota uuid,
  p_lotes jsonb,
  p_usuario uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_nota public.notas_entrada%rowtype;
  v_linha record;
  v_configuracao jsonb;
  v_codigo_lote text;
  v_validade date;
  v_id_lote uuid;
  v_id_movimentacao uuid;
  v_usuario uuid;
  v_total_esperado integer;
  v_total_informado integer;
  v_total_distinto integer;
  v_total_criado integer := 0;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'É necessário estar autenticado para confirmar a nota.';
  end if;

  select n.*
    into v_nota
    from public.notas_entrada n
   where n.id = p_id_nota
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Nota de entrada não encontrada.';
  end if;

  if v_nota.status = 'confirmada' then
    select count(*)
      into v_total_criado
      from public.itens_notas_entrada i
     where i.id_nota_entrada = p_id_nota
       and i.id_movimentacao_estoque is not null;

    return jsonb_build_object(
      'status', 'ja_confirmada',
      'lotes_criados', v_total_criado
    );
  end if;

  if v_nota.status <> 'em_conferencia' then
    raise exception using errcode = '22023', message = 'A nota não está disponível para confirmação.';
  end if;

  if v_nota.id_fornecedor is null then
    raise exception using errcode = '22023', message = 'Vincule o fornecedor antes de confirmar a nota.';
  end if;

  if exists (
    select 1
      from public.itens_notas_entrada i
     where i.id_nota_entrada = p_id_nota
       and not i.ignorado
       and (
         i.id_item is null
         or i.codigo_unidade_destino is null
         or i.quantidade_convertida is null
         or i.quantidade_convertida <= 0
         or i.custo_unitario_convertido is null
         or i.custo_unitario_convertido < 0
       )
  ) then
    raise exception using errcode = '22023', message = 'Existem itens sem vínculo ou conversão válida.';
  end if;

  if exists (
    select 1
      from public.itens_notas_entrada i
     where i.id_nota_entrada = p_id_nota
       and (i.id_lote is not null or i.id_movimentacao_estoque is not null)
  ) then
    raise exception using errcode = '23505', message = 'A nota já possui lote ou movimentação vinculada.';
  end if;

  if p_lotes is null or jsonb_typeof(p_lotes) <> 'array' then
    raise exception using errcode = '22023', message = 'Informe os lotes da nota em uma lista válida.';
  end if;

  select count(*)
    into v_total_esperado
    from public.itens_notas_entrada i
   where i.id_nota_entrada = p_id_nota
     and not i.ignorado;

  select count(*), count(distinct lote.valor ->> 'id_item_nota')
    into v_total_informado, v_total_distinto
    from jsonb_array_elements(p_lotes) as lote(valor);

  if v_total_informado <> v_total_esperado or v_total_distinto <> v_total_esperado then
    raise exception using errcode = '22023', message = 'Informe exatamente um lote para cada item que entrará no estoque.';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_lotes) as lote(valor)
     where coalesce(lote.valor ->> 'id_item_nota', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        or not exists (
          select 1
            from public.itens_notas_entrada i
           where i.id::text = lote.valor ->> 'id_item_nota'
             and i.id_nota_entrada = p_id_nota
             and not i.ignorado
        )
  ) then
    raise exception using errcode = '22023', message = 'A lista contém um item que não pertence a esta nota.';
  end if;

  select u.id
    into v_usuario
    from public.usuarios_app u
   where u.id = p_usuario
     and u.id_usuario_auth = (select auth.uid())
     and u.ativo
   limit 1;

  if v_usuario is null then
    select u.id
      into v_usuario
      from public.usuarios_app u
     where u.id_usuario_auth = (select auth.uid())
       and u.ativo
     limit 1;
  end if;

  for v_linha in
    select
      i.id,
      i.numero_item,
      i.id_item,
      i.quantidade_convertida,
      i.custo_unitario_convertido,
      item.codigo_item,
      item.codigo_grupo,
      item.nome as nome_item
    from public.itens_notas_entrada i
    join public.itens item on item.id = i.id_item
    where i.id_nota_entrada = p_id_nota
      and not i.ignorado
    order by i.numero_item
    for update of i
  loop
    select lote.valor
      into v_configuracao
      from jsonb_array_elements(p_lotes) as lote(valor)
     where lote.valor ->> 'id_item_nota' = v_linha.id::text;

    v_codigo_lote := btrim(coalesce(v_configuracao ->> 'codigo_lote', ''));
    if v_codigo_lote = '' or length(v_codigo_lote) > 80 then
      raise exception using errcode = '22023', message = format('Informe um código de lote válido para o item %s.', v_linha.nome_item);
    end if;

    if nullif(btrim(coalesce(v_configuracao ->> 'validade', '')), '') is null then
      v_validade := null;
    else
      if (v_configuracao ->> 'validade') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception using errcode = '22023', message = format('A validade do item %s é inválida.', v_linha.nome_item);
      end if;
      begin
        v_validade := (v_configuracao ->> 'validade')::date;
      exception when others then
        raise exception using errcode = '22023', message = format('A validade do item %s é inválida.', v_linha.nome_item);
      end;
      if to_char(v_validade, 'YYYY-MM-DD') <> v_configuracao ->> 'validade' then
        raise exception using errcode = '22023', message = format('A validade do item %s é inválida.', v_linha.nome_item);
      end if;
    end if;

    if exists (
      select 1
        from public.lotes_itens l
       where l.id_item = v_linha.id_item
         and lower(l.codigo_lote) = lower(v_codigo_lote)
    ) then
      raise exception using errcode = '23505', message = format('O lote %s já existe para o item %s.', v_codigo_lote, v_linha.nome_item);
    end if;

    insert into public.lotes_itens (
      id_item,
      codigo_item,
      codigo_grupo,
      id_fornecedor,
      codigo_lote,
      validade,
      custo_unitario,
      recebido_em,
      observacoes
    ) values (
      v_linha.id_item,
      v_linha.codigo_item,
      v_linha.codigo_grupo,
      v_nota.id_fornecedor,
      v_codigo_lote,
      v_validade,
      v_linha.custo_unitario_convertido,
      coalesce(v_nota.emitida_em::date, current_date),
      format('Entrada pela NF %s, série %s.', coalesce(v_nota.numero_documento, '—'), coalesce(v_nota.serie_documento, '—'))
    )
    returning id into v_id_lote;

    insert into public.movimentacoes_estoque (
      id_item,
      codigo_item,
      codigo_grupo,
      id_lote,
      tipo_movimentacao,
      quantidade,
      custo_unitario,
      ocorrido_em,
      tabela_origem,
      id_origem,
      observacoes,
      criado_por
    ) values (
      v_linha.id_item,
      v_linha.codigo_item,
      v_linha.codigo_grupo,
      v_id_lote,
      'compra',
      v_linha.quantidade_convertida,
      v_linha.custo_unitario_convertido,
      coalesce(v_nota.emitida_em, now()),
      'nota_entrada',
      v_linha.id,
      format('Compra confirmada pela NF %s.', coalesce(v_nota.numero_documento, '—')),
      v_usuario
    )
    returning id into v_id_movimentacao;

    update public.itens_notas_entrada
       set id_lote = v_id_lote,
           id_movimentacao_estoque = v_id_movimentacao
     where id = v_linha.id;

    v_total_criado := v_total_criado + 1;
  end loop;

  update public.itens item
     set custo_referencia = custo.custo_medio
    from (
      select
        i.id_item,
        sum(i.valor_liquido) / nullif(sum(i.quantidade_convertida), 0) as custo_medio
      from public.itens_notas_entrada i
      where i.id_nota_entrada = p_id_nota
        and not i.ignorado
      group by i.id_item
    ) custo
   where item.id = custo.id_item;

  update public.notas_entrada
     set status = 'confirmada',
         confirmado_por = v_usuario,
         confirmado_em = now()
   where id = p_id_nota
     and status = 'em_conferencia';

  if not found then
    raise exception using errcode = '40001', message = 'A nota mudou durante a confirmação. Tente novamente.';
  end if;

  return jsonb_build_object(
    'status', 'confirmada',
    'lotes_criados', v_total_criado
  );
end;
$$;

revoke all on function public.confirmar_nota_entrada(uuid, jsonb, uuid) from public, anon;
grant execute on function public.confirmar_nota_entrada(uuid, jsonb, uuid) to authenticated;

comment on function public.confirmar_nota_entrada(uuid, jsonb, uuid) is
  'Confirma uma nota conferida de forma atomica e idempotente, criando lotes e movimentos de compra.';

comment on index public.uq_movimentacoes_estoque_origem_item_nota is
  'Impede mais de uma movimentacao para a mesma linha de nota de entrada.';
