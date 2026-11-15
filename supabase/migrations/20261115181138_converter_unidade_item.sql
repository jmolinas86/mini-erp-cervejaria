create or replace function public.atualizar_item_com_conversao(
  p_id_item uuid,
  p_nome text,
  p_tipo text,
  p_codigo_grupo text,
  p_codigo_unidade text,
  p_estoque_minimo numeric,
  p_custo_referencia numeric,
  p_observacoes text,
  p_imagem_url text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item public.itens%rowtype;
  v_unidade_origem public.unidades%rowtype;
  v_unidade_destino public.unidades%rowtype;
  v_grupo public.grupos_itens%rowtype;
  v_categoria_esperada text;
  v_fator_quantidade numeric := 1;
begin
  if (select auth.uid()) is null then
    raise exception using errcode = '42501', message = 'Faça login para atualizar o item.';
  end if;

  if nullif(btrim(p_nome), '') is null
     or p_tipo not in ('ingrediente', 'embalagem', 'produto_acabado')
     or nullif(btrim(p_codigo_grupo), '') is null
     or nullif(btrim(p_codigo_unidade), '') is null
     or p_estoque_minimo is null
     or p_estoque_minimo < 0
     or (p_custo_referencia is not null and p_custo_referencia < 0) then
    raise exception using errcode = '22023', message = 'Os dados do item são inválidos.';
  end if;

  select *
    into v_item
    from public.itens
   where id = p_id_item
   for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Item não encontrado.';
  end if;

  select *
    into v_unidade_origem
    from public.unidades
   where codigo = v_item.codigo_unidade;

  select *
    into v_unidade_destino
    from public.unidades
   where codigo = p_codigo_unidade;

  if v_unidade_origem.codigo is null or v_unidade_destino.codigo is null then
    raise exception using errcode = '22023', message = 'A unidade selecionada não existe.';
  end if;

  if v_unidade_origem.tipo <> v_unidade_destino.tipo
     or v_unidade_origem.unidade_base <> v_unidade_destino.unidade_base then
    raise exception using errcode = '22023', message = 'A nova unidade não é compatível com a unidade atual do item.';
  end if;

  select *
    into v_grupo
    from public.grupos_itens
   where codigo = p_codigo_grupo
     and ativo;

  v_categoria_esperada := case p_tipo
    when 'ingrediente' then 'ING'
    when 'embalagem' then 'EMB'
    else 'PA'
  end;

  if v_grupo.codigo is null or v_grupo.codigo_categoria <> v_categoria_esperada then
    raise exception using errcode = '22023', message = 'O grupo não é compatível com o tipo do item.';
  end if;

  if v_item.codigo_unidade <> p_codigo_unidade then
    v_fator_quantidade := v_unidade_origem.fator_para_base / v_unidade_destino.fator_para_base;

    if v_fator_quantidade <= 0 then
      raise exception using errcode = '22023', message = 'Não foi possível calcular a conversão entre as unidades.';
    end if;

    update public.lotes_itens
       set custo_unitario = custo_unitario / v_fator_quantidade,
           atualizado_em = now()
     where id_item = p_id_item;

    update public.movimentacoes_estoque
       set quantidade = quantidade * v_fator_quantidade,
           custo_unitario = case
             when custo_unitario is null then null
             else custo_unitario / v_fator_quantidade
           end
     where id_item = p_id_item;

    update public.insumos_receita
       set quantidade_prevista = quantidade_prevista * v_fator_quantidade
     where id_item = p_id_item;

    update public.consumos_brassagem
       set quantidade_prevista = case
             when quantidade_prevista is null then null
             else quantidade_prevista * v_fator_quantidade
           end,
           quantidade_real = case
             when quantidade_real is null then null
             else quantidade_real * v_fator_quantidade
           end,
           atualizado_em = now()
     where id_item = p_id_item;

    update public.itens_notas_entrada
       set codigo_unidade_destino = p_codigo_unidade,
           fator_conversao = fator_conversao * v_fator_quantidade,
           quantidade_convertida = case
             when quantidade_convertida is null then null
             else quantidade_convertida * v_fator_quantidade
           end,
           custo_unitario_convertido = case
             when custo_unitario_convertido is null then null
             else custo_unitario_convertido / v_fator_quantidade
           end,
           atualizado_em = now()
     where id_item = p_id_item
       and codigo_unidade_destino = v_item.codigo_unidade;

    update public.mapeamentos_itens_fornecedores
       set codigo_unidade_destino = p_codigo_unidade,
           fator_conversao = fator_conversao * v_fator_quantidade,
           atualizado_em = now()
     where id_item = p_id_item
       and codigo_unidade_destino = v_item.codigo_unidade;
  end if;

  update public.itens
     set nome = btrim(p_nome),
         tipo = p_tipo::public.tipo_item,
         codigo_grupo = v_grupo.codigo,
         categoria = v_grupo.nome,
         codigo_unidade = p_codigo_unidade,
         estoque_minimo = p_estoque_minimo,
         custo_referencia = p_custo_referencia,
         observacoes = nullif(btrim(coalesce(p_observacoes, '')), ''),
         imagem_url = p_imagem_url,
         atualizado_em = now()
   where id = p_id_item;

  update public.lotes_itens
     set codigo_grupo = v_grupo.codigo,
         atualizado_em = now()
   where id_item = p_id_item;

  update public.movimentacoes_estoque
     set codigo_grupo = v_grupo.codigo
   where id_item = p_id_item;

  return jsonb_build_object(
    'unidade_anterior', v_item.codigo_unidade,
    'unidade_nova', p_codigo_unidade,
    'fator_quantidade', v_fator_quantidade
  );
end;
$$;

revoke all on function public.atualizar_item_com_conversao(uuid, text, text, text, text, numeric, numeric, text, text) from public, anon;
grant execute on function public.atualizar_item_com_conversao(uuid, text, text, text, text, numeric, numeric, text, text) to authenticated;

comment on function public.atualizar_item_com_conversao(uuid, text, text, text, text, numeric, numeric, text, text) is
  'Atualiza o item e converte atomicamente quantidades e custos históricos quando a unidade de medida muda.';
