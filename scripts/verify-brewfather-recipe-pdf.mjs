import assert from "node:assert/strict";
import { interpretarReceita } from "../lib/brewfather/recipe-pdf.ts";

function proximo(receita, nome) {
  const ingrediente = receita.ingredientes.find((item) => item.nome === nome);
  assert.ok(ingrediente, `Ingrediente não encontrado: ${nome}`);
  return ingrediente;
}

function aproximado(valor, esperado) {
  assert.ok(Math.abs(valor - esperado) < 0.000001, `Esperado ${esperado}, recebido ${valor}`);
}

const layoutModerno = `
Immigrant AMBER LAGER
International Amber Lager
5.4% ABV
Equipment & Process
Batch Volume: 24 L
Vitals
Original Gravity:1.050 / 12.3 °PFinal Gravity:1.009 / 2.3 °P
IBU:19BU/GU:0.37
Malts (5.54 kg)
3.38 kg (61.0%) — Agraria Malte Pilsen — Grain — 3.5 EBC
1.64 kg (29.6%) — Agraria Malte Vienna — Grain — 8 EBC
310 g (5.6%) — Weyermann Caramunich II — Grain — 124 EBC
170 g (3.1%) — Weyermann Carahell — Grain — 25.5 EBC
40 g (0.7%) — Weyermann Carafa II — Grain — 820 EBC
Hops (76.7 g)
16.7 g (5 IBU) — Hersbrucker 2.75% — Boil — 60 minutos
21.8 g (12 IBU) — Saaz 6.4% — Boil — 31 minutos
38.2 g (2 IBU) — Hersbrucker 2.75% — Aroma — 14 minutos
Miscs
3.688 g — Calcium Chloride (CaCl2) — Mash
1.07 g — Epsom Salt (MgSO4) — Mash
1.8 g — Gypsum (CaSO4) — Mash
2.15 ml — Lactic Acid 85% — Mash
1.232 g — Calcium Chloride (CaCl2) — Sparge
0.36 g — Epsom Salt (MgSO4) — Sparge
0.6 g — Gypsum (CaSO4) — Sparge
Yeast
1 pkg — Pinnacle Heritage Pilsner 81%
Fermentation
Primary — 10 °C — 9 dias
`;

const moderno = interpretarReceita(layoutModerno);
assert.equal(moderno.nome, "Immigrant AMBER LAGER");
assert.equal(moderno.estilo, "International Amber Lager");
assert.equal(moderno.volumeLitros, 24);
assert.equal(moderno.og, 1.05);
assert.equal(moderno.fg, 1.009);
assert.equal(moderno.abv, 5.4);
assert.equal(moderno.ibu, 19);
assert.equal(moderno.ingredientes.length, 12);
aproximado(proximo(moderno, "Hersbrucker").quantidade, 54.9);
aproximado(proximo(moderno, "Calcium Chloride (CaCl2)").quantidade, 4.92);
assert.equal(proximo(moderno, "Lactic Acid 85%").unidade, "ml");
assert.equal(proximo(moderno, "Pinnacle Heritage Pilsner").unidade, "pct");

const layoutLegado = `
Generated 2026-09-23T12:44:17-03:00 - Brewfather - https://web.brewfather.app
CREAM ALE ajustada (V2) - 4.9%
Cream Ale
IBU                   : 12 (Tinseth)
Densidade Original    : 1.047 / 11.6 °P
Densidade Final       : 1.010 / 2.6 °P
Volume do Lote    : 38 L
Fermentáveis (7.99 kg)
6.3 kg - Malte Pilsen 3.5 EBC (78.9%)
1 kg - Malte Pale Ale 6 EBC (12.5%)
400 g - Corn, Flaked 2.6 EBC (5%)
290 g - Chateau Melano 80 EBC (3.6%)
Lúpulos (53 g)
50 min - 12 g - Saaz - 6.3% (5 IBU)
30 min - 21 g - Saaz - 6.3% (6 IBU)
10 min 85 °C - 20 g - Saaz - 6.2% (1 IBU)
Diversos
Mostura - 6.53 g - Calcium Chloride (CaCl2)
Mostura - 1.63 g - Epsom Salt (MgSO4)
Mostura - 3.61 g - Gypsum (CaSO4)
Mostura - 2 ml - Lactic Acid 85%
Lavagem - 3.07 g - Calcium Chloride (CaCl2)
Lavagem - 0.77 g - Epsom Salt (MgSO4)
Lavagem - 1.69 g - Gypsum (CaSO4)
Levedura
1.2 pct - AEB Fermoale AY4
`;

const legado = interpretarReceita(layoutLegado);
assert.equal(legado.nome, "CREAM ALE ajustada (V2)");
assert.equal(legado.estilo, "Cream Ale");
assert.equal(legado.volumeLitros, 38);
assert.equal(legado.og, 1.047);
assert.equal(legado.fg, 1.01);
assert.equal(legado.abv, 4.9);
assert.equal(legado.ibu, 12);
assert.equal(legado.ingredientes.length, 10);
aproximado(proximo(legado, "Saaz").quantidade, 53);
aproximado(proximo(legado, "Calcium Chloride (CaCl2)").quantidade, 9.6);
assert.equal(proximo(legado, "Lactic Acid 85%").unidade, "ml");

console.log("Importador de receitas validado nos layouts legado e atual do Brewfather.");
