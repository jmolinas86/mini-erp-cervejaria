create schema vendas_privado;
revoke all on schema vendas_privado from public, anon, authenticated;
grant usage on schema vendas_privado to authenticated;

alter table public.vendas
  add column criado_por uuid references public.usuarios_app (id),
  add column confirmado_em timestamptz,
  add column cancelado_em timestamptz,
  add column motivo_cancelamento text,
  add column chave_previa text;

alter table public.itens_venda
  add column custo_cerveja numeric check (custo_cerveja >= 0),
  add column custo_componentes numeric check (custo_componentes >= 0);

create table public.componentes_itens_venda (
  id uuid primary key default gen_random_uuid(),
  id_item_venda uuid not null references public.itens_venda (id),
  id_item uuid not null references public.itens (id),
  id_lote uuid not null references public.lotes_itens (id),
  codigo_unidade text not null references public.unidades (codigo),
  quantidade numeric(14, 3) not null check (quantidade > 0),
  custo_unitario numeric(14, 4) not null check (custo_unitario >= 0),
  id_movimento_producao uuid references public.movimentacoes_estoque (id),
  id_movimento_saida uuid unique references public.movimentacoes_estoque (id),
  id_movimento_estorno uuid unique references public.movimentacoes_estoque (id),
  check (num_nonnulls(id_movimento_producao, id_movimento_saida) = 1),
  check (id_movimento_estorno is null or id_movimento_saida is not null)
);

create index idx_vendas_criado_por on public.vendas (criado_por);
create index idx_vendas_data on public.vendas (data_venda desc, criado_em desc);
create index idx_componentes_itens_venda_linha on public.componentes_itens_venda (id_item_venda);
create index idx_componentes_itens_venda_item on public.componentes_itens_venda (id_item);
create index idx_componentes_itens_venda_lote on public.componentes_itens_venda (id_lote);
create index idx_componentes_itens_venda_unidade on public.componentes_itens_venda (codigo_unidade);
create index idx_componentes_itens_venda_producao on public.componentes_itens_venda (id_movimento_producao);

alter table public.componentes_itens_venda enable row level security;
revoke all on public.componentes_itens_venda from public, anon, authenticated;
grant select on public.vendas, public.itens_venda, public.componentes_itens_venda to authenticated;

create function vendas_privado.usuario_ativo()
returns uuid
language sql stable security invoker set search_path = ''
as $$
  select id from public.usuarios_app
  where id_usuario_auth = (select auth.uid()) and ativo;
$$;

create policy pl_vendas_consultar on public.vendas for select to authenticated
  using ((select vendas_privado.usuario_ativo()) is not null);
create policy pl_itens_venda_consultar on public.itens_venda for select to authenticated
  using ((select vendas_privado.usuario_ativo()) is not null);
create policy pl_componentes_itens_venda_consultar on public.componentes_itens_venda for select to authenticated
  using ((select vendas_privado.usuario_ativo()) is not null);

-- As saídas existentes também conferem o saldo depois de adquirir o bloqueio
-- do lote. Uma baixa iniciada antes da venda não pode usar um saldo desatualizado.
create function vendas_privado.validar_saida_lote()
returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare
  saldo numeric;
begin
  if new.id_lote is null or new.tipo_movimentacao not in ('saida_manual', 'ajuste_saida', 'consumo_brassagem', 'perda') then
    return new;
  end if;

  perform 1 from public.lotes_itens where id = new.id_lote and id_item = new.id_item for no key update;
  if not found then
    raise exception using errcode = 'P0001', message = 'Lote inválido para este item.';
  end if;

  select quantidade_saldo into saldo from public.vw_saldos_estoque where id_lote = new.id_lote;
  if new.quantidade > coalesce(saldo, 0) then
    raise exception using errcode = 'P0001', message = 'Saldo insuficiente neste lote.';
  end if;
  return new;
end;
$$;

create trigger trg_validar_saida_lote
before insert on public.movimentacoes_estoque
for each row execute function vendas_privado.validar_saida_lote();

