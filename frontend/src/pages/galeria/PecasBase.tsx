import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Card } from '../../components/Card';
import { TextField } from '../../components/TextField';

const LADO_A_LADO = 'flex flex-wrap items-center gap-md';

/** Button, Badge, TextField and Card. The Card shows itself around the other three. */
export function PecasBase() {
  return (
    <>
      <Card title="Botões">
        <div className={LADO_A_LADO}>
          <Button variant="primary">Salvar produto</Button>
          <Button>Ver fila (6)</Button>
          <Button variant="danger">Cancelar pedido 48</Button>
          <Button variant="primary" disabled>Fechar caixa</Button>
          <Button variant="receive">Receber R$ 51,00</Button>
        </div>
      </Card>
      <Card title="Selos">
        <div className={LADO_A_LADO}>
          <Badge tone="ok">Preparando</Badge>
          <Badge tone="ready">Pronto</Badge>
          <Badge tone="late">Atrasado</Badge>
          <Badge tone="low">Acabando</Badge>
          <Badge tone="out">Esgotado</Badge>
          <Badge tone="neutral">Balcão</Badge>
        </div>
      </Card>
      <Card title="Campos">
        <div className="grid grid-cols-3 items-start gap-lg">
          <TextField label="Nome do cliente" placeholder="Nome e sobrenome" />
          <TextField label="Nome do produto" defaultValue="X-bacon" />
          <TextField label="Telefone" defaultValue="43" error="Digite o número com DDD." />
        </div>
      </Card>
    </>
  );
}
