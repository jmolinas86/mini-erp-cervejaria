begin;

create type public.etapa_brassagem_nova as enum (
  'planejamento',
  'mostura',
  'fervura',
  'fermentacao',
  'envase',
  'brassagem',
  'embarrilamento',
  'finalizada'
);

alter table public.insumos_receita alter column etapa drop default;
alter table public.brassagens alter column etapa_atual drop default;
alter table public.consumos_brassagem alter column etapa drop default;

alter table public.insumos_receita
  alter column etapa type public.etapa_brassagem_nova
  using etapa::text::public.etapa_brassagem_nova;

alter table public.brassagens
  alter column etapa_atual type public.etapa_brassagem_nova
  using (
    case etapa_atual::text
      when 'planejamento' then 'planejamento'
      when 'envase' then 'embarrilamento'
      when 'finalizada' then 'finalizada'
      else 'brassagem'
    end
  )::public.etapa_brassagem_nova;

alter table public.consumos_brassagem
  alter column etapa type public.etapa_brassagem_nova
  using etapa::text::public.etapa_brassagem_nova;

alter table public.eventos_brassagem
  alter column etapa type public.etapa_brassagem_nova
  using (
    case etapa::text
      when 'planejamento' then 'planejamento'
      when 'envase' then 'embarrilamento'
      when 'finalizada' then 'finalizada'
      else 'brassagem'
    end
  )::public.etapa_brassagem_nova;

drop type public.etapa_brassagem;
alter type public.etapa_brassagem_nova rename to etapa_brassagem;

alter table public.insumos_receita alter column etapa set default 'planejamento'::public.etapa_brassagem;
alter table public.brassagens alter column etapa_atual set default 'planejamento'::public.etapa_brassagem;
alter table public.consumos_brassagem alter column etapa set default 'planejamento'::public.etapa_brassagem;

grant usage on type public.etapa_brassagem to authenticated;

comment on type public.etapa_brassagem is 'Fluxo operacional simplificado em planejamento, brassagem e embarrilamento; etapas técnicas permanecem disponíveis para a aplicação dos ingredientes da receita.';

commit;
