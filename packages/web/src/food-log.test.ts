// alta de comida: qué se lee como una comida entera, los códigos de barras tecleados y la cantidad con que se abre un
// alimento
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barcodeIn, gramsOf, openingMeasure, readsAsMeal, savedMatching, stepped } from './lib/food-log.ts';

const EGG = { label: '1 huevo', grams: 60 };
const TUB = { label: '1 ración', grams: 125 };

test('se lee como comida con cantidades o con una lista, no con el nombre de un plato', () => {
  for (const text of ['200 g de arroz', '2 huevos', '1,5 l de leche', 'dos huevos y un yogur', 'a banana', 'arroz, pollo', 'pan con 20g de queso']) assert.ok(readsAsMeal(text), text);
  for (const text of ['', 'arroz', 'arroz con pollo', 'macaroni and cheese', 'yogur 0% azúcar', '0% yogurt', 'avena', 'Cola 330 ml']) assert.ok(!readsAsMeal(text), text);
});

test('un ean o upc tecleado, con o sin espacios', () => {
  assert.equal(barcodeIn(' 8480000 590008 '), '8480000590008');
  assert.equal(barcodeIn('96385074'), '96385074');
  assert.equal(barcodeIn('848000'), null);
  assert.equal(barcodeIn('200 g arroz'), null);
});

test('un alimento se abre con lo último registrado: en raciones si salió de una', () => {
  assert.deepEqual(openingMeasure({ grams: 120, basis: 'portion' }, [EGG], null), { portion: EGG, quantity: 2 });
  assert.deepEqual(openingMeasure({ grams: 120, basis: 'grams' }, [EGG], null), { portion: null, quantity: 120 });
  assert.deepEqual(openingMeasure({ grams: 100, basis: 'portion' }, [EGG], null), { portion: null, quantity: 100 }, 'no son raciones enteras ni medias');
  assert.deepEqual(openingMeasure({ grams: 5, basis: 'portion' }, [EGG], null), { portion: null, quantity: 5 });
  assert.deepEqual(openingMeasure(null, [EGG, TUB], TUB), { portion: TUB, quantity: 1 });
  assert.deepEqual(openingMeasure(null, [EGG], null), { portion: null, quantity: 100 });
});

test('pasos de 10 g o de media ración, sin llegar a cero', () => {
  assert.deepEqual([stepped(100, null, 1), stepped(104, null, 1), stepped(104, null, -1), stepped(10, null, -1)], [110, 110, 100, 10]);
  assert.deepEqual([stepped(1, EGG, 1), stepped(1, EGG, -1), stepped(0.5, EGG, -1)], [1.5, 0.5, 0.5]);
  assert.equal(gramsOf(1.5, { label: '', grams: 33.33 }), 50);
  assert.equal(gramsOf(12.34, null), 12.34);
});

test('comidas guardadas por nombre, sin tildes', () => {
  const meals = [{ name: 'Desayuno rápido' }, { name: 'Cena' }];
  assert.deepEqual(savedMatching(meals, 'rapido des').map((meal) => meal.name), ['Desayuno rápido']);
  assert.equal(savedMatching(meals, '').length, 2);
});
