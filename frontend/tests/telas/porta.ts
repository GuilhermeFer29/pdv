const PRIMEIRA = 5200;
const QUANTAS = 700;

/** Each copy of the code tests its screens on its own port, so two stations can run at the same moment. */
export function portaDeTeste(pasta: string): number {
  // FNV-1a: a small hash that spreads similar folder names over the whole range.
  let resumo = 2166136261;
  for (let i = 0; i < pasta.length; i += 1) resumo = Math.imul(resumo ^ pasta.charCodeAt(i), 16777619) >>> 0;
  return PRIMEIRA + (resumo % QUANTAS);
}
