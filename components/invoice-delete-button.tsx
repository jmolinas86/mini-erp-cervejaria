"use client";

import { excluirNotaEntrada } from "@/app/estoque/notas/actions";
import type { FormEvent } from "react";
import { useFormStatus } from "react-dom";

function DeleteButton({ descricao }: { descricao: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      className="invoice-delete-button"
      type="submit"
      disabled={pending}
      aria-label={`Excluir ${descricao}`}
      title="Excluir nota"
    >
      <img src="/icons/hopflow-trash.png" alt="" aria-hidden="true" />
      <span>{pending ? "Excluindo..." : "Excluir"}</span>
    </button>
  );
}

export function InvoiceDeleteButton({
  id,
  numero,
  fornecedor
}: {
  id: string;
  numero: string | null;
  fornecedor: string | null;
}) {
  const descricao = `NF ${numero ?? "sem número"}${fornecedor ? ` de ${fornecedor}` : ""}`;

  function confirmar(event: FormEvent<HTMLFormElement>) {
    const confirmado = window.confirm(
      `Excluir a ${descricao}?\n\nA nota, todos os itens importados e o XML original serão apagados. Essa ação não pode ser desfeita.`
    );
    if (!confirmado) event.preventDefault();
  }

  return (
    <form action={excluirNotaEntrada} onSubmit={confirmar} className="invoice-delete-form">
      <input type="hidden" name="id_nota" value={id} />
      <DeleteButton descricao={descricao} />
    </form>
  );
}
