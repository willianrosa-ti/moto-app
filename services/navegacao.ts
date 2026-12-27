export type Ponto = { latitude: number; longitude: number } | null | undefined;

const EH_RUA = /^(?:r\.?|rua|av\.?|avenida|travessa|alameda|pra[cç]a|estrada|rodovia)\s/i;

// O endereço vem com observações para o motorista ler; na busca do Waze e do Maps elas atrapalham.
// "Rua Paraná, 420 - Centro (perto da padaria)" → só a rua. "Senac (Rua Duque de Caxias, 679 - Centro)" → o nome e a rua.
export function enderecoParaBusca(endereco: string): string {
  const texto = endereco.replace(/\s*\(localização enviada\)$/i, '').trim();
  const m = /^([^(]+?)\s*\(([^)]*)\)/.exec(texto);
  if (!m) return texto;
  return EH_RUA.test(m[1]) || !EH_RUA.test(m[2]) ? m[1] : `${m[1]}, ${m[2]}`;
}

// Links https: abrem o Waze ou o Google Maps quando instalados e, sem eles, a rota no navegador.
// Com a localização que o passageiro mandou no WhatsApp, a rota vai até o ponto exato.
export function linkNavegacao(app: 'waze' | 'maps', endereco: string, ponto?: Ponto): string {
  const destino = ponto ? `${ponto.latitude},${ponto.longitude}` : encodeURIComponent(enderecoParaBusca(endereco));
  if (app === 'waze') return `https://waze.com/ul?${ponto ? 'll' : 'q'}=${destino}&navigate=yes`;
  return `https://www.google.com/maps/dir/?api=1&destination=${destino}`;
}
