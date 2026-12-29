import type { Backup as DadosDoBackup } from '../../api/loja';
import { Card } from '../../components/Card';
import { Notice } from '../../components/Notice';
import { formatarMomento } from '../../formato';

/** When the last copy of the data was made. The API says when it is late. Where nobody makes copies, as in development, there is nothing to say. */
export function Backup({ backup }: { backup: DadosDoBackup | null }) {
  if (!backup) return null;
  const { ultima, atrasado } = backup;
  const quando = ultima ? `A última cópia dos dados foi em ${formatarMomento(ultima)}` : 'Ainda não há nenhuma cópia dos dados';
  return (
    <Card title="Backup">
      {atrasado
        ? <Notice tone="warning" message={`${quando}${ultima ? ', há mais de dois dias' : ''}. Chame quem instalou o sistema.`} />
        : <p>{quando}. O sistema faz uma por dia, sozinho, e guarda as 30 mais novas.</p>}
    </Card>
  );
}