create function vendas_privado.calcular_venda(
  p_brassagem uuid, p_formato uuid, p_quantidade integer, p_preco numeric
)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  lote_cerveja public.brassagens%rowtype;
  formato public.formatos_venda%rowtype;
  componente record;
  origem record;
  volume_ml bigint;
  disponivel_ml bigint;
  volume_vendido_ml bigint;
  custo_cerveja numeric;
  custo_componentes numeric := 0;
  necessario numeric;
  faltante numeric;
  retirar numeric;
  quantidade_producao numeric;
  total_componente numeric;
  alocacoes jsonb := '[]'::jsonb;
  resumo jsonb := '[]'::jsonb;
  problemas text[] := '{}';
  previa jsonb;
begin
  if vendas_privado.usuario_ativo() is null then
    raise exception using errcode = '42501', message = 'Somente usuários ativos podem acessar as vendas.';
  end if;
  if p_quantidade is null or p_quantidade <= 0 or p_preco is null
     or p_preco not between 0 and 9999999999.99 or scale(p_preco) > 2 then
    raise exception using errcode = '22023', message = 'Informe quantidade inteira e preço unitário com até duas casas decimais.';
  end if;
  select * into lote_cerveja from public.brassagens where id = p_brassagem and status = 'finalizada' and volume_final_litros > 0;
  if not found then
    raise exception using errcode = 'P0002', message = 'Escolha uma brassagem finalizada com volume disponível.';
  end if;
  select * into formato from public.formatos_venda where id = p_formato and ativo;
  if not found then
    raise exception using errcode = 'P0002', message = 'Escolha um formato de venda ativo.';
  end if;

  volume_ml := (lote_cerveja.volume_final_litros * 1000)::bigint;
  volume_vendido_ml := formato.volume_ml::bigint * p_quantidade;
  select volume_ml - coalesce(sum(iv.volume_unitario_ml::bigint * iv.quantidade), 0)::bigint into disponivel_ml
    from public.itens_venda iv join public.vendas v on v.id = iv.id_venda
    where iv.id_brassagem = p_brassagem and v.status = 'confirmada';
  if volume_vendido_ml > disponivel_ml then
    problemas := array_append(problemas, 'O saldo de cerveja desta brassagem é insuficiente.');
  end if;

  -- Embalagens lançadas por item são custeadas pela quantidade realmente usada
  -- na venda. Os custos extras da brassagem continuam no custo da cerveja.
  select coalesce(sum(coalesce(m.quantidade * m.custo_unitario, c.quantidade_real * l.custo_unitario)), 0)
    into custo_cerveja
    from public.consumos_brassagem c
    join public.itens i on i.id = c.id_item
    left join public.movimentacoes_estoque m on m.id = c.id_movimentacao_estoque
    left join public.lotes_itens l on l.id = c.id_lote
    where c.id_brassagem = p_brassagem and i.tipo <> 'embalagem';
  custo_cerveja := round((custo_cerveja + (
    select coalesce(sum(valor), 0) from public.custos_extras_brassagem where id_brassagem = p_brassagem
  )) * volume_vendido_ml / volume_ml, 2);

  for componente in
    select i.id, i.nome, i.ativo, i.tipo, i.codigo_unidade,
           (unidade_componente.tipo, unidade_componente.unidade_base) = (destino.tipo, destino.unidade_base) as compativel,
           c.quantidade * p_quantidade * unidade_componente.fator_para_base / destino.fator_para_base as total
    from public.componentes_formatos_venda c
    join public.itens i on i.id = c.id_item
    join public.unidades unidade_componente on unidade_componente.codigo = c.codigo_unidade
    join public.unidades destino on destino.codigo = i.codigo_unidade
    where c.id_formato_venda = p_formato order by i.id
  loop
    necessario := round(componente.total, 3);
    if not componente.ativo or componente.tipo <> 'embalagem' then
      problemas := array_append(problemas, format('%s precisa estar ativo como embalagem.', componente.nome));
      continue;
    end if;
    if not componente.compativel or abs(necessario - componente.total) > 0.000000000001
       or necessario not between 0.001 and 99999999999.999 then
      problemas := array_append(problemas, format('Revise a quantidade ou a unidade de %s no formato de venda.', componente.nome));
      continue;
    end if;

    faltante := necessario;
    quantidade_producao := 0;
    total_componente := 0;

    for origem in
      select m.id as movimento, m.id_lote as lote,
             coalesce(m.custo_unitario, l.custo_unitario, 0) as custo,
             round(m.quantidade - coalesce((
               select sum(a.quantidade * u.fator_para_base / atual.fator_para_base)
               from public.componentes_itens_venda a
               join public.itens_venda iv on iv.id = a.id_item_venda
               join public.vendas v on v.id = iv.id_venda
               join public.unidades u on u.codigo = a.codigo_unidade
               join public.unidades atual on atual.codigo = componente.codigo_unidade
               where a.id_movimento_producao = m.id and v.status = 'confirmada'
             ), 0), 3) as saldo
      from public.consumos_brassagem c
      join public.movimentacoes_estoque m on m.id = c.id_movimentacao_estoque
      join public.lotes_itens l on l.id = m.id_lote
      where c.id_brassagem = p_brassagem and c.id_item = componente.id
        and m.id_item = componente.id and m.tipo_movimentacao = 'consumo_brassagem'
      order by m.ocorrido_em, m.id
    loop
      exit when faltante = 0;
      if origem.saldo <= 0 then continue; end if;
      retirar := least(faltante, origem.saldo);
      faltante := faltante - retirar;
      quantidade_producao := quantidade_producao + retirar;
      total_componente := total_componente + retirar * origem.custo;
      alocacoes := alocacoes || jsonb_build_array(jsonb_build_object(
        'item', componente.id, 'lote', origem.lote, 'unidade', componente.codigo_unidade,
        'quantidade', retirar, 'custo', origem.custo, 'producao', origem.movimento
      ));
    end loop;

    for origem in
      select l.id as lote, l.custo_unitario as custo, s.quantidade_saldo as saldo
      from public.lotes_itens l join public.vw_saldos_estoque s on s.id_lote = l.id
      where l.id_item = componente.id and s.quantidade_saldo > 0
        and (l.validade is null or l.validade >= (now() at time zone 'America/Sao_Paulo')::date)
      order by l.validade nulls last, l.recebido_em nulls last, l.id
    loop
      exit when faltante = 0;
      retirar := least(faltante, origem.saldo);
      faltante := faltante - retirar;
      total_componente := total_componente + retirar * origem.custo;
      alocacoes := alocacoes || jsonb_build_array(jsonb_build_object(
        'item', componente.id, 'lote', origem.lote, 'unidade', componente.codigo_unidade,
        'quantidade', retirar, 'custo', origem.custo, 'producao', null
      ));
    end loop;

    if faltante > 0 then
      problemas := array_append(problemas, format('Faltam %s %s de %s.', trim_scale(faltante), componente.codigo_unidade, componente.nome));
    end if;
    custo_componentes := custo_componentes + total_componente;
    resumo := resumo || jsonb_build_array(jsonb_build_object(
      'nome', componente.nome, 'unidade', componente.codigo_unidade, 'necessario', necessario,
      'ja_baixado', quantidade_producao, 'baixa_venda', necessario - quantidade_producao - faltante,
      'faltante', faltante, 'custo', round(total_componente, 2)
    ));
  end loop;

  previa := jsonb_build_object(
    'brassagem', lote_cerveja.numero_brassagem, 'formato', formato.nome,
    'volume_unitario_ml', formato.volume_ml, 'volume_ml', volume_vendido_ml,
    'disponivel_ml', greatest(disponivel_ml, 0), 'receita', p_quantidade * p_preco,
    'custo_cerveja', custo_cerveja, 'custo_componentes', round(custo_componentes, 2),
    'componentes', resumo, 'problemas', to_jsonb(problemas), 'alocacoes', alocacoes
  );
  return previa || jsonb_build_object('chave', md5(previa::text));
