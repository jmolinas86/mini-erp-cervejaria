"use client";

import { Icon } from "@/components/icon";
import { useActionState, useState } from "react";
import { corrigirVolumeFinal } from "./actions";

const litros = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });

export function CorrigirVolumeFinal({ idBrassagem, volume }: { idBrassagem: string; volume: number }) {
  const [erro, executar, pendente] = useActionState(corrigirVolumeFinal, null);
  const [novo, setNovo] = useState(String(volume).replace(".", ","));
  const [motivo, setMotivo] = useState("");
  const [confirmado, setConfirmado] = useState(false);

  return (
    <details className="brew-volume-correction">
      <summary className="button secondary brew-action-button"><Icon name="edit" /> Editar volume final</summary>
      <form action={executar} aria-describedby="aviso-volume-final">
        <fieldset className="brew-volume-fields" disabled={pendente}>
          <input type="hidden" name="id_brassagem" value={idBrassagem} />
          <input type="hidden" name="volume_anterior" value={volume} />
          <p className="brew-volume-warning" id="aviso-volume-final">
            Volume registrado <strong>{litros.format(volume)} L</strong>. A correção atualiza o saldo para novas vendas e o custo por litro.
          </p>
          <label className="form-field">
            <span>Novo volume final (L)</span>
            <input
              name="volume_novo"
              inputMode="decimal"
              pattern="[0-9]{1,9}([.,][0-9]{1,3})?"
              maxLength={13}
              required
              value={novo}
              onChange={(event) => { setNovo(event.target.value); setConfirmado(false); }}
            />
          </label>
          <label className="form-field">
            <span>Motivo da correção</span>
            <textarea name="motivo" minLength={3} maxLength={500} rows={2} required value={motivo} onChange={(event) => setMotivo(event.target.value)} />
          </label>
          <label className="brew-volume-confirmation">
            <input name="confirmacao" value="sim" type="checkbox" required checked={confirmado} onChange={(event) => setConfirmado(event.target.checked)} />
            <span>Confirmo a alteração do volume final.</span>
          </label>
          {erro ? <p className="form-message error" role="alert">{erro}</p> : null}
          <button type="submit" className="button primary brew-action-button">{pendente ? "Salvando…" : "Salvar correção"}</button>
        </fieldset>
      </form>
    </details>
  );
}
