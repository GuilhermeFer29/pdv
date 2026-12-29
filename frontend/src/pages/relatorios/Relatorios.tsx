import { useCallback, useEffect, useState } from 'react';
import { verRelatorio } from '../../api/relatorios';
import { ChoiceField } from '../../components/ChoiceField';
import { Notice } from '../../components/Notice';
import { Page } from '../../components/Page';
import { formatarDia } from '../../formato';
import { useAoVivo } from '../../repetir';
import { Contas } from './Contas';
import { hojeEmBrasilia, OPCOES, OutrasDatas, usePeriodo } from './Periodo';

const RITMO = 30_000; // milliseconds: the sums of a day are a long answer

/** It lives as long as its period, or until the same one is touched again: the next starts from "Carregando…", and never under the numbers or the failure of the one before. That is why it says both, and not the Page. Only the day of today goes on asking (`aoVivo`). */
function DoPeriodo({ de, ate, aoVivo }: { de: string; ate: string; aoVivo: boolean }) {
  const { dados, pagina: { loading, failure, notice } } = useAoVivo(useCallback(() => verRelatorio(de, ate), [de, ate]), aoVivo ? RITMO : null);
  return (
    <>
      <p role="status" className="empty:absolute">{loading && 'Carregando…'}</p>
      {failure && <Notice tone="failure" message={failure.message} action={{ label: 'Tentar de novo', onClick: failure.onRetry }} />}
      <Notice {...notice} />
      {dados && !failure && <Contas {...dados} />}
    </>
  );
}

/** How much the store sold, received, earned and lost. The period stays on the screen, with the focus, while its numbers arrive. */
export function Relatorios() {
  const { opcao, de, ate, escolher, verDatas } = usePeriodo();
  const [vez, setVez] = useState(1);
  const [hoje, setHoje] = useState(hojeEmBrasilia);
  useEffect(() => { const relogio = setInterval(() => setHoje(hojeEmBrasilia()), RITMO); return () => clearInterval(relogio); }, []); // after midnight, today is another day
  return (
    <Page title="Relatórios">
      <ChoiceField label="Período" options={OPCOES} value={opcao} onChange={escolher} onAgain={() => setVez(vez + 1)} />
      {opcao === 'datas' && <OutrasDatas de={de} ate={ate} verDatas={verDatas} />}
      <p role="status">{de === ate ? `Dia ${formatarDia(de)}` : `De ${formatarDia(de)} a ${formatarDia(ate)}`}</p>
      <DoPeriodo key={`${de} ${ate} ${vez}`} de={de} ate={ate} aoVivo={de === hoje && ate === hoje} />
    </Page>
  );
}
