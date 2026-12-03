"use client";

import { Icon } from "@/components/icon";
import { reverterEntradaNota } from "@/app/estoque/notas/[id]/actions";
import type { FormEvent } from "react";
import { useState } from "react";
import { useFormStatus } from "react-dom";

function ReversalButton() {
  const { pending } = useFormStatus();

  return (
    <button className="button danger invoice-reversal-submit" type="submit" disabled={pending}>
      {pending ? "Estornando entrada..." : "Confirmar estorno"}
    </button>
  );
}

export function InvoiceReversalForm({ idNota, numeroNota }: { idNota: string; numeroNota: string | null }) {
  const [aberto, setAberto] = useState(false);

  function confirmar(event: FormEvent<HTMLFormElement>) {
    if (!window.confirm(`Estornar a entrada da NF ${numeroNota ?? "sem número"}?\n\nO movimento original será preservado e o sistema criará saídas de ajuste nos mesmos lotes.`)) {
      event.preventDefault();
    }
  }

  return (
    <>
      <button className="button secondary invoice-reversal-open" type="button" onClick={() => setAberto(true)}>
        <Icon name="undo" /> Estornar entrada
      </button>

      {aberto ? (
        <div className="item-modal-backdrop invoice-reversal-backdrop" onMouseDown={(event) => {
          if (event.currentTarget === event.target) setAberto(false);
        }}>
          <section className="item-edit-modal invoice-reversal-modal" role="dialog" aria-modal="true" aria-labelledby="estornar-nota-titulo">
            <div className="item-modal-header">
              <div>
                <p className="eyebrow">Ação de auditoria</p>
                <h2 id="estornar-nota-titulo">Estornar entrada da NF {numeroNota ?? "—"}</h2>
                <p className="intro">O lançamento original será mantido e novas movimentações inversas serão registradas.</p>
              </div>
              <button className="item-modal-close" type="button" aria-label="Fechar estorno" onClick={() => setAberto(false)}><Icon name="close" /></button>
            </div>

            <div className="invoice-reversal-warning">
              <strong>Atenção</strong>
              <p>O estorno só será permitido se todos os lotes ainda possuírem saldo suficiente para retirar a quantidade recebida nesta nota.</p>
            </div>

            <form action={reverterEntradaNota} onSubmit={confirmar}>
              <input type="hidden" name="id_nota" value={idNota} />
              <label className="form-field form-field-wide">
                <span>Motivo do estorno *</span>
                <textarea name="motivo" minLength={10} maxLength={500} rows={4} placeholder="Ex.: nota importada com fornecedor ou quantidades incorretas" required autoFocus />
                <small>Informe entre 10 e 500 caracteres. O motivo ficará no histórico da nota.</small>
              </label>
              <div className="form-actions">
                <ReversalButton />
                <button className="button secondary" type="button" onClick={() => setAberto(false)}>Cancelar</button>
              </div>
            </form>
          </section>
        </div>
      ) : null}
    </>
  );
}
