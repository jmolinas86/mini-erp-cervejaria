import assert from "node:assert/strict";
import { converterCustoUnitario, converterQuantidadeUnidade, fatorQuantidadeEntreUnidades } from "../lib/unit-conversion.ts";

const grama = { codigo: "g", tipo: "mass", unidade_base: "kg", fator_para_base: 0.001 };
const quilograma = { codigo: "kg", tipo: "mass", unidade_base: "kg", fator_para_base: 1 };
const mililitro = { codigo: "ml", tipo: "volume", unidade_base: "l", fator_para_base: 0.001 };
const litro = { codigo: "l", tipo: "volume", unidade_base: "l", fator_para_base: 1 };

assert.equal(fatorQuantidadeEntreUnidades(grama, quilograma), 0.001);
assert.equal(converterQuantidadeUnidade(1000, grama, quilograma), 1);
assert.equal(converterCustoUnitario(0.008, grama, quilograma), 8);
assert.equal(converterQuantidadeUnidade(2.5, quilograma, grama), 2500);
assert.equal(converterCustoUnitario(8, quilograma, grama), 0.008);
assert.equal(converterQuantidadeUnidade(1000, mililitro, litro), 1);
assert.equal(converterCustoUnitario(0.002, mililitro, litro), 2);
assert.equal(fatorQuantidadeEntreUnidades(grama, litro), null);

console.log("Conversões de unidades validadas para massa e volume.");
