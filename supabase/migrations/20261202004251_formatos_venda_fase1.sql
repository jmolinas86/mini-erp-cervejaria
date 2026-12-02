create table public.formatos_venda (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (nome = btrim(nome) and char_length(nome) between 1 and 100),
  volume_ml integer not null check (volume_ml > 0),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create unique index uq_formatos_venda_nome on public.formatos_venda (lower(nome));

create trigger trg_formatos_venda_atualizado_em
  before update on public.formatos_venda
  for each row execute function public.definir_atualizado_em();

create table public.componentes_formatos_venda (
  id_formato_venda uuid not null references public.formatos_venda (id),
  id_item uuid not null references public.itens (id),
  codigo_unidade text not null references public.unidades (codigo),
  quantidade numeric not null check (
    quantidade between 0.001 and 999999999.999 and scale(quantidade) <= 3
  ),
  primary key (id_formato_venda, id_item)
);

comment on column public.componentes_formatos_venda.codigo_unidade is
  'Unidade em que a quantidade foi cadastrada. Converta para a unidade atual do item ao calcular o consumo da venda.';

create index idx_componentes_formatos_venda_item on public.componentes_formatos_venda (id_item);
create index idx_componentes_formatos_venda_unidade on public.componentes_formatos_venda (codigo_unidade);

-- Base para a fase de registro. As gravações serão abertas com o fluxo de vendas.
create table public.vendas (
  id uuid primary key default gen_random_uuid(),
  data_venda date not null,
  nome_cliente text,
  status text not null default 'rascunho' check (status in ('rascunho', 'confirmada', 'cancelada')),
  criado_em timestamptz not null default now()
);

create table public.itens_venda (
  id uuid primary key default gen_random_uuid(),
  id_venda uuid not null references public.vendas (id),
  id_brassagem uuid not null references public.brassagens (id),
  id_formato_venda uuid not null references public.formatos_venda (id),
  nome_formato text not null check (btrim(nome_formato) <> ''),
  volume_unitario_ml integer not null check (volume_unitario_ml > 0),
  quantidade integer not null check (quantidade > 0),
  preco_unitario numeric not null check (preco_unitario between 0 and 9999999999.99 and scale(preco_unitario) <= 2)
);

create index idx_itens_venda_venda on public.itens_venda (id_venda);
create index idx_itens_venda_brassagem on public.itens_venda (id_brassagem);
create index idx_itens_venda_formato on public.itens_venda (id_formato_venda);

alter table public.formatos_venda enable row level security;
alter table public.componentes_formatos_venda enable row level security;
alter table public.vendas enable row level security;
alter table public.itens_venda enable row level security;

revoke all on public.formatos_venda, public.componentes_formatos_venda, public.vendas, public.itens_venda
  from public, anon, authenticated;
grant select, insert on public.formatos_venda to authenticated;
grant update (nome, volume_ml, ativo) on public.formatos_venda to authenticated;
grant select, insert, delete on public.componentes_formatos_venda to authenticated;
grant update (quantidade) on public.componentes_formatos_venda to authenticated;

create policy pl_formatos_venda_acesso_equipe
  on public.formatos_venda for all to authenticated
  using ((select exists (
    select 1 from public.usuarios_app where id_usuario_auth = (select auth.uid()) and ativo
  )))
  with check ((select exists (
    select 1 from public.usuarios_app where id_usuario_auth = (select auth.uid()) and ativo
  )));

create policy pl_componentes_formatos_venda_acesso_equipe
  on public.componentes_formatos_venda for all to authenticated
  using ((select exists (
    select 1 from public.usuarios_app where id_usuario_auth = (select auth.uid()) and ativo
  )))
  with check ((select exists (
    select 1 from public.usuarios_app where id_usuario_auth = (select auth.uid()) and ativo
  )));

create policy pl_componentes_formatos_venda_embalagem_ativa
  on public.componentes_formatos_venda as restrictive for insert to authenticated
  with check (exists (
    select 1
    from public.itens
    where itens.id = componentes_formatos_venda.id_item
      and itens.tipo = 'embalagem'
      and itens.ativo
      and itens.codigo_unidade = componentes_formatos_venda.codigo_unidade
  ));
