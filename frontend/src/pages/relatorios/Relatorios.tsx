import { useCallback, useState } from 'react';
import { verRelatorio } from '../../api/relatorios';
import { useCadastro } from '../../cadastro';
import { ChoiceField } from '../../components/ChoiceField';
import { Notice } from '../../components/Notice';
import { Page } from '../../components/Page';
import { formatarDia } from '../../formato';
import { Contas } from './Contas';
import { OPCOES, OutrasDatas, usePeriodo } from './Periodo';

/** It lives as long as its period, or until the same one is touched again: the next starts from "Carregando…", and never under the numbers or the failure of the one before. That is why it says both, and not the Page. */
function DoPeriodo({ de, ate }: { de: string; ate: string }) {
  const { dados, pagina: { loading, failure } } = useCadastro(useCallback(() => verRelatorio(de, ate), [de, ate]));
  return (
    <>
      <p role="status" className="empty:absolute">{loading && 'Carregando…'}</p>
      {failure && <Notice tone="failure" message={failure.message} action={{ label: 'Tentar de novo', onClick: failure.onRetry }} />}
      {dados && !failure && <Contas {...dados} />}
    </>
  );
}

/** How much the store sold, received, earned and lost. The period stays on the screen, with the focus, while its numbers arrive. */
export function Relatorios() {
  const { opcao, de, ate, escolher, verDatas } = usePeriodo();
  const [vez, setVez] = useState(1);
  return (
    <Page title="Relatórios">
      <ChoiceField label="Período" options={OPCOES} value={opcao} onChange={escolher} onAgain={() => setVez(vez + 1)} />
      {opcao === 'datas' && <OutrasDatas de={de} ate={ate} verDatas={verDatas} />}
      <p role="status">{de === ate ? `Dia ${formatarDia(de)}` : `De ${formatarDia(de)} a ${formatarDia(ate)}`}</p>
      <DoPeriodo key={`${de} ${ate} ${vez}`} de={de} ate={ate} />
    </Page>
  );
}
