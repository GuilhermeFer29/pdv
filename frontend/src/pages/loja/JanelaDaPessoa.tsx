import { useEffect } from 'react';
import type { Pessoa } from '../../api/loja';
import { focarTitulo, type useFicha } from '../../cadastro';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Notice } from '../../components/Notice';
import { PERFIS } from './CamposDaLoja';

/** `certeza` is the second step: the person asked to turn the access off, and the window asks if it is really that. */
export type FichaDeAcesso = { id: number; pessoa: Pessoa; certeza: boolean };

/** Who the person is and the only thing that can be done about it: to turn the access off, which asks first, here itself. At each step the focus goes to the button that takes the place of the last one and, if the row that opened it is gone, to the title of the screen. */
export function JanelaDaPessoa({ valores, mudar, janela: { open, sending, error, onSave, onClose }, euMesmo }: Pick<ReturnType<typeof useFicha<FichaDeAcesso, Pessoa>>, 'valores' | 'mudar' | 'janela'> & { euMesmo: boolean }) {
  const { pessoa, certeza } = valores ?? {};
  useEffect(() => { if (!open && document.activeElement === document.body) focarTitulo(); }, [open]);
  return (
    // Like the FormDialog: while it sends, it does not close.
    <Dialog title={pessoa?.nome ?? ''} open={open} onClose={() => { if (open && !sending) onClose(); }}>
      {pessoa && (
        <div className="grid min-w-0 gap-lg wrap-anywhere">
          <p>{pessoa.email}</p>
          <p>{PERFIS[pessoa.perfil].nome}: {PERFIS[pessoa.perfil].faz}</p>
          {!pessoa.ativo && <p>Este acesso está desativado.</p>}
          {euMesmo && <p>Este é o seu acesso. Só outro dono pode desativar.</p>}
          {certeza && <p role="alert">Desativar este acesso? {pessoa.nome} sai do sistema na hora e não entra mais. O que essa pessoa fez continua registrado. Ainda não dá para ativar de novo.</p>}
          <Notice tone="failure" message={error} />
          <div className="flex flex-wrap justify-end gap-sm empty:hidden">
            {pessoa.ativo && !euMesmo && !certeza && <Button autoFocus onClick={() => mudar({ certeza: true })}>Desativar acesso</Button>}
            {certeza && <Button autoFocus onClick={() => !sending && mudar({ certeza: false })}>Não desativar</Button>}
            {certeza && <Button variant="danger" aria-disabled={sending} onClick={onSave}>{sending ? 'Desativando…' : 'Sim, desativar'}</Button>}
          </div>
        </div>
      )}
    </Dialog>
  );
}
