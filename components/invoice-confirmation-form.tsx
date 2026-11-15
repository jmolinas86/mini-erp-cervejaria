"use client";

import { confirmarEntradaNota } from "@/app/estoque/notas/[id]/actions";
import type { FormEvent } from "react";
import { useFormStatus } from "react-dom";

export type LinhaConfirmacaoNota = {
  id: string;
  numero: number;
  descricao: string;
  item: string;
  quantidade: string;
  custo: string;
  loteSugerido: string;
};

function ConfirmButton({ quantidade }: { quantidade: number }) {
  const { pending } = useFormStatus();

  return (
    <button className="button primary invoice-confirm-button" type="submit" disabled={pending}>
      {pending ? "Confirmando entrada..." : `Confirmar entrada${quantidade ? ` · ${quantidade} ${quantidade === 1 ? "lote" : "lotes"}` : ""}`}
    </button>
  );
}

export function InvoiceConfirmationForm({
  idNota,
  numeroNota,
  linhas
}: {
  idNota: string;
  numeroNota: string | null;
  linhas: LinhaConfirmacaoNota[];
}) {
  function confirmar(event: FormEvent<HTMLFormElement>) {
    const resumo = linhas.length
      ? `${linhas.length} ${linhas.length === 1 ? "lote será criado" : "lotes serão criados"} e o estoque será atualizado.`
      : "Nenhum lote será criado, pois todos os itens foram ignorados.";
    if (!window.confirm(`Confirmar a entrada da NF ${numeroNota ?? "sem número"}?\n\n${resumo}\nEssa operação não poderá ser editada pela conferência.`)) {
      event.preventDefault();
    }
  }

  return (
    <section className="invoice-phase4-card ready invoice-confirmation-card">
      <form action={confirmarEntradaNota} onSubmit={confirmar}>
        <input type="hidden" name="id_nota" value={idNota} />
        <div className="invoice-confirmation-heading">
          <span aria-hidden="true">✓</span>
          <div>
            <h2>Conferência concluída</h2>
            <p>Informe o lote de cada item. A validade é opcional.</p>
          </div>
        </div>

        {linhas.length ? (
          <div className="invoice-lot-list">
            <div className="invoice-lot-list-head" aria-hidden="true">
              <span>#</span><span>Item</span><span>Entrada</span><span>Código do lote *</span><span>Validade</span>
            </div>
            {linhas.map((linha) => (
              <div className="invoice-lot-row" key={linha.id}>
                <span className="invoice-line-number">{linha.numero}</span>
                <span className="invoice-lot-item"><strong>{linha.item}</strong><small>{linha.descricao}</small></span>
                <span className="invoice-lot-values"><strong>{linha.quantidade}</strong><small>{linha.custo}</small></span>
                <label className="invoice-lot-field"><span>Código do lote *</span><input name={`codigo_lote_${linha.id}`} defaultValue={linha.loteSugerido} maxLength={80} aria-label={`Código do lote para ${linha.item}`} required /></label>
                <label className="invoice-lot-field"><span>Validade</span><input name={`validade_${linha.id}`} type="date" aria-label={`Validade do lote para ${linha.item}`} /></label>
              </div>
            ))}
          </div>
        ) : (
          <p className="invoice-no-lots">Todos os itens foram ignorados. A nota será confirmada sem movimentar o estoque.</p>
        )}

        <div className="invoice-confirmation-footer">
          <span>Uma confirmação cria os lotes e as movimentações em uma única operação.</span>
          <ConfirmButton quantidade={linhas.length} />
        </div>
      </form>
    </section>
  );
}