end;
$$;

create function vendas_privado.confirmar_venda(
  p_id uuid, p_chave text, p_brassagem uuid, p_formato uuid, p_quantidade integer,
  p_preco numeric, p_data date, p_cliente text
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  usuario uuid := vendas_privado.usuario_ativo();
  previa jsonb;
  linha uuid;
  registro uuid;
  baixa uuid;
  alocacao record;
  existente public.vendas%rowtype;
begin
  if usuario is null then raise exception using errcode = '42501', message = 'Somente usuários ativos podem confirmar vendas.'; end if;
  if p_id is null or p_chave is null or p_chave !~ '^[0-9a-f]{32}$'
     or p_data is null or p_data > (now() at time zone 'America/Sao_Paulo')::date or length(p_cliente) > 120 then
    raise exception using errcode = '22023', message = 'Confira a data da venda e o nome do cliente.';
  end if;

  -- Confirmação e estorno serializam as reservas de volume e de embalagens de produção.
  perform pg_advisory_xact_lock(hashtext('hopflow.vendas'));
  select * into existente from public.vendas where id = p_id;
  if found then
    if existente.criado_por = usuario and existente.chave_previa = p_chave and existente.status = 'confirmada' then return p_id; end if;
    raise exception using errcode = 'P0001', message = 'Esta prévia já foi usada. Gere uma nova.';
  end if;

  perform 1 from public.brassagens where id = p_brassagem for share;
  perform 1 from public.formatos_venda where id = p_formato for update;
  perform 1 from public.componentes_formatos_venda where id_formato_venda = p_formato for share;
  perform 1 from public.itens i join public.componentes_formatos_venda c on c.id_item = i.id
    where c.id_formato_venda = p_formato order by i.id for share of i;
  perform 1 from public.lotes_itens l join public.componentes_formatos_venda c on c.id_item = l.id_item
    where c.id_formato_venda = p_formato order by l.id for no key update of l;

  previa := vendas_privado.calcular_venda(p_brassagem, p_formato, p_quantidade, p_preco);
  if jsonb_array_length(previa->'problemas') > 0 then
    raise exception using errcode = 'P0001', message = previa->'problemas'->>0;
  end if;
  if previa->>'chave' <> p_chave then
    raise exception using errcode = 'P0001', message = 'Os saldos ou custos mudaram. Atualize a prévia para confirmar.';
  end if;

  insert into public.vendas(id, data_venda, nome_cliente, status, criado_por, confirmado_em, chave_previa)
    values (p_id, p_data, nullif(btrim(p_cliente), ''), 'confirmada', usuario, now(), p_chave);
  insert into public.itens_venda(id_venda, id_brassagem, id_formato_venda, nome_formato, volume_unitario_ml,
    quantidade, preco_unitario, custo_cerveja, custo_componentes)
    values (p_id, p_brassagem, p_formato, previa->>'formato', (previa->>'volume_unitario_ml')::integer,
      p_quantidade, p_preco, (previa->>'custo_cerveja')::numeric, (previa->>'custo_componentes')::numeric)
    returning id into linha;

  for alocacao in select * from jsonb_to_recordset(previa->'alocacoes')
    as a(item uuid, lote uuid, unidade text, quantidade numeric, custo numeric, producao uuid)
  loop
    registro := gen_random_uuid();
    baixa := null;
    if alocacao.producao is null then
      insert into public.movimentacoes_estoque(id_item, codigo_item, codigo_grupo, id_lote, tipo_movimentacao,
        quantidade, custo_unitario, tabela_origem, id_origem, observacoes, criado_por)
      select id, codigo_item, codigo_grupo, alocacao.lote, 'saida_manual', alocacao.quantidade,
        alocacao.custo, 'componentes_itens_venda', registro, 'Baixa de embalagem da venda ' || left(p_id::text, 8), usuario
      from public.itens where id = alocacao.item returning id into baixa;
    end if;
    insert into public.componentes_itens_venda(id, id_item_venda, id_item, id_lote, codigo_unidade,
      quantidade, custo_unitario, id_movimento_producao, id_movimento_saida)
    values (registro, linha, alocacao.item, alocacao.lote, alocacao.unidade, alocacao.quantidade,
      alocacao.custo, alocacao.producao, baixa);
  end loop;
  return p_id;
end;
$$;

create function vendas_privado.cancelar_venda(p_id uuid, p_motivo text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  usuario uuid := vendas_privado.usuario_ativo();
  movimento record;
  estorno uuid;
  estado text;
begin
  if usuario is null then raise exception using errcode = '42501', message = 'Somente usuários ativos podem cancelar vendas.'; end if;
  if p_motivo is null or char_length(btrim(p_motivo)) not between 3 and 500 then
    raise exception using errcode = '22023', message = 'Informe o motivo do cancelamento, com 3 a 500 caracteres.';
  end if;
  perform pg_advisory_xact_lock(hashtext('hopflow.vendas'));
  select status into estado from public.vendas where id = p_id for update;
  if estado = 'cancelada' then return p_id; end if;
  if estado is distinct from 'confirmada' then
    raise exception using errcode = 'P0002', message = 'Venda confirmada não encontrada.';
  end if;

  -- O lançamento original acompanha as conversões de unidade do cadastro.
  perform 1 from public.itens i where exists (
    select 1 from public.componentes_itens_venda a join public.itens_venda iv on iv.id = a.id_item_venda
    where iv.id_venda = p_id and a.id_item = i.id and a.id_movimento_saida is not null
  ) order by i.id for share;

  for movimento in
    select a.id as alocacao, m.id_item, m.id_lote, m.quantidade, m.custo_unitario, i.codigo_item, i.codigo_grupo
    from public.componentes_itens_venda a
    join public.itens_venda iv on iv.id = a.id_item_venda
    join public.movimentacoes_estoque m on m.id = a.id_movimento_saida
    join public.itens i on i.id = m.id_item
    where iv.id_venda = p_id order by m.id_lote, a.id
  loop
    insert into public.movimentacoes_estoque(id_item, codigo_item, codigo_grupo, id_lote, tipo_movimentacao,
      quantidade, custo_unitario, tabela_origem, id_origem, observacoes, criado_por)
    values (movimento.id_item, movimento.codigo_item, movimento.codigo_grupo, movimento.id_lote, 'ajuste_entrada',
      movimento.quantidade, movimento.custo_unitario, 'componentes_itens_venda', movimento.alocacao,
      'Estorno de embalagem da venda ' || left(p_id::text, 8), usuario)
    returning id into estorno;
    update public.componentes_itens_venda set id_movimento_estorno = estorno where id = movimento.alocacao;
  end loop;
  update public.vendas set status = 'cancelada', cancelado_em = now(), motivo_cancelamento = btrim(p_motivo)
    where id = p_id;
  return p_id;
end;
$$;

create function public.previa_venda(p_brassagem uuid, p_formato uuid, p_quantidade integer, p_preco numeric)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select vendas_privado.calcular_venda(p_brassagem, p_formato, p_quantidade, p_preco) - 'alocacoes'; $$;

create function public.confirmar_venda(
  p_id uuid, p_chave text, p_brassagem uuid, p_formato uuid, p_quantidade integer,
  p_preco numeric, p_data date, p_cliente text
)
returns uuid language sql security invoker set search_path = ''
as $$ select vendas_privado.confirmar_venda(p_id, p_chave, p_brassagem, p_formato, p_quantidade, p_preco, p_data, p_cliente); $$;

create function public.cancelar_venda(p_id uuid, p_motivo text)
returns uuid language sql security invoker set search_path = ''
as $$ select vendas_privado.cancelar_venda(p_id, p_motivo); $$;

revoke execute on all functions in schema vendas_privado from public, anon, authenticated;
revoke execute on function public.previa_venda(uuid, uuid, integer, numeric),
  public.confirmar_venda(uuid, text, uuid, uuid, integer, numeric, date, text),
  public.cancelar_venda(uuid, text) from public, anon, authenticated;
grant execute on function vendas_privado.usuario_ativo(),
  vendas_privado.calcular_venda(uuid, uuid, integer, numeric),
  vendas_privado.confirmar_venda(uuid, text, uuid, uuid, integer, numeric, date, text),
  vendas_privado.cancelar_venda(uuid, text),
  public.previa_venda(uuid, uuid, integer, numeric),
  public.confirmar_venda(uuid, text, uuid, uuid, integer, numeric, date, text),
  public.cancelar_venda(uuid, text) to authenticated;
