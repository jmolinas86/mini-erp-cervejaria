-- Fase 5 do modulo de notas de entrada.
-- Preserva a compra original e cria movimentos inversos para estornar uma
-- nota confirmada com rastreabilidade e sem permitir saldo negativo.

alter table public.notas_entrada
  add column revertida_por uuid references public.usuarios_app(id) on delete set null,
  add column revertida_em timestamptz;

create index idx_notas_entrada_revertida_por
  on public.notas_entrada (revertida_por);

alter table public.notas_entrada
  add constraint chk_notas_entrada_reversao
  check (
    status <> 'revertida'
    or (
      revertida_em is not null
      and cancelada_em is not null
      and nullif(btrim(motivo_cancelamento), '') is not null
    )
  );

alter table public.itens_notas_entrada
  add column id_movimentacao_reversao uuid unique
    references public.movimentacoes_estoque(id) on delete set null;

create index idx_itens_notas_entrada_id_movimentacao_reversao
  on public.itens_notas_entrada (id_movimentacao_reversao);

create unique index uq_movimentacoes_estoque_reversao_item_nota
  on public.movimentacoes_estoque (id_origem)
  where tabela_origem = 'reversao_nota_entrada' and id_origem is not null;

create or replace function public.reverter_nota_entrada(
  p_id_nota uuid,
  p_motivo text,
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
  v_usuario uuid;
  v_motivo text;
  v_saldo numeric;
  v_id_movimentacao uuid;
  v_total_revertido integer := 0;
  v_custo_referencia numeric;
  v_item record;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'É necessário estar autenticado para estornar a nota.';
  end if;

  v_motivo := btrim(coalesce(p_motivo, ''));
  if length(v_motivo) < 10 or length(v_motivo) > 500 then
    raise exception using errcode = '22023', message = 'Informe um motivo entre 10 e 500 caracteres.';
  end if;

  select n.*
    into v_nota
    from public.notas_entrada n
   where n.id = p_id_nota
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Nota de entrada não encontrada.';
  end if;

  if v_nota.status = 'revertida' then
    select count(*)
      into v_total_revertido
      from public.itens_notas_entrada i
     where i.id_nota_entrada = p_id_nota
       and i.id_movimentacao_reversao is not null;

    return jsonb_build_object(
      'status', 'ja_revertida',
      'movimentacoes_criadas', v_total_revertido
    );
  end if;

  if v_nota.status <> 'confirmada' then
    raise exception using errcode = '22023', message = 'Somente uma nota confirmada pode ser estornada.';
  end if;

  if exists (
    select 1
      from public.itens_notas_entrada i
     where i.id_nota_entrada = p_id_nota
       and not i.ignorado
       and (
         i.id_item is null
         or i.id_lote is null
         or i.id_movimentacao_estoque is null
         or i.quantidade_convertida is null
         or i.quantidade_convertida <= 0
       )
  ) then
    raise exception using errcode = '22023', message = 'A nota não possui rastreabilidade completa para o estorno.';
  end if;

  if exists (
    select 1
      from public.itens_notas_entrada i
     where i.id_nota_entrada = p_id_nota
       and i.id_movimentacao_reversao is not null
  ) then
    raise exception using errcode = '23505', message = 'A nota já possui movimentação de estorno.';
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
      i.id_lote,
      i.quantidade_convertida,
      i.custo_unitario_convertido,
      item.codigo_item,
      item.codigo_grupo,
      item.nome as nome_item,
      lote.codigo_lote
    from public.itens_notas_entrada i
    join public.itens item on item.id = i.id_item
    join public.lotes_itens lote on lote.id = i.id_lote
    where i.id_nota_entrada = p_id_nota
      and not i.ignorado
    order by i.numero_item
    for update of i, lote
  loop
    select coalesce(sum(
      case
        when me.tipo_movimentacao in ('compra', 'entrada_manual', 'ajuste_entrada') then me.quantidade
        when me.tipo_movimentacao in ('saida_manual', 'ajuste_saida', 'consumo_brassagem', 'perda') then -me.quantidade
        else 0
      end
    ), 0)
      into v_saldo
      from public.movimentacoes_estoque me
     where me.id_lote = v_linha.id_lote;

    if v_saldo < v_linha.quantidade_convertida then
      raise exception using
        errcode = '22023',
        message = format(
          'O lote %s do item %s possui saldo %s, menor que a entrada original de %s. Reponha ou ajuste o saldo antes do estorno.',
          v_linha.codigo_lote,
          v_linha.nome_item,
          v_saldo,
          v_linha.quantidade_convertida
        );
    end if;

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
      v_linha.id_lote,
      'ajuste_saida',
      v_linha.quantidade_convertida,
      v_linha.custo_unitario_convertido,
      now(),
      'reversao_nota_entrada',
      v_linha.id,
      format(
        'Estorno da NF %s, série %s. Motivo: %s',
        coalesce(v_nota.numero_documento, '—'),
        coalesce(v_nota.serie_documento, '—'),
        v_motivo
      ),
      v_usuario
    )
    returning id into v_id_movimentacao;

    update public.itens_notas_entrada
       set id_movimentacao_reversao = v_id_movimentacao
     where id = v_linha.id;

    v_total_revertido := v_total_revertido + 1;
  end loop;

  update public.notas_entrada
     set status = 'revertida',
         revertida_por = v_usuario,
         revertida_em = now(),
         cancelada_em = now(),
         motivo_cancelamento = v_motivo
   where id = p_id_nota
     and status = 'confirmada';

  if not found then
    raise exception using errcode = '40001', message = 'A nota mudou durante o estorno. Tente novamente.';
  end if;

  for v_item in
    select distinct i.id_item
      from public.itens_notas_entrada i
     where i.id_nota_entrada = p_id_nota
       and i.id_item is not null
  loop
    select me.custo_unitario
      into v_custo_referencia
      from public.movimentacoes_estoque me
     where me.id_item = v_item.id_item
       and me.tipo_movimentacao in ('compra', 'entrada_manual', 'ajuste_entrada')
       and me.custo_unitario is not null
       and not exists (
         select 1
           from public.itens_notas_entrada i
          where i.id_movimentacao_estoque = me.id
            and i.id_movimentacao_reversao is not null
       )
     order by me.ocorrido_em desc, me.criado_em desc
     limit 1;

    update public.itens
       set custo_referencia = v_custo_referencia
     where id = v_item.id_item;
  end loop;

  return jsonb_build_object(
    'status', 'revertida',
    'movimentacoes_criadas', v_total_revertido
  );
end;
$$;

revoke all on function public.reverter_nota_entrada(uuid, text, uuid) from public, anon;
grant execute on function public.reverter_nota_entrada(uuid, text, uuid) to authenticated;

comment on function public.reverter_nota_entrada(uuid, text, uuid) is
  'Estorna uma nota confirmada em uma única transação, preservando os movimentos originais e evitando saldo negativo.';

comment on column public.itens_notas_entrada.id_movimentacao_reversao is
  'Movimento inverso criado no estorno da entrada desta linha.';

comment on index public.uq_movimentacoes_estoque_reversao_item_nota is
  'Impede mais de um movimento de estorno para a mesma linha de nota.';
