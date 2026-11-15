"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { converterCustoUnitario, converterQuantidadeUnidade, fatorQuantidadeEntreUnidades, type UnidadeConversao } from "@/lib/unit-conversion";

const tiposPermitidos = new Set(["ingrediente", "embalagem", "produto_acabado"]);
const tiposImagemPermitidos = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const bucketImagens = "imagens-itens";
const tamanhoMaximoImagem = 5 * 1024 * 1024;

function texto(formData: FormData, name: string) {
  const value = formData.get(name);
  return typeof value === "string" ? value.trim() : "";
}

function numero(formData: FormData, name: string, allowEmpty = false) {
  const value = texto(formData, name).replace(",", ".");
  if (!value && allowEmpty) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function feedback(message: string, error = false, options?: { busca?: string; grupo?: string; status?: string; ancora?: string }): never {
  const params = new URLSearchParams(error ? { error: message } : { message });
  if (options?.busca) params.set("q", options.busca);
  if (options?.grupo) params.set("grupo", options.grupo);
  if (options?.status) params.set("status", options.status);
  const ancora = options?.ancora ? `#item-${encodeURIComponent(options.ancora)}` : "";
  redirect(`/cadastros/itens?${params.toString()}${ancora}`);
}

function arquivoImagem(formData: FormData) {
  const value = formData.get("imagem");
  if (!(value instanceof File) || value.size === 0) return null;
  if (!tiposImagemPermitidos.has(value.type) || value.size > tamanhoMaximoImagem) {
    feedback("A imagem deve ser JPG, PNG, WEBP ou GIF e ter no máximo 5 MB.", true);
  }
  return value;
}

async function enviarImagem(supabase: Awaited<ReturnType<typeof createClient>>, idItem: string, arquivo: File) {
  const extensao = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" } as Record<string, string>)[arquivo.type];
  const caminho = `${idItem}/imagem.${extensao}`;
  const { error } = await supabase.storage.from(bucketImagens).upload(caminho, arquivo, { upsert: true, contentType: arquivo.type, cacheControl: "3600" });
  if (error) return null;
  return supabase.storage.from(bucketImagens).getPublicUrl(caminho).data.publicUrl;
}

async function autenticado() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login?next=%2Fcadastros%2Fitens");
  return supabase;
}

async function dadosItem(supabase: Awaited<ReturnType<typeof createClient>>, formData: FormData) {
  const nome = texto(formData, "nome");
  const tipo = texto(formData, "tipo");
  const codigoItem = texto(formData, "codigo_item").toUpperCase();
  const codigoGrupo = texto(formData, "codigo_grupo").toUpperCase();
  const codigoUnidade = texto(formData, "codigo_unidade");
  const estoqueMinimo = numero(formData, "estoque_minimo");
  const custoReferencia = numero(formData, "custo_referencia", true);

  if (!nome || !tiposPermitidos.has(tipo) || !/^\d{4,12}$/.test(codigoItem) || !/^[A-Z0-9][A-Z0-9_-]{1,20}$/.test(codigoGrupo) || !codigoUnidade || estoqueMinimo === null || (texto(formData, "custo_referencia") && custoReferencia === null)) {
    feedback("Preencha nome, código do item, grupo, unidade e valores válidos.", true);
  }

  const [{ data: grupo, error: erroGrupo }, { data: unidade, error: erroUnidade }] = await Promise.all([
    supabase.from("grupos_itens").select("codigo,nome,codigo_categoria").eq("codigo", codigoGrupo).eq("ativo", true).maybeSingle(),
    supabase.from("unidades").select("codigo").eq("codigo", codigoUnidade).maybeSingle()
  ]);
  const categoriaEsperada = tipo === "ingrediente" ? "ING" : tipo === "embalagem" ? "EMB" : "PA";
  if (erroGrupo || !grupo || grupo.codigo_categoria !== categoriaEsperada) feedback("Selecione um grupo compatível com o tipo do item.", true);
  if (erroUnidade || !unidade) feedback("Selecione uma unidade de medida válida.", true);

  return { nome, tipo, codigo_item: codigoItem, codigo_grupo: codigoGrupo, categoria: grupo.nome, codigo_unidade: codigoUnidade, estoque_minimo: estoqueMinimo, custo_referencia: custoReferencia, observacoes: texto(formData, "observacoes") || null };
}

