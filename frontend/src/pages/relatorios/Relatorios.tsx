import { useCallback } from 'react';
import { verRelatorio } from '../../api/relatorios';
import { useCadastro } from '../../cadastro';
import { ChoiceField } from '../../components/ChoiceField';
import { Notice } from '../../components/Notice';
import { Page } from '../../components/Page';
import { formatarDia } from '../../formato';
import { Contas } from './Contas';
import { OPCOES, OutrasDatas, usePeriodo } from './Periodo';

/** It lives as long as its period: another one starts from "Carregando…", and never under the numbers of the one before. */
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

/** How much the store sold, received, earned and lost. The period stays on the screen while its numbers arrive, so the Page does not hear about the loading: it would hide everything. */
export function Relatorios() {
  const { opcao, de, ate, escolher, verDatas } = usePeriodo();
  return (
    <Page title="Relatórios">
      <ChoiceField label="Período" options={OPCOES} value={opcao} onChange={escolher} />
      {opcao === 'datas' && <OutrasDatas de={de} ate={ate} verDatas={verDatas} />}
      <p role="status">{de === ate ? `Dia ${formatarDia(de)}` : `De ${formatarDia(de)} a ${formatarDia(ate)}`}</p>
      <DoPeriodo key={`${de} ${ate}`} de={de} ate={ate} />
    </Page>
  );
}
