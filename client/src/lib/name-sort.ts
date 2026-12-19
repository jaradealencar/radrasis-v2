/** Ordena nomes em português sem diferenciar acentos ou maiúsculas. */
export function compareNamesPtBr(
  left: string | null | undefined,
  right: string | null | undefined,
): number {
  const a = (left ?? "").trim().replace(/\s+/g, " ");
  const b = (right ?? "").trim().replace(/\s+/g, " ");
  if (!a && b) return 1;
  if (a && !b) return -1;
  return a.localeCompare(b, "pt-BR", { sensitivity: "base", numeric: true });
}

export function sortByNamePtBr<T>(
  items: readonly T[],
  getName: (item: T) => string | null | undefined,
): T[] {
  return [...items].sort((left, right) => compareNamesPtBr(getName(left), getName(right)));
}
