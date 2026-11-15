"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SupabaseClient } from "@supabase/supabase-js";
import { decodificarEntidadesXmlBasicas } from "@/lib/nfe/xml";
import { createClient } from "@/lib/supabase/server";

function texto(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function numero(formData: FormData, name: string, allowEmpty = false) {
  const raw = texto(formData, name).replace(",", ".");
  if (!raw && allowEmpty) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : null;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function retorno(idNota: string, message: string, error = false, ancora?: string): never {
  const params = new URLSearchParams(error ? { error: message } : { message });
  const hash = ancora ? `#item-nota-${encodeURIComponent(ancora)}` : "";
  redirect(`/estoque/notas/${idNota}?${params.toString()}${hash}`);
}

async function autenticado(idNota: string) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect(`/login?next=${encodeURIComponent(`/estoque/notas/${idNota}`)}`);
  const authId = typeof data.claims.sub === "string" && isUuid(data.claims.sub) ? data.claims.sub : null;
  const email = typeof data.claims.email === "string" ? data.claims.email : null;
  let criadoPor: string | null = null;

  if (authId) {
    const { data: usuario } = await supabase.from("usuarios_app").select("id").eq("id_usuario_auth", authId).maybeSingle();
    criadoPor = usuario?.id ?? null;
  }
  if (!criadoPor && email) {
    const { data: usuario } = await supabase.from("usuarios_app").select("id").eq("email", email).eq("ativo", true).maybeSingle();
    criadoPor = usuario?.id ?? null;
  }
  return { supabase, criadoPor };
}

async function buscarNotaEmConferencia(supabase: SupabaseClient, idNota: string) {
  if (!isUuid(idNota)) return null;
  const { data } = await supabase
    .from("notas_entrada")
    .select("id,status,id_fornecedor,fornecedor_cnpj,fornecedor_razao_social,fornecedor_inscricao_estadual")
    .eq("id", idNota)
    .maybeSingle();
  return data?.status === "em_conferencia" ? data : null;
}

async function memorizarMapeamento(
  supabase: SupabaseClient,
  criadoPor: string | null,
  idFornecedor: string | null,
  linha: { codigo_produto_fornecedor: string | null; descricao_produto: string; unidade_comercial: string },
  idItem: string,
  unidadeDestino: string,
  fator: number
) {
  if (!idFornecedor || !linha.codigo_produto_fornecedor) return null;
  const { error } = await supabase.from("mapeamentos_itens_fornecedores").upsert({
    id_fornecedor: idFornecedor,
    codigo_produto_fornecedor: linha.codigo_produto_fornecedor,
    descricao_produto_fornecedor: linha.descricao_produto,
    unidade_fornecedor: linha.unidade_comercial,
    id_item: idItem,
    codigo_unidade_destino: unidadeDestino,
    fator_conversao: fator,
    ativo: true,
    criado_por: criadoPor
  }, { onConflict: "id_fornecedor,codigo_produto_fornecedor" });
  return error;
}

async function aplicarMapeamentosDoFornecedor(supabase: SupabaseClient, idNota: string, idFornecedor: string) {
  const [{ data: linhas }, { data: mapeamentos }] = await Promise.all([
    supabase
      .from("itens_notas_entrada")
      .select("id,codigo_produto_fornecedor,quantidade_comercial,valor_liquido,id_item,ignorado")
      .eq("id_nota_entrada", idNota),
    supabase
      .from("mapeamentos_itens_fornecedores")
      .select("codigo_produto_fornecedor,id_item,codigo_unidade_destino,fator_conversao")
      .eq("id_fornecedor", idFornecedor)
      .eq("ativo", true)
  ]);
  const mapa = new Map((mapeamentos ?? []).map((item) => [item.codigo_produto_fornecedor, item]));
  const atualizacoes = (linhas ?? [])
    .filter((linha) => !linha.id_item && !linha.ignorado && linha.codigo_produto_fornecedor && mapa.has(linha.codigo_produto_fornecedor))
    .map((linha) => {
      const mapeamento = mapa.get(linha.codigo_produto_fornecedor!)!;
      const fator = Number(mapeamento.fator_conversao);
      const quantidade = Number(linha.quantidade_comercial) * fator;
      return supabase.from("itens_notas_entrada").update({
        id_item: mapeamento.id_item,
        codigo_unidade_destino: mapeamento.codigo_unidade_destino,
        fator_conversao: fator,
        quantidade_convertida: quantidade,
        custo_unitario_convertido: quantidade > 0 ? Number(linha.valor_liquido) / quantidade : null
      }).eq("id", linha.id);
    });
  if (atualizacoes.length) await Promise.all(atualizacoes);
}

async function memorizarVinculosDaNota(
  supabase: SupabaseClient,
  criadoPor: string | null,
  idNota: string,
  idFornecedor: string
) {
  const { data: linhas } = await supabase
    .from("itens_notas_entrada")
    .select("codigo_produto_fornecedor,descricao_produto,unidade_comercial,id_item,codigo_unidade_destino,fator_conversao,ignorado")
    .eq("id_nota_entrada", idNota);
  const mapeamentos = (linhas ?? [])
    .filter((linha) => !linha.ignorado && linha.codigo_produto_fornecedor && linha.id_item && linha.codigo_unidade_destino)
    .map((linha) => ({
      id_fornecedor: idFornecedor,
      codigo_produto_fornecedor: linha.codigo_produto_fornecedor!,
      descricao_produto_fornecedor: linha.descricao_produto,
      unidade_fornecedor: linha.unidade_comercial,
      id_item: linha.id_item!,
      codigo_unidade_destino: linha.codigo_unidade_destino!,
      fator_conversao: Number(linha.fator_conversao),
      ativo: true,
      criado_por: criadoPor
    }));
  if (mapeamentos.length) {
    await supabase.from("mapeamentos_itens_fornecedores").upsert(mapeamentos, {
      onConflict: "id_fornecedor,codigo_produto_fornecedor"
    });
  }
}

export async function vincularFornecedorNota(formData: FormData) {
  const idNota = texto(formData, "id_nota");
  const idFornecedor = texto(formData, "id_fornecedor");
  if (!isUuid(idNota) || !isUuid(idFornecedor)) retorno(idNota || "invalida", "Selecione um fornecedor válido.", true);
  const { supabase, criadoPor } = await autenticado(idNota);
  const nota = await buscarNotaEmConferencia(supabase, idNota);
  if (!nota) retorno(idNota, "A nota não está disponível para conferência.", true);

  const { data: fornecedor, error } = await supabase
    .from("fornecedores")
    .select("id,cnpj,ativo")
    .eq("id", idFornecedor)
    .maybeSingle();
  if (error || !fornecedor || !fornecedor.ativo) retorno(idNota, "Fornecedor não encontrado ou inativo.", true);
  if (fornecedor.cnpj && fornecedor.cnpj !== nota.fornecedor_cnpj) {
    retorno(idNota, "O CNPJ do fornecedor selecionado é diferente do CNPJ da nota.", true);
  }
  if (!fornecedor.cnpj && nota.fornecedor_cnpj) {
    const { error: erroCnpj } = await supabase.from("fornecedores").update({ cnpj: nota.fornecedor_cnpj }).eq("id", fornecedor.id);
    if (erroCnpj) retorno(idNota, "Não foi possível associar o CNPJ ao fornecedor selecionado.", true);
  }
  const { error: erroNota } = await supabase.from("notas_entrada").update({ id_fornecedor: fornecedor.id }).eq("id", idNota);
  if (erroNota) retorno(idNota, "Não foi possível vincular o fornecedor à nota.", true);
  await memorizarVinculosDaNota(supabase, criadoPor, idNota, fornecedor.id);
  await aplicarMapeamentosDoFornecedor(supabase, idNota, fornecedor.id);
  revalidatePath(`/estoque/notas/${idNota}`);
  retorno(idNota, "Fornecedor vinculado. Mapeamentos conhecidos foram aplicados.");
}

export async function criarFornecedorDaNota(formData: FormData) {
  const idNota = texto(formData, "id_nota");
  if (!isUuid(idNota)) retorno(idNota || "invalida", "Nota inválida.", true);
  const { supabase, criadoPor } = await autenticado(idNota);
  const nota = await buscarNotaEmConferencia(supabase, idNota);
  if (!nota || !nota.fornecedor_cnpj || !/^\d{14}$/.test(nota.fornecedor_cnpj)) {
    retorno(idNota, "A nota não possui um CNPJ válido para criar o fornecedor.", true);
  }

  const nome = decodificarEntidadesXmlBasicas(nota.fornecedor_razao_social?.trim() || `Fornecedor ${nota.fornecedor_cnpj}`);
  const [{ data: porCnpj }, { data: porNome }] = await Promise.all([
    supabase.from("fornecedores").select("id,cnpj").eq("cnpj", nota.fornecedor_cnpj).maybeSingle(),
    supabase.from("fornecedores").select("id,cnpj").eq("nome", nome).maybeSingle()
  ]);
  let idFornecedor = porCnpj?.id ?? porNome?.id ?? null;
  if (!porCnpj && porNome?.cnpj && porNome.cnpj !== nota.fornecedor_cnpj) {
    retorno(idNota, "Já existe um fornecedor com esse nome e outro CNPJ. Faça o vínculo manualmente.", true);
  }

  if (idFornecedor) {
    const { error } = await supabase.from("fornecedores").update({ cnpj: nota.fornecedor_cnpj, ativo: true }).eq("id", idFornecedor);
    if (error) retorno(idNota, "Não foi possível atualizar o fornecedor existente.", true);
  } else {
    const { data: novo, error } = await supabase.from("fornecedores").insert({
      nome,
      cnpj: nota.fornecedor_cnpj,
      observacoes: nota.fornecedor_inscricao_estadual ? `Inscrição estadual: ${nota.fornecedor_inscricao_estadual}` : null
    }).select("id").single();
    if (error || !novo) retorno(idNota, "Não foi possível cadastrar o fornecedor da nota.", true);
    idFornecedor = novo.id;
  }

  const { error: erroNota } = await supabase.from("notas_entrada").update({ id_fornecedor: idFornecedor }).eq("id", idNota);
  if (erroNota) retorno(idNota, "O fornecedor foi criado, mas não pôde ser vinculado à nota.", true);
  await memorizarVinculosDaNota(supabase, criadoPor, idNota, idFornecedor);
  await aplicarMapeamentosDoFornecedor(supabase, idNota, idFornecedor);
  revalidatePath(`/estoque/notas/${idNota}`);
  retorno(idNota, "Fornecedor cadastrado e vinculado à nota.");
}

export async function salvarConferenciaItem(formData: FormData) {
  const idNota = texto(formData, "id_nota");
  const idItemNota = texto(formData, "id_item_nota");
  if (!isUuid(idNota) || !isUuid(idItemNota)) retorno(idNota || "invalida", "Item da nota inválido.", true);
  const { supabase, criadoPor } = await autenticado(idNota);
  const nota = await buscarNotaEmConferencia(supabase, idNota);
  if (!nota) retorno(idNota, "A nota não está disponível para conferência.", true, idItemNota);
  const { data: linha, error: erroLinha } = await supabase
    .from("itens_notas_entrada")
    .select("id,codigo_produto_fornecedor,descricao_produto,unidade_comercial,quantidade_comercial,valor_liquido")
    .eq("id", idItemNota)
    .eq("id_nota_entrada", idNota)
    .maybeSingle();
  if (erroLinha || !linha) retorno(idNota, "Item não encontrado nesta nota.", true, idItemNota);

  const ignorado = texto(formData, "ignorado") === "on";
  if (ignorado) {
    const { error } = await supabase.from("itens_notas_entrada").update({
      ignorado: true,
      id_item: null,
      codigo_unidade_destino: null,
      fator_conversao: 1,
      quantidade_convertida: null,
      custo_unitario_convertido: null
    }).eq("id", idItemNota).eq("id_nota_entrada", idNota);
    if (error) retorno(idNota, "Não foi possível ignorar este item.", true, idItemNota);
    revalidatePath(`/estoque/notas/${idNota}`);
    retorno(idNota, "Item marcado para não entrar no estoque.", false, idItemNota);
  }

  const idItem = texto(formData, "id_item");
  const fator = numero(formData, "fator_conversao");
  if (!isUuid(idItem) || fator === null || fator <= 0) retorno(idNota, "Selecione o item e informe um fator maior que zero.", true, idItemNota);
  const { data: item, error: erroItem } = await supabase
    .from("itens")
    .select("id,codigo_unidade,ativo")
    .eq("id", idItem)
    .maybeSingle();
  if (erroItem || !item || !item.ativo) retorno(idNota, "O item selecionado não existe ou está inativo.", true, idItemNota);
  const unidadeInformada = texto(formData, "codigo_unidade_destino");
  if (unidadeInformada !== item.codigo_unidade) retorno(idNota, "A unidade de destino deve ser a unidade cadastrada no item.", true, idItemNota);

  const quantidadeConvertida = Number(linha.quantidade_comercial) * fator;
  const custoConvertido = quantidadeConvertida > 0 ? Number(linha.valor_liquido) / quantidadeConvertida : null;
  const { error } = await supabase.from("itens_notas_entrada").update({
    id_item: item.id,
    codigo_unidade_destino: item.codigo_unidade,
    fator_conversao: fator,
    quantidade_convertida: quantidadeConvertida,
    custo_unitario_convertido: custoConvertido,
    ignorado: false
  }).eq("id", idItemNota).eq("id_nota_entrada", idNota);
  if (error) retorno(idNota, "Não foi possível salvar o vínculo deste item.", true, idItemNota);

  const erroMapeamento = await memorizarMapeamento(supabase, criadoPor, nota.id_fornecedor, linha, item.id, item.codigo_unidade, fator);
  revalidatePath(`/estoque/notas/${idNota}`);
  retorno(
    idNota,
    erroMapeamento ? "Vínculo salvo, mas o mapeamento automático precisará ser tentado novamente." : "Item vinculado e conversão salva.",
    Boolean(erroMapeamento),
    idItemNota
  );
}

export async function desvincularItemNota(formData: FormData) {
  const idNota = texto(formData, "id_nota");
  const idItemNota = texto(formData, "id_item_nota");
  if (!isUuid(idNota) || !isUuid(idItemNota)) retorno(idNota || "invalida", "Item da nota inválido.", true);
  const { supabase } = await autenticado(idNota);
  const nota = await buscarNotaEmConferencia(supabase, idNota);
  if (!nota) retorno(idNota, "A nota não está disponível para conferência.", true, idItemNota);

  const { data: linha, error: erroLinha } = await supabase
    .from("itens_notas_entrada")
    .select("id,codigo_produto_fornecedor,id_item")
    .eq("id", idItemNota)
    .eq("id_nota_entrada", idNota)
    .maybeSingle();
  if (erroLinha || !linha) retorno(idNota, "Item não encontrado nesta nota.", true, idItemNota);
  if (!linha.id_item) retorno(idNota, "Este item já está sem vínculo.", true, idItemNota);

  if (nota.id_fornecedor && linha.codigo_produto_fornecedor) {
    const { error: erroMapeamento } = await supabase
      .from("mapeamentos_itens_fornecedores")
      .delete()
      .eq("id_fornecedor", nota.id_fornecedor)
      .eq("codigo_produto_fornecedor", linha.codigo_produto_fornecedor);
    if (erroMapeamento) retorno(idNota, "Não foi possível remover o mapeamento automático deste produto.", true, idItemNota);
  }

  const { error } = await supabase.from("itens_notas_entrada").update({
    id_item: null,
    codigo_unidade_destino: null,
    fator_conversao: 1,
    quantidade_convertida: null,
    custo_unitario_convertido: null,
    ignorado: false
  }).eq("id", idItemNota).eq("id_nota_entrada", idNota);
  if (error) retorno(idNota, "Não foi possível desvincular este item.", true, idItemNota);

  revalidatePath(`/estoque/notas/${idNota}`);
  retorno(idNota, "Vínculo removido. Selecione o item correto.", false, idItemNota);
}

export async function criarItemDaNota(formData: FormData) {
  const idNota = texto(formData, "id_nota");
  const idItemNota = texto(formData, "id_item_nota");
  if (!isUuid(idNota) || !isUuid(idItemNota)) retorno(idNota || "invalida", "Item da nota inválido.", true);
  const { supabase, criadoPor } = await autenticado(idNota);
  const nota = await buscarNotaEmConferencia(supabase, idNota);
  if (!nota) retorno(idNota, "A nota não está disponível para conferência.", true, idItemNota);
  const { data: linha } = await supabase
    .from("itens_notas_entrada")
    .select("id,codigo_produto_fornecedor,descricao_produto,unidade_comercial,quantidade_comercial,valor_liquido")
    .eq("id", idItemNota)
    .eq("id_nota_entrada", idNota)
    .maybeSingle();
  if (!linha) retorno(idNota, "Item não encontrado nesta nota.", true, idItemNota);

  const nome = texto(formData, "nome");
  const codigoItem = texto(formData, "codigo_item");
  const codigoGrupo = texto(formData, "codigo_grupo").toUpperCase();
  const codigoUnidade = texto(formData, "codigo_unidade");
  const estoqueMinimo = numero(formData, "estoque_minimo");
  const fator = numero(formData, "fator_conversao");
  if (!nome || !/^\d{4,12}$/.test(codigoItem) || !codigoGrupo || !codigoUnidade || estoqueMinimo === null || fator === null || fator <= 0) {
    retorno(idNota, "Preencha nome, código, grupo, unidade e conversão válidos.", true, idItemNota);
  }

  const [{ data: grupo }, { data: unidade }] = await Promise.all([
    supabase.from("grupos_itens").select("codigo,nome,codigo_categoria,ativo").eq("codigo", codigoGrupo).maybeSingle(),
    supabase.from("unidades").select("codigo").eq("codigo", codigoUnidade).maybeSingle()
  ]);
  if (!grupo?.ativo || !unidade) retorno(idNota, "Grupo ou unidade inválidos.", true, idItemNota);
  const tipo = grupo.codigo_categoria === "EMB" ? "embalagem" : grupo.codigo_categoria === "PA" ? "produto_acabado" : "ingrediente";
  const quantidadeConvertida = Number(linha.quantidade_comercial) * fator;
  const custoUnitario = quantidadeConvertida > 0 ? Number(linha.valor_liquido) / quantidadeConvertida : 0;
  const { data: item, error: erroCriacao } = await supabase.from("itens").insert({
    nome,
    tipo,
    codigo_item: codigoItem,
    codigo_grupo: grupo.codigo,
    categoria: grupo.nome,
    codigo_unidade: codigoUnidade,
    estoque_minimo: estoqueMinimo,
    custo_referencia: custoUnitario,
    observacoes: `Criado durante a conferência da NF ${texto(formData, "numero_nota") || "importada"}.`
  }).select("id").single();
  if (erroCriacao || !item) retorno(idNota, "Não foi possível criar o item. Verifique se o código ou o nome já existem.", true, idItemNota);

  const { error: erroVinculo } = await supabase.from("itens_notas_entrada").update({
    id_item: item.id,
    codigo_unidade_destino: codigoUnidade,
    fator_conversao: fator,
    quantidade_convertida: quantidadeConvertida,
    custo_unitario_convertido: custoUnitario,
    ignorado: false
  }).eq("id", idItemNota).eq("id_nota_entrada", idNota);
  if (erroVinculo) {
    await supabase.from("itens").delete().eq("id", item.id);
    retorno(idNota, "O item não foi criado porque não pôde ser vinculado à nota.", true, idItemNota);
  }
  const erroMapeamento = await memorizarMapeamento(supabase, criadoPor, nota.id_fornecedor, linha, item.id, codigoUnidade, fator);
  revalidatePath(`/estoque/notas/${idNota}`);
  retorno(
    idNota,
    erroMapeamento ? "Item criado e vinculado, mas o mapeamento do fornecedor ficou pendente." : "Item criado, vinculado e memorizado para próximas notas.",
    Boolean(erroMapeamento),
    idItemNota
  );
}

export async function confirmarEntradaNota(formData: FormData) {
  const idNota = texto(formData, "id_nota");
  if (!isUuid(idNota)) retorno(idNota || "invalida", "Nota inválida.", true);

  const { supabase, criadoPor } = await autenticado(idNota);
  const nota = await buscarNotaEmConferencia(supabase, idNota);
  if (!nota) retorno(idNota, "A nota não está disponível para confirmação.", true);
  if (!nota.id_fornecedor) retorno(idNota, "Vincule o fornecedor antes de confirmar a entrada.", true);

  const { data: linhas, error: erroLinhas } = await supabase
    .from("itens_notas_entrada")
    .select("id,numero_item,id_item,codigo_unidade_destino,quantidade_convertida,custo_unitario_convertido,ignorado")
    .eq("id_nota_entrada", idNota)
    .order("numero_item");

  if (erroLinhas || !linhas?.length) retorno(idNota, "Não foi possível carregar os itens da nota.", true);
  const linhasEstoque = linhas.filter((linha) => !linha.ignorado);
  const pendente = linhasEstoque.find((linha) => (
    !linha.id_item
    || !linha.codigo_unidade_destino
    || Number(linha.quantidade_convertida) <= 0
    || linha.custo_unitario_convertido === null
    || Number(linha.custo_unitario_convertido) < 0
  ));
  if (pendente) retorno(idNota, `Resolva o item ${pendente.numero_item} antes de confirmar a entrada.`, true, pendente.id);

  const lotes = linhasEstoque.map((linha) => {
    const codigoLote = texto(formData, `codigo_lote_${linha.id}`);
    const validade = texto(formData, `validade_${linha.id}`);
    if (!codigoLote || codigoLote.length > 80) {
      retorno(idNota, `Informe um código de lote válido para o item ${linha.numero_item}.`, true, linha.id);
    }
    if (validade && !/^\d{4}-\d{2}-\d{2}$/.test(validade)) {
      retorno(idNota, `Informe uma validade válida para o item ${linha.numero_item}.`, true, linha.id);
    }
    return { id_item_nota: linha.id, codigo_lote: codigoLote, validade: validade || null };
  });

  const chavesLotes = new Set<string>();
  for (const [index, lote] of lotes.entries()) {
    const idItem = linhasEstoque[index]?.id_item ?? "";
    const chave = `${idItem}:${lote.codigo_lote.toLocaleLowerCase()}`;
    if (chavesLotes.has(chave)) {
      retorno(idNota, `O lote ${lote.codigo_lote} foi repetido para o mesmo item.`, true, lote.id_item_nota);
    }
    chavesLotes.add(chave);
  }

  const { data: resultado, error } = await supabase.rpc("confirmar_nota_entrada", {
    p_id_nota: idNota,
    p_lotes: lotes,
    p_usuario: criadoPor
  });

  if (error) {
    const codigosEsperados = new Set(["22023", "23505", "40001", "42501", "P0002"]);
    retorno(
      idNota,
      codigosEsperados.has(error.code ?? "") ? error.message : "Não foi possível confirmar a entrada. Nenhum saldo foi alterado.",
      true
    );
  }

  const total = typeof resultado === "object" && resultado && "lotes_criados" in resultado
    ? Number(resultado.lotes_criados)
    : lotes.length;
  revalidatePath("/estoque");
  revalidatePath("/estoque/notas");
  revalidatePath(`/estoque/notas/${idNota}`);
  retorno(idNota, `Entrada confirmada: ${total} ${total === 1 ? "lote criado" : "lotes criados"} e estoque atualizado.`);
}

export async function reverterEntradaNota(formData: FormData) {
  const idNota = texto(formData, "id_nota");
  const motivo = texto(formData, "motivo");
  if (!isUuid(idNota)) retorno(idNota || "invalida", "Nota inválida.", true);
  if (motivo.length < 10 || motivo.length > 500) {
    retorno(idNota, "Informe um motivo entre 10 e 500 caracteres para o estorno.", true);
  }

  const { supabase, criadoPor } = await autenticado(idNota);
  const { data: resultado, error } = await supabase.rpc("reverter_nota_entrada", {
    p_id_nota: idNota,
    p_motivo: motivo,
    p_usuario: criadoPor
  });

  if (error) {
    const codigosEsperados = new Set(["22023", "23505", "40001", "42501", "P0002"]);
    retorno(
      idNota,
      codigosEsperados.has(error.code ?? "") ? error.message : "Não foi possível estornar a entrada. Nenhum saldo foi alterado.",
      true
    );
  }

  const total = typeof resultado === "object" && resultado && "movimentacoes_criadas" in resultado
    ? Number(resultado.movimentacoes_criadas)
    : 0;
  revalidatePath("/estoque");
  revalidatePath("/estoque/notas");
  revalidatePath(`/estoque/notas/${idNota}`);
  retorno(idNota, `Entrada estornada: ${total} ${total === 1 ? "movimentação inversa registrada" : "movimentações inversas registradas"}.`);
}
