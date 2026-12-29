// name_key (aliasKey del nombre) de los alimentos propios que no lo tienen (las filas de antes de la columna) y de las
// recetas que eran comidas guardadas (la migración 0015 les deja una clave provisional). corre al abrir la db, tras las migraciones, porque aliasKey es js y una migración sql no sabe calcularlo; si aliasKey
// cambia, una migración pone name_key a null y la siguiente apertura lo recalcula
import { eq, isNull, like } from 'drizzle-orm';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { aliasKey } from '@jevi/foods/schema';
import { recipe, userFood } from './schema.js';
import type * as schema from './schema.js';

// aliasKey solo deja letras, cifras y espacios: ninguna clave de verdad lleva «:»
const PROVISIONAL_KEYS = 'saved:%';

export function backfillNameKeys(db: BetterSQLite3Database<typeof schema>): void {
  db.transaction((tx) => {
    tx.select({ id: userFood.id, name: userFood.name })
      .from(userFood)
      .where(isNull(userFood.nameKey))
      .all()
      .forEach((row) => tx.update(userFood).set({ nameKey: aliasKey(row.name) }).where(eq(userFood.id, row.id)).run());
    tx.select({ id: recipe.id, name: recipe.name })
      .from(recipe)
      .where(like(recipe.nameKey, PROVISIONAL_KEYS))
      .all()
      .forEach((row) => tx.update(recipe).set({ nameKey: aliasKey(row.name) }).where(eq(recipe.id, row.id)).run());
  });
}
