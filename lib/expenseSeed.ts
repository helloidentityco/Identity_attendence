import { db, expenseCategories } from '@/db';

export const DEFAULT_EXPENSE_CATEGORIES = [
  'Electricity',
  'Food',
  'Rent',
  'Water',
  'Internet',
  'Office Supplies',
  'Maintenance',
] as const;

/**
 * Idempotently seeds default expense categories if the table is currently empty.
 */
export async function ensureExpenseCategoriesSeeded(): Promise<void> {
  const existing = await db
    .select({ id: expenseCategories.id })
    .from(expenseCategories)
    .limit(1);

  if (existing.length > 0) {
    return;
  }

  await db
    .insert(expenseCategories)
    .values(DEFAULT_EXPENSE_CATEGORIES.map((name) => ({ name })))
    .onConflictDoNothing();
}
