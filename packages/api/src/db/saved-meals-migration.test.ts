// la migración 0015 sobre una db de antes: cada comida guardada pasa a receta de una ración con sus líneas, sin tocar
// las recetas que ya había ni lo registrado
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { aliasKey } from '@jevi/foods/schema';
import { closeDb, getSqlite } from './connection.js';

const TAG = '0015_saved_meals_into_recipes';
const dir = mkdtempSync(join(tmpdir(), 'jevi-saved-meals-migration-'));
const path = join(dir, 'jevi.db');
after(() => {
  closeDb();
  rmSync(dir, { recursive: true, force: true });
});

// las migraciones anteriores a TAG, aplicadas como lo haría la versión de entonces
function oldDatabase() {
  const folder = join(dir, 'migrations');
  cpSync(fileURLToPath(new URL('migrations', import.meta.url)), folder, { recursive: true });
  const journalPath = join(folder, 'meta', '_journal.json');
  const journal = JSON.parse(readFileSync(journalPath, 'utf8')) as { entries: { tag: string }[] };
  const at = journal.entries.findIndex((entry) => entry.tag === TAG);
  assert.ok(at > 0);
  writeFileSync(journalPath, JSON.stringify({ ...journal, entries: journal.entries.slice(0, at) }));
  const db = new Database(path);
  db.pragma('foreign_keys = ON');
  migrate(drizzle(db), { migrationsFolder: folder });
  return db;
}

test('las comidas guardadas pasan a recetas de una ración con sus líneas, y nada más cambia', () => {
  const old = oldDatabase();
  const run = (sql: string, ...params: unknown[]) => Number(old.prepare(sql).run(...params).lastInsertRowid);
  const user = (sub: string) => run('insert into users (oidc_sub, created_at) values (?, 1)', sub);
  const [ana, leo] = [user('ana'), user('leo')];
  const N = '10, 1, 2, 3, null, null, null, 0.5, null';
  const COLUMNS = 'kcal, protein, carbs, fat, fiber, sugars, sat_fat, salt, alcohol';
  const recipe = run("insert into recipe (user_id, name, name_key, servings, created_at, updated_at) values (?, 'Lentejas', 'lentejas', 4, 1, 1)", ana);
  run(`insert into recipe_item (recipe_id, user_id, food_ref, source, name, grams, ${COLUMNS}) values (?, ?, 'ciqual:1', 'ciqual', 'Lentejas', 500, ${N})`, recipe, ana);
  const saved = (userId: number, name: string, used: number | null) => run("insert into saved_meal (user_id, name, slot, created_at, last_used_at) values (?, ?, 'breakfast', 5, ?)", userId, name, used);
  const line = (meal: number, userId: number, ref: string | null, source: string, name: string, grams: number | null) =>
    run(`insert into saved_meal_item (saved_meal_id, user_id, food_ref, source, name, grams, basis, ${COLUMNS}) values (?, ?, ?, ?, ?, ?, 'grams', ${N})`, meal, userId, ref, source, name, grams);
  const [breakfast, snack] = [saved(ana, 'Desayuno de Siempre', 9), saved(leo, 'Merienda', null)];
  line(snack, leo, null, 'manual', 'Café', null);
  line(breakfast, ana, 'off:8480000160164', 'off', 'Yogur', 125);
  line(breakfast, ana, `recipe:${recipe}`, 'recipe', 'Lentejas', 250);
  old.close();

  process.env.DATABASE_PATH = path;
  const all = (sql: string) => getSqlite().prepare(sql).all();
  assert.deepEqual(all('select user_id, name, name_key, servings, cooked_weight_g, last_used_at from recipe order by id'), [
    { user_id: ana, name: 'Lentejas', name_key: 'lentejas', servings: 4, cooked_weight_g: null, last_used_at: null },
    { user_id: ana, name: 'Desayuno de Siempre', name_key: aliasKey('Desayuno de Siempre'), servings: 1, cooked_weight_g: null, last_used_at: 9 },
    { user_id: leo, name: 'Merienda', name_key: aliasKey('Merienda'), servings: 1, cooked_weight_g: null, last_used_at: null },
  ]);
  assert.deepEqual(all('select r.name recipe, i.user_id, i.food_ref, i.source, i.name, i.grams, i.kcal, i.salt from recipe_item i join recipe r on r.id = i.recipe_id order by r.id, i.id'), [
    { recipe: 'Lentejas', user_id: ana, food_ref: 'ciqual:1', source: 'ciqual', name: 'Lentejas', grams: 500, kcal: 10, salt: 0.5 },
    { recipe: 'Desayuno de Siempre', user_id: ana, food_ref: 'off:8480000160164', source: 'off', name: 'Yogur', grams: 125, kcal: 10, salt: 0.5 },
    { recipe: 'Desayuno de Siempre', user_id: ana, food_ref: null, source: 'manual', name: 'Lentejas', grams: 250, kcal: 10, salt: 0.5 },
    { recipe: 'Merienda', user_id: leo, food_ref: null, source: 'manual', name: 'Café', grams: null, kcal: 10, salt: 0.5 },
  ]);
  assert.deepEqual(all("select name from sqlite_master where name like 'saved_meal%' or name like '__new%'"), []);
  assert.deepEqual(all('pragma foreign_key_check'), []);
});
