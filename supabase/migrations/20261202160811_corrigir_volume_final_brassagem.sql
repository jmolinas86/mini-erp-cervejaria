create function public.corrigir_volume_final_brassagem(
  p_id_brassagem uuid,
  p_volume_anterior numeric,
  p_volume_novo numeric,
  p_motivo text
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  usuario uuid := vendas_privado.usuario_ativo();
  volume_atual numeric;
  volume_vendido numeric;
begin
  if usuario is null then
    raise exception using errcode = '42501', message = 'Somente usuários ativos podem corrigir o volume final.';
  end if;
  if p_volume_novo is null or p_volume_novo not between 0 and 999999999.999
     or scale(p_volume_novo) > 3 then
    raise exception using errcode = '22023', message = 'Informe um volume válido com até três casas decimais.';
  end if;
  if p_motivo is null or char_length(btrim(p_motivo)) not between 3 and 500 then
    raise exception using errcode = '22023', message = 'Informe o motivo da correção, com 3 a 500 caracteres.';
  end if;

  -- Mesmo bloqueio e ordem da confirmação de vendas. O saldo vendido
  -- não pode mudar entre a validação e a gravação do novo volume.
  perform pg_advisory_xact_lock(hashtext('hopflow.vendas'));
  select volume_final_litros into volume_atual
    from public.brassagens
    where id = p_id_brassagem and status = 'finalizada'
    for update;

  if not found or volume_atual is null then
    raise exception using errcode = 'P0002', message = 'A correção está disponível para brassagens finalizadas.';
  end if;
  if volume_atual is distinct from p_volume_anterior then
    raise exception using errcode = 'P0001', message = 'O volume foi alterado em outra sessão. Atualize a página e confira o valor atual.';
  end if;
  if p_volume_novo = volume_atual then
    raise exception using errcode = '22023', message = 'O novo volume precisa ser diferente do volume atual.';
  end if;

  select coalesce(sum(iv.volume_unitario_ml::bigint * iv.quantidade), 0) / 1000
    into volume_vendido
    from public.itens_venda iv
    join public.vendas v on v.id = iv.id_venda
    where iv.id_brassagem = p_id_brassagem and v.status = 'confirmada';

  if p_volume_novo < volume_vendido then
    raise exception using errcode = 'P0001', message = format(
      'O volume final não pode ser menor que os %s L já vendidos.',
      replace(trim_scale(volume_vendido)::text, '.', ',')
    );
  end if;

  update public.brassagens set volume_final_litros = p_volume_novo where id = p_id_brassagem;
  if not found then
    raise exception using errcode = '42501', message = 'Seu perfil não pode corrigir esta brassagem.';
  end if;

  insert into public.eventos_brassagem (id_brassagem, etapa, descricao, criado_por)
    values (
      p_id_brassagem, 'finalizada',
      format(
        'Volume final corrigido de %s L para %s L. Motivo: %s',
        replace(trim_scale(volume_atual)::text, '.', ','),
        replace(trim_scale(p_volume_novo)::text, '.', ','),
        btrim(p_motivo)
      ),
      usuario
    );
end;
$$;

revoke execute on function public.corrigir_volume_final_brassagem(uuid, numeric, numeric, text)
  from public, anon, authenticated;
grant execute on function public.corrigir_volume_final_brassagem(uuid, numeric, numeric, text)
  to authenticated;
