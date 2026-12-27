import { Redirect } from 'expo-router';

// O suporte da agência fica junto dos avisos, em "Notificações e suporte".
export default function Suporte() {
  return <Redirect href={'/radar/notificacoes' as any} />;
}
