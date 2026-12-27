import React from 'react';
import { Image } from 'react-native';

// A moto da identidade MIL-LIN (o mesmo traço da prévia e do painel), em branco ou em preto.
const arquivos = { branca: require('../assets/images/moto-branca.png'), preta: require('../assets/images/moto-preta.png') };

export default function IconeMoto({ tamanho = 24, cor = 'branca' }: { tamanho?: number; cor?: 'branca' | 'preta' }) {
  return <Image source={arquivos[cor]} resizeMode="contain" accessible={false} importantForAccessibility="no" style={{ width: tamanho, height: tamanho }} />;
}
