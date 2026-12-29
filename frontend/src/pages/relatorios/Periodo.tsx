import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { ChoiceField } from '../../components/ChoiceField';
import { TextField } from '../../components/TextField';

const [UM_DIA, DIAS_NO_PERIODO] = [86_400_000, 366];
const OPCOES = [{ value: 'hoje', label: 'Hoje' }, { value: 'ontem', label: 'Ontem' }, { value: '7-dias', label: '7 dias' }, { value: 'este-mes', label: 'Este mês' }, { value: 'datas', label: 'Outras datas' }] as const;
type Opcao = (typeof OPCOES)[number]['value'];

/** Today in Brasília, whatever the time zone of the device, written as the API does: "2026-03-09". That is how Swedish writes a date. */
const hojeEmBrasilia = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const andar = (dia: string, dias: number) => new Date(Date.parse(dia) + dias * UM_DIA).toISOString().slice(0, 10);

/**
 * The period of the address: `?de=&ate=` for two dates and `?periodo=` for the others, which are counted from today. Without any of them, today.
 * The name goes in the address, and not its days: on the first day of the month, "Hoje" and "Este mês" have the same ones.
 */
export function usePeriodo() {
  const [endereco, irPara] = useSearchParams();
  const [hoje, de, ate] = [hojeEmBrasilia(), endereco.get('de'), endereco.get('ate')];
  const contados = { hoje: [hoje, hoje], ontem: [andar(hoje, -1), andar(hoje, -1)], '7-dias': [andar(hoje, -6), hoje], 'este-mes': [`${hoje.slice(0, 8)}01`, hoje] } as const;
  const nome = endereco.get('periodo') ?? '';
  const contado = Object.hasOwn(contados, nome) ? (nome as keyof typeof contados) : 'hoje';
  const periodo: { opcao: Opcao; de: string; ate: string } = de && ate ? { opcao: 'datas', de, ate } : { opcao: contado, de: contados[contado][0], ate: contados[contado][1] };
  const escolher = (opcao: Opcao) => irPara(opcao === 'datas' ? { de: periodo.de, ate: periodo.ate } : opcao === 'hoje' ? {} : { periodo: opcao });
  return { ...periodo, escolher, verDatas: (inicio: string, fim: string) => irPara({ de: inicio, ate: fim }) };
}

function conferir(de: string, ate: string) {
  // A date that is not whole comes empty from the field.
  const [inicio, fim, vazia] = [Date.parse(de), Date.parse(ate), 'Escolha a data.'];
  const dias = (fim - inicio) / UM_DIA + 1;
  return { de: Number.isNaN(inicio) ? vazia : undefined, ate: Number.isNaN(fim) ? vazia : dias < 1 ? 'A data final vem antes da inicial.' : dias > DIAS_NO_PERIODO ? `Escolha até ${DIAS_NO_PERIODO} dias de cada vez.` : undefined };
}

function OutrasDatas({ de, ate, verDatas }: Pick<ReturnType<typeof usePeriodo>, 'de' | 'ate' | 'verDatas'>) {
  const [datas, setDatas] = useState({ de, ate });
  const [erros, setErros] = useState<ReturnType<typeof conferir>>();
  const ver = (evento: FormEvent) => {
    evento.preventDefault();
    const achados = conferir(datas.de, datas.ate);
    setErros(achados);
    if (!achados.de && !achados.ate) verDatas(datas.de, datas.ate);
  };
  return (
    <form noValidate onSubmit={ver} className="grid gap-md">
      <div className="grid items-start gap-md sm:grid-cols-2">
        <TextField label="De" type="date" value={datas.de} onChange={(evento) => setDatas({ ...datas, de: evento.target.value })} error={erros?.de} />
        <TextField label="Até" type="date" value={datas.ate} onChange={(evento) => setDatas({ ...datas, ate: evento.target.value })} error={erros?.ate} />
      </div>
      <div><Button type="submit" variant="primary">Ver estas datas</Button></div>
    </form>
  );
}

export function Periodo({ opcao, escolher, ...datas }: ReturnType<typeof usePeriodo>) {
  return (
    <>
      <ChoiceField label="Período" options={OPCOES} value={opcao} onChange={escolher} />
      {opcao === 'datas' && <OutrasDatas {...datas} />}
    </>
  );
}
