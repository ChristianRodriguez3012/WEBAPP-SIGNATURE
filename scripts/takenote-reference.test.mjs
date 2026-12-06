import assert from "node:assert/strict";
import test from "node:test";
import { compareReference } from "../lib/takenote/reference.ts";

test("aligns reordered bars and leaves discrepancies for review", () => {
  const heard = ["Camino sin sentido por la ciudad", "No sé qué me pasa"];
  const reference = "No se q me pasa\nCamino sin destino por la ciudad";
  const matches = compareReference(heard, reference);
  assert.deepEqual(matches.map(item => item.referenceLine), [1, 0]);
  assert.deepEqual(matches[0].differences, [{ heard: "sentido", reference: "destino" }]);
  assert.equal(matches[1].score, 1);
  assert.equal(heard[0], "Camino sin sentido por la ciudad");
});

test("allows partial references without inventing a matching line", () => {
  const matches = compareReference(["I keep walking home", "Lejos de todo vuelvo"], "I keep walking");
  assert.equal(matches.length, 1);
  assert.deepEqual(matches[0].differences, [{ heard: "home", reference: null }]);
});
