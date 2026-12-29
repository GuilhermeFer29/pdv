import type { Sessao } from './acesso';

/** Where this browser keeps the session. The other tabs hear when it changes. */
export const CHAVE_DA_SESSAO = 'pdv-sessao';
/** Event of the window: the API refused the session and it was erased. */
export const SESSAO_TERMINOU = 'pdv-sessao-terminou';

export class ErroDaApi extends Error {
  /** `dados` is what the API answered besides the sentence, such as the right total. */
  constructor(message: string, readonly status: number, readonly dados?: unknown) {
    super(message);
  }
}

/** What is stored may come from an old version or from someone's hand: whatever is not a session counts as none. */
export function lerSessao(): Sessao | null {
  try {
    const { token, nome, perfil, loja } = JSON.parse(localStorage.getItem(CHAVE_DA_SESSAO) ?? '{}') as Record<string, unknown>;
    // The token goes in a header, which refuses other characters: with one of them every call would look like a lost connection.
    const inteira = [token, nome, perfil, loja].every((parte) => typeof parte === 'string') && /^[\w.-]+$/.test(String(token));
    return inteira ? ({ token, nome, perfil, loja } as Sessao) : null;
  } catch {
    return null;
  }
}

/** Leaving by the button writes "null", and a session that the API refused is erased: this is how the other tabs tell one from the other. */
export const guardarSessao = (sessao: Sessao | null): void => localStorage.setItem(CHAVE_DA_SESSAO, JSON.stringify(sessao));

const ESPERA = 15_000; // milliseconds: a connection that hangs is as good as lost, and who has a line of people cannot wait for the browser to give up

/** The sentence for the person. The API writes its own; a list of refused fields is in the English of the library, and what is not JSON did not come from the API. */
function escreverErro(dados: unknown): string {
  if (dados == null) return 'Não foi possível falar com o sistema. Confira a internet e tente de novo.';
  const { detail } = dados as { detail?: unknown };
  return typeof detail === 'string' ? detail : 'O sistema não aceitou o que foi enviado. Confira e tente de novo.';
}

/**
 * Every call to the API goes through here: a GET, or a POST when there is a body and no other `metodo`. What goes wrong is always an ErroDaApi, with status 0 when no answer came.
 * `semSessao` is for the call that opens the session: it takes no token, and its 401 is a wrong password, not a session that ended.
 */
export async function api<T>(caminho: string, { corpo, metodo = corpo === undefined ? 'GET' : 'POST', semSessao = false }: { corpo?: unknown; metodo?: 'GET' | 'POST' | 'PUT'; semSessao?: boolean } = {}): Promise<T> {
  const token = semSessao ? undefined : lerSessao()?.token;
  const resposta = await fetch(`/api${caminho}`, {
    method: metodo,
    // Without this the browser keeps on its disk what the API answers, such as the address of a client.
    cache: 'no-store',
    headers: { ...(corpo !== undefined && { 'Content-Type': 'application/json' }), ...(token && { Authorization: `Bearer ${token}` }) },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(ESPERA),
  }).catch(() => null);
  // A late refusal of an old session says nothing about the one that is stored now. A call that found none stored, because another tab left, ends here too.
  if (resposta?.status === 401 && !semSessao && lerSessao()?.token === token) {
    localStorage.removeItem(CHAVE_DA_SESSAO);
    window.dispatchEvent(new Event(SESSAO_TERMINOU));
  }
  // `null` is an answer too: there is no open register.
  const dados: unknown = await resposta?.json().catch(() => undefined);
  if (!resposta?.ok || dados === undefined) throw new ErroDaApi(escreverErro(dados), resposta?.status ?? 0, dados);
  return dados as T;
}
