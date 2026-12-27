import catalog from "./catalog.json";

function normalize(value: string) {
  return value.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function normalizeCode(value: string) {
  return normalize(value.trim()).replace(/\./g, "");
}

const indexed = catalog.map((entry) => ({
  entry,
  code: normalizeCode(entry.code),
  description: normalize(entry.description),
}));
const entriesByCode = new Map(indexed.map(({ entry, code }) => [code, entry]));

export function findCie10Code(code: string) {
  return entriesByCode.get(normalizeCode(code));
}

export function searchCie10(query: string, limit = 12) {
  const value = normalize(query.trim());
  if (!value) return [];
  const code = normalizeCode(value);
  const terms = value.split(/\s+/);
  return indexed
    .flatMap((item) => {
      if (item.code === code) return [{ rank: 0, entry: item.entry }];
      if (item.code.startsWith(code)) return [{ rank: 1, entry: item.entry }];
      if (terms.every((term) => item.description.includes(term)))
        return [{ rank: 2, entry: item.entry }];
      return [];
    })
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit)
    .map(({ entry }) => entry);
}
