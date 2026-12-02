"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

const caminho = "/cadastros/formatos-venda";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function texto(formData: FormData, campo: string) {
  const valor = formData.get(campo);
  return typeof valor === "string" ? valor.trim() : "";
}

function voltar(mensagem: string, erro = false, id?: string, secao?: "componentes" | "formato"): never {
  const query = new URLSearchParams({ [erro ? "erro" : "mensagem"]: mensagem });
  if (id) query.set("formato", id);
  else if (secao === "formato") query.set("novo", "1");
  if (!erro) revalidatePath(caminho);
  redirect(`${caminho}?${query}${secao ? `#${secao}` : ""}`);
}

async function autenticar() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect(`/login?next=${encodeURIComponent(caminho)}`);
  return supabase;
}

export async function salvarFormato(formData: FormData) {
  const supabase = await autenticar();
  const id = texto(formData, "id_formato_venda");
  const nome = texto(formData, "nome");
  const volumeTexto = texto(formData, "volume_ml");
  const volume = Number(volumeTexto);

  if (id && !uuid.test(id)) voltar("Formato inválido.", true);
  if (!nome || nome.length > 100 || !/^\d+$/.test(volumeTexto) || volume < 1 || volume > 2147483647) {
    voltar("Informe um nome e um volume inteiro em mL maior que zero.", true, id, "formato");
  }

  const campos = { nome, volume_ml: volume };
  const consulta = id
    ? supabase.from("formatos_venda").update(campos).eq("id", id)
    : supabase.from("formatos_venda").insert(campos);
  const { data, error } = await consulta.select("id").single();
  if (error?.code === "23505") voltar("Já existe um formato com esse nome.", true, id, "formato");
  if (!data || error) voltar("Não foi possível salvar o formato.", true, id, "formato");
  voltar(id ? "Formato atualizado." : "Formato cadastrado. Você já pode vincular os componentes.", false, data.id);
}

export async function alternarFormato(formData: FormData) {
  const supabase = await autenticar();
  const id = texto(formData, "id_formato_venda");
  const status = texto(formData, "ativo");
  if (!uuid.test(id) || !["true", "false"].includes(status)) voltar("Formato inválido.", true);

  const ativo = status === "true";
  const { data, error } = await supabase.from("formatos_venda").update({ ativo }).eq("id", id).select("id").single();
  if (!data || error) voltar("Não foi possível alterar o status.", true, id);
  voltar(ativo ? "Formato reativado." : "Formato inativado.", false, id);
}

export async function salvarComponente(formData: FormData) {
  const supabase = await autenticar();
  const idFormato = texto(formData, "id_formato_venda");
  const idItem = texto(formData, "id_item");
  const editar = texto(formData, "editar") === "1";
  const quantidade = texto(formData, "quantidade").replace(",", ".");
  if (!uuid.test(idFormato)) voltar("Formato inválido.", true);
  if (!uuid.test(idItem) || !/^\d{1,9}(\.\d{1,3})?$/.test(quantidade) || Number(quantidade) <= 0) {
    voltar("Selecione um item e informe uma quantidade maior que zero, com até três casas decimais.", true, idFormato, "componentes");
  }

  if (editar) {
    const { data, error } = await supabase.from("componentes_formatos_venda")
      .update({ quantidade }).eq("id_formato_venda", idFormato).eq("id_item", idItem).select("id_item").single();
    if (!data || error) voltar("Não foi possível atualizar a quantidade.", true, idFormato, "componentes");
    voltar("Quantidade atualizada.", false, idFormato, "componentes");
  }

  const { data: item } = await supabase.from("itens").select("codigo_unidade")
    .eq("id", idItem).eq("tipo", "embalagem").eq("ativo", true).maybeSingle();
  if (!item) voltar("Selecione um item ativo do tipo Embalagem.", true, idFormato, "componentes");

  const { error } = await supabase.from("componentes_formatos_venda").insert({
    id_formato_venda: idFormato,
    id_item: idItem,
    codigo_unidade: item.codigo_unidade,
    quantidade,
  });
  if (error?.code === "23505") voltar("Esse item já está vinculado. Use a edição para ajustar a quantidade.", true, idFormato, "componentes");
  if (error) voltar("Não foi possível vincular o componente. Confira se o item continua disponível.", true, idFormato, "componentes");
  voltar("Componente vinculado.", false, idFormato, "componentes");
}

export async function desvincularComponente(formData: FormData) {
  const supabase = await autenticar();
  const idFormato = texto(formData, "id_formato_venda");
  const idItem = texto(formData, "id_item");
  if (!uuid.test(idFormato)) voltar("Formato inválido.", true);
  if (!uuid.test(idItem)) voltar("Componente inválido.", true, idFormato, "componentes");

  const { data, error } = await supabase.from("componentes_formatos_venda")
    .delete().eq("id_formato_venda", idFormato).eq("id_item", idItem).select("id_item").maybeSingle();
  if (!data || error) voltar("Não foi possível desvincular o componente.", true, idFormato, "componentes");
  voltar("Componente desvinculado.", false, idFormato, "componentes");
}