export async function criarItem(formData: FormData) {
  const supabase = await autenticado();
  const dados = await dadosItem(supabase, formData);
  const arquivo = arquivoImagem(formData);
  const { data: item, error } = await supabase.from("itens").insert(dados).select("id").single();
  if (error || !item) feedback("Não foi possível criar o item. Confira se nome, tipo e unidade estão corretos.", true);
  if (arquivo) {
    const imagemUrl = await enviarImagem(supabase, item.id, arquivo);
    if (!imagemUrl) {
      await supabase.from("itens").delete().eq("id", item.id);
      feedback("O item não foi criado porque o upload da imagem falhou.", true);
    }
    const { error: erroImagem } = await supabase.from("itens").update({ imagem_url: imagemUrl }).eq("id", item.id);
    if (erroImagem) feedback("O item foi criado, mas não foi possível salvar a imagem.", true);
  }
  feedback("Item criado com sucesso.");
}

export async function editarItem(formData: FormData) {
  const id = texto(formData, "id");
  if (!isUuid(id)) feedback("Item inválido.", true);
  const supabase = await autenticado();
  let dados = await dadosItem(supabase, formData);
  const { data: atual, error: erroAtual } = await supabase
    .from("itens")
    .select("codigo_item,imagem_url,codigo_unidade,estoque_minimo,custo_referencia")
    .eq("id", id)
    .maybeSingle();
  if (erroAtual || !atual || atual.codigo_item !== dados.codigo_item) feedback("O código do item é uma referência fixa e não pode ser alterado.", true);

  if (atual.codigo_unidade !== dados.codigo_unidade) {
    const { data: unidades, error: erroUnidades } = await supabase
      .from("unidades")
      .select("codigo,tipo,unidade_base,fator_para_base")
      .in("codigo", [atual.codigo_unidade, dados.codigo_unidade]);
    const origem = unidades?.find((unidade) => unidade.codigo === atual.codigo_unidade) as UnidadeConversao | undefined;
    const destino = unidades?.find((unidade) => unidade.codigo === dados.codigo_unidade) as UnidadeConversao | undefined;
    const fator = origem && destino ? fatorQuantidadeEntreUnidades(origem, destino) : null;
    if (erroUnidades || !origem || !destino || fator === null) feedback("A nova unidade não é compatível com a unidade atual do item.", true);

    const minimoAtual = Number(atual.estoque_minimo);
    const custoAtual = atual.custo_referencia === null ? null : Number(atual.custo_referencia);
    const minimoNaoConvertido = Math.abs(dados.estoque_minimo - minimoAtual) < 0.0000001;
    const custoNaoConvertido = custoAtual !== null
      && dados.custo_referencia !== null
      && Math.abs(dados.custo_referencia - custoAtual) < 0.0000001;

    dados = {
      ...dados,
      estoque_minimo: minimoNaoConvertido
        ? converterQuantidadeUnidade(minimoAtual, origem, destino) ?? dados.estoque_minimo
        : dados.estoque_minimo,
      custo_referencia: custoNaoConvertido
        ? converterCustoUnitario(custoAtual, origem, destino)
        : dados.custo_referencia
    };
  }

  const arquivo = arquivoImagem(formData);
  const imagemUrl = arquivo ? await enviarImagem(supabase, id, arquivo) : atual.imagem_url;
  if (arquivo && !imagemUrl) feedback("Não foi possível atualizar a imagem do item.", true);
  const { data: resultado, error } = await supabase.rpc("atualizar_item_com_conversao", {
    p_id_item: id,
    p_nome: dados.nome,
    p_tipo: dados.tipo,
    p_codigo_grupo: dados.codigo_grupo,
    p_codigo_unidade: dados.codigo_unidade,
    p_estoque_minimo: dados.estoque_minimo,
    p_custo_referencia: dados.custo_referencia,
    p_observacoes: dados.observacoes,
    p_imagem_url: imagemUrl
  });
  if (error) {
    const codigosEsperados = new Set(["22023", "23505", "42501", "P0002"]);
    feedback(codigosEsperados.has(error.code ?? "") ? error.message : "Não foi possível atualizar o item. Nenhum valor de estoque foi alterado.", true);
  }
  const unidadeAnterior = typeof resultado === "object" && resultado && "unidade_anterior" in resultado
    ? String(resultado.unidade_anterior)
    : atual.codigo_unidade;
  feedback(unidadeAnterior === dados.codigo_unidade
    ? "Item atualizado com sucesso."
    : `Item atualizado e valores convertidos de ${unidadeAnterior} para ${dados.codigo_unidade}.`);
}

export async function alternarItem(formData: FormData) {
  const id = texto(formData, "id");
  if (!isUuid(id)) feedback("Item inválido.", true);
  const supabase = await autenticado();
  const ativo = texto(formData, "ativo") === "true";
  const { error } = await supabase.from("itens").update({ ativo }).eq("id", id);
  if (error) feedback("Não foi possível alterar o status do item.", true);
  feedback(ativo ? "Item reativado." : "Item inativado.", false, { busca: texto(formData, "q"), grupo: texto(formData, "grupo"), status: texto(formData, "status"), ancora: id });
}
