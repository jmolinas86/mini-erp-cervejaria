"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { DadosVenda, PreviaVenda } from "./modelo";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const errosConhecidos = new Set(["P0001", "P0002", "22023", "42501", "22008"]);

function texto(form: FormData, campo: string) {
  const valor = form.get(campo);
  return typeof valor === "string" ? valor.trim() : "";
}

function lerVenda(form: FormData) {
  const dados: DadosVenda = {
    brassagem: texto(form, "brassagem"),
    formato: texto(form, "formato"),
    quantidade: texto(form, "quantidade"),
    preco: texto(form, "preco").replace(",", "."),
    data: texto(form, "data"),
    cliente: texto(form, "cliente"),
  };
  const quantidade = Number(dados.quantidade);
  if (!uuid.test(dados.brassagem) || !uuid.test(dados.formato) ||
      !/^\d{1,10}$/.test(dados.quantidade) || quantidade < 1 || quantidade > 2147483647 ||
      !/^\d{1,10}(?:\.\d{1,2})?$/.test(dados.preco) || !/^\d{4}-\d{2}-\d{2}$/.test(dados.data) ||
      dados.cliente.length > 120) return null;
  return {
    dados,
    parametros: {
      p_brassagem: dados.brassagem,
      p_formato: dados.formato,
      p_quantidade: quantidade,
      p_preco: dados.preco,
    },
  };
}

async function autenticado() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) redirect("/login?next=%2Fvendas");
  return supabase;
}

function mensagemErro(error: { code: string; message: string } | null, fallback: string) {
  if (error?.code === "40P01" || error?.code === "40001") return "O estoque foi alterado ao mesmo tempo. Atualize a prévia e tente novamente.";
  return error && errosConhecidos.has(error.code) ? error.message : fallback;
}

export type EstadoPrevia =
  | { erro: string }
  | { previa: PreviaVenda; dados: DadosVenda; id: string }
  | null;

export async function gerarPrevia(_estado: EstadoPrevia, form: FormData): Promise<EstadoPrevia> {
  const supabase = await autenticado();
  const venda = lerVenda(form);
  if (!venda) return { erro: "Confira a brassagem, formato, quantidade, preço e data." };
  const { data, error } = await supabase.rpc("previa_venda", venda.parametros);
  if (error || !data) return { erro: mensagemErro(error, "Não foi possível calcular a prévia.") };
  return { previa: data as PreviaVenda, dados: venda.dados, id: randomUUID() };
}

type EstadoVenda = { erro: string } | null;

export async function confirmarVenda(_estado: EstadoVenda, form: FormData): Promise<EstadoVenda> {
  const supabase = await autenticado();
  const venda = lerVenda(form);
  const id = texto(form, "id");
  const chave = texto(form, "chave");
  if (!venda || !uuid.test(id) || !/^[0-9a-f]{32}$/.test(chave)) return { erro: "Gere uma nova prévia para confirmar esta venda." };

  const { error } = await supabase.rpc("confirmar_venda", {
    ...venda.parametros,
    p_id: id,
    p_chave: chave,
    p_data: venda.dados.data,
    p_cliente: venda.dados.cliente || null,
  });
  if (error) return { erro: mensagemErro(error, "Não foi possível confirmar a venda.") };
  revalidatePath("/vendas");
  revalidatePath("/estoque");
  revalidatePath("/");
  redirect(`/vendas?confirmada=${id}#historico-vendas`);
}

export async function cancelarVenda(_estado: EstadoVenda, form: FormData): Promise<EstadoVenda> {
  const supabase = await autenticado();
  const id = texto(form, "id");
  const motivo = texto(form, "motivo");
  if (!uuid.test(id) || motivo.length < 3 || motivo.length > 500) return { erro: "Informe um motivo de 3 a 500 caracteres." };
  const { error } = await supabase.rpc("cancelar_venda", { p_id: id, p_motivo: motivo });
  if (error) return { erro: mensagemErro(error, "Não foi possível cancelar a venda.") };
  revalidatePath("/vendas");
  revalidatePath("/estoque");
  revalidatePath("/");
  const pagina = texto(form, "pagina");
  const query = new URLSearchParams({ cancelada: id });
  if (/^\d{1,6}$/.test(pagina)) query.set("pagina", pagina);
  redirect(`/vendas?${query}#historico-vendas`);
}
