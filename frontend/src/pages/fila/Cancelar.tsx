import { useEffect, useRef, useState } from 'react';
import { cancelarPedido, type PedidoInteiro } from '../../api/fila';
import { lerFalha } from '../../cadastro';
import { Button } from '../../components/Button';
import { ChoiceField } from '../../components/ChoiceField';
import { Filled } from '../../components/LeaveGuard';
import { TextField } from '../../components/TextField';
import { formatarDinheiro } from '../../formato';
import { dizerDevolucao } from '../../pedido';

const FEITO = [{ value: 'nao', label: 'Não foi feito' }, { value: 'sim', label: 'Já foi feito' }] as const;
const INICIO = { motivo: '', feito: null as 'sim' | 'nao' | null, senha: '', email: '', tentativas: 0, pedeEmail: false };
type Props = { pedido: PedidoInteiro; dono: boolean; cancelar: (enviar: () => Promise<PedidoInteiro>) => void; voltar: () => void };

/**
 * Why an order is cancelled and what happens with the stock and the money. Only the button cancels, because there is no way back and a code that is read ends with Enter.
 * An order that was paid takes the password of the owner when who is in is not one. It lives here only, so it is gone with this step, and at each send. Its field is not of the type `password`, because the browser would offer to keep it for who comes next: it is a text whose letters nobody sees.
 * How many owners the store has only the API knows. So the e-mail is asked after a password is refused, with the sentence of the API that says why.
 */
export function Cancelar({ pedido, dono, cancelar, voltar }: Props) {
  const lugar = useRef<HTMLDivElement>(null);
  const [{ motivo, feito, senha, email, tentativas, pedeEmail }, setEstado] = useState(INICIO);
  const mudar = (parte: Partial<typeof INICIO>) => setEstado((antes) => ({ ...antes, ...parte }));
  const [devolucao, pedeSenha] = [dizerDevolucao(pedido), pedido.pagamento === 'pago' && !dono];
  const erros = tentativas > 0 && { motivo: motivo.trim() ? undefined : 'Escreva o motivo, como “cliente desistiu”.', feito: feito ? undefined : 'Diga se o lanche já foi feito.', senha: senha ? undefined : 'Peça ao dono para digitar a senha dele.' };
  useEffect(() => { lugar.current?.querySelector<HTMLElement>('input[aria-invalid="true"], [aria-invalid="true"] input')?.focus(); }, [tentativas]);
  const enviar = () => {
    if (!motivo.trim() || !feito || (pedeSenha && !senha)) return mudar({ tentativas: tentativas + 1 });
    mudar({ tentativas: 0, senha: '' }); // whatever comes of it, the password does not stay there for who comes next
    const dados = { motivo: motivo.trim(), lanche_feito: feito === 'sim', ...(pedeSenha && { senha_do_dono: senha, ...(email.trim() && { email_do_dono: email.trim() }) }) };
    cancelar(() => cancelarPedido(pedido.id, dados).catch((causa) => {
      if (lerFalha(causa).status === 403) mudar({ pedeEmail: pedeSenha });
      throw causa;
    }));
  };
  return (
    <div ref={lugar} className="grid gap-lg">
      <Filled when={Boolean(motivo || feito || senha || email)} />
      <p>O pedido {pedido.numero}, de {formatarDinheiro(pedido.total_centavos)}, será cancelado. Não dá para voltar atrás.</p>
      <TextField label="Motivo do cancelamento" autoComplete="off" maxLength={200} value={motivo} onChange={(evento) => mudar({ motivo: evento.target.value })} error={erros ? erros.motivo : undefined} />
      <ChoiceField label="O lanche já foi feito?" options={FEITO} value={feito} onChange={(novo) => mudar({ feito: novo })} error={erros ? erros.feito : undefined} />
      <ul className="grid gap-xs rounded-md bg-background p-md">
        <li>Se não foi feito, o que ele tirou do estoque volta.</li>
        <li>Se já foi feito, o estoque não volta: o que saiu fica como perda.</li>
        <li>{devolucao ? `Nos dois casos, devolva ao cliente ${devolucao}. O valor sai do caixa aberto.` : 'Nos dois casos, não há dinheiro a devolver.'}</li>
      </ul>
      {pedeSenha && (
        <div className="grid items-start gap-md sm:grid-cols-2 [&_[name=senha]]:[-webkit-text-security:disc]">
          <TextField label="Senha do dono" name="senha" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={128} value={senha} onChange={(evento) => mudar({ senha: evento.target.value })} error={erros ? erros.senha : undefined} />
          {pedeEmail && <TextField label="E-mail do dono, se a loja tem mais de um" type="email" autoComplete="off" maxLength={254} value={email} onChange={(evento) => mudar({ email: evento.target.value })} />}
        </div>
      )}
      <div className="flex flex-wrap justify-between gap-sm">
        <Button onClick={voltar}>Voltar ao pedido</Button>
        <Button variant="danger" onClick={enviar}>Cancelar pedido {pedido.numero}</Button>
      </div>
    </div>
  );
}
