"use client";

import { Icon } from "@/components/icon";

export function ImprimirRelatorio() {
  return <button className="button secondary" type="button" onClick={() => window.print()}><Icon name="print" /> Imprimir relatório</button>;
}
