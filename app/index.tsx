import { salvarSessao, obterTokenMotorista, lerAvisoDeSaida } from '../services/motoristaApi';
import { useState, useEffect, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  TextInput,
  Pressable,
  Alert,
  ActivityIndicator,
  StatusBar,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { guardarPlano } from '../services/plano';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import IconeMoto from '../components/IconeMoto';
import { Marca, fontes } from '../components/wr';

const API_BASE = 'https://motoapp-bwadauh0dbcqbubb.centralus-01.azurewebsites.net';

export default function LoginMotorista() {
  const router = useRouter();

  const [telefone, setTelefone] = useState('');
  const [placa, setPlaca] = useState('');
  const [senha, setSenha] = useState('');

  const [manterConectado, setManterConectado] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [processandoAcesso, setProcessandoAcesso] = useState(false);
  const placaRef = useRef<TextInput>(null);
  const senhaRef = useRef<TextInput>(null);
  // Motivo da última saída quando o servidor encerrou a sessão (a conta entrou em outro celular).
  const [avisoSaida, setAvisoSaida] = useState('');

  useEffect(() => {
    let ativo = true;
    lerAvisoDeSaida().then(aviso => { if (ativo && aviso) setAvisoSaida(aviso); }).catch(() => {});
    return () => { ativo = false; };
  }, []);

  useEffect(() => {
    const verificarLoginSalvo = async () => {
      try {
        const token = await obterTokenMotorista();
        const manter = await AsyncStorage.getItem('manterConectadoMotorista');

        if (token && manter === 'true') {
          router.replace('/radar' as any);
        }
      } catch (erro) {
        console.error('Erro ao verificar login salvo:', erro);
        // Sem rede, conserva o acesso salvo; o radar retenta a renovação quando a conexão voltar.
        const manter = await AsyncStorage.getItem('manterConectadoMotorista');
        const tokenSalvo = await AsyncStorage.getItem('tokenMotorista');
        if (manter === 'true' && tokenSalvo) router.replace('/radar');
      }
    };

    verificarLoginSalvo();
  }, [router]);

  const salvarDadosDaAgencia = async (dados: any) => {
    const agencia = dados?.agencia;

    await AsyncStorage.setItem('nomeAgencia', agencia?.nome || 'Agência');
    await AsyncStorage.setItem('corAgenciaPrimaria', agencia?.corPrimaria || '#1f2937');
    await AsyncStorage.setItem('corAgenciaSecundaria', agencia?.corSecundaria || '#38bdf8');
    await AsyncStorage.setItem('corFonteCabecalhoAgencia', agencia?.corFonteCabecalho || '#ffffff');
    await AsyncStorage.setItem('logoAgencia', agencia?.logoUrl || '');
    await AsyncStorage.setItem('telefoneAgencia', agencia?.telefoneWhatsApp || '');
  };

  const handleLogin = async () => {
    if (!telefone.trim() || !placa.trim() || !senha.trim()) {
      Alert.alert('Aviso', 'Preencha telefone, placa e senha.');
      return;
    }

    setCarregando(true);

    try {
      const resposta = await fetch(`${API_BASE}/api/Autenticacao/LoginMotorista`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          telefone: telefone.trim(),
          placaMoto: placa.trim().toUpperCase(),
          senha: senha,
          manterConectado,
        }),
      });

      const textoPuro = await resposta.text();

      let dados: any = null;

      try {
        dados = textoPuro ? JSON.parse(textoPuro) : null;
      } catch {
        dados = null;
      }

      if (!resposta.ok) {
        const mensagemErro =
          dados?.mensagem ||
          textoPuro ||
          'Não foi possível realizar o login. Tente novamente.';

        Alert.alert(`Erro ${resposta.status}`, mensagemErro);
        setCarregando(false);
        return;
      }

      if (!dados?.token || !dados?.motorista) {
        Alert.alert(
          'Erro no login',
          'A resposta do servidor veio incompleta. Verifique a API.'
        );
        setCarregando(false);
        return;
      }

      await salvarSessao(dados);
      await AsyncStorage.setItem('nomeMotorista', dados.motorista.nome || '');
      await AsyncStorage.setItem('idMotorista', String(dados.motorista.id));
      await AsyncStorage.setItem('placaMotorista', dados.motorista.placa || placa.trim().toUpperCase());
      await guardarPlano(dados.agencia?.planoAssinatura);
      await AsyncStorage.setItem(
        'manterConectadoMotorista',
        manterConectado ? 'true' : 'false'
      );

      await salvarDadosDaAgencia(dados);

      setCarregando(false);
      setProcessandoAcesso(true);

      setTimeout(() => {
        setProcessandoAcesso(false);
        router.replace('/radar' as any);
      }, 1500);
    } catch (erro) {
      console.error('Erro na comunicação:', erro);
      Alert.alert(
        'Sem conexão',
        'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.'
      );
      setCarregando(false);
    }
  };

  // Entrando: a marca sobre o preto, como a abertura da tela de acesso.
  if (processandoAcesso) {
    return (
      <SafeAreaView style={styles.carregamento} edges={['top', 'left', 'right', 'bottom']}>
        <StatusBar backgroundColor="#0e0e10" barStyle="light-content" />
        <Marca tamanho={34} cor="#ffffff" />
        <IconeMoto tamanho={82} />
        <ActivityIndicator color="#ffffff" />
        <Text style={styles.textoCarregamento}>Entrando…</Text>
      </SafeAreaView>
    );
  }

  // Acesso do motorista no padrão WR: a abertura preta com a marca e a moto, e o formulário claro logo abaixo.
  return (
    <SafeAreaView style={styles.tela} edges={['left', 'right', 'bottom']}>
      <StatusBar backgroundColor="#0e0e10" barStyle="light-content" />
      {/* O teclado empurra o formulário para cima; a rolagem mantém o campo em uso visível em telas pequenas. */}
      <KeyboardAvoidingView style={styles.tela} behavior={Platform.OS === 'web' ? undefined : 'padding'}>
        <ScrollView contentContainerStyle={styles.rolagem} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.abertura}>
            <SafeAreaView edges={['top']} style={styles.aberturaLinha}>
              <Marca tamanho={32} cor="#ffffff" />
              <IconeMoto tamanho={82} />
            </SafeAreaView>
          </View>

          <View style={styles.formulario}>
            <Text accessibilityRole="header" style={styles.titulo}>Área do motorista</Text>
            {!!avisoSaida && (
              <View accessibilityRole="alert" style={styles.avisoSaida}>
                <Ionicons name="phone-portrait-outline" size={20} color="#b13732" />
                <Text style={styles.textoAvisoSaida}>{avisoSaida}</Text>
              </View>
            )}

            <View style={styles.campo}>
              <Text style={styles.rotulo}>Telefone</Text>
              <TextInput
                accessibilityLabel="Telefone"
                style={styles.entrada}
                placeholder="(00) 00000-0000"
                placeholderTextColor="#696971"
                value={telefone}
                onChangeText={setTelefone}
                keyboardType="phone-pad"
                autoCapitalize="none"
                returnKeyType="next"
                onSubmitEditing={() => placaRef.current?.focus()}
              />
            </View>

            <View style={styles.campo}>
              <Text style={styles.rotulo}>Placa da moto</Text>
              <TextInput
                accessibilityLabel="Placa da moto"
                style={styles.entrada}
                placeholder="ABC-1234"
                placeholderTextColor="#696971"
                value={placa}
                ref={placaRef}
                onChangeText={(texto) => setPlaca(texto.toUpperCase())}
                autoCapitalize="characters"
                returnKeyType="next"
                onSubmitEditing={() => senhaRef.current?.focus()}
              />
            </View>

            <View style={styles.campo}>
              <Text style={styles.rotulo}>Senha</Text>
              <TextInput
                accessibilityLabel="Senha"
                style={styles.entrada}
                placeholder="Digite sua senha"
                placeholderTextColor="#696971"
                value={senha}
                ref={senhaRef}
                onChangeText={setSenha}
                secureTextEntry
                returnKeyType="go"
                onSubmitEditing={handleLogin}
              />
            </View>

            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: manterConectado }}
              hitSlop={8}
              style={styles.manter}
              onPress={() => setManterConectado(!manterConectado)}
            >
              <View style={[styles.caixa, manterConectado && styles.caixaMarcada]}>
                {manterConectado && <Ionicons name="checkmark" size={15} color="#ffffff" />}
              </View>
              <Text style={styles.textoManter}>Manter conectado</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Entrar"
              accessibilityState={{ disabled: carregando }}
              style={({ pressed }) => [styles.entrar, (pressed || carregando) && { opacity: 0.6 }]}
              onPress={handleLogin}
              disabled={carregando}
            >
              {carregando ? <ActivityIndicator color="#ffffff" /> : (
                <>
                  <Text style={styles.textoEntrar}>Entrar</Text>
                  <Ionicons name="arrow-forward" size={19} color="#ffffff" />
                </>
              )}
            </Pressable>

            <Text style={styles.rodape}>Sistema conectado à sua agência</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  tela: { flex: 1, backgroundColor: '#fdfcf8' },
  rolagem: { flexGrow: 1 },
  // Abertura preta que encosta no topo e nas laterais, com o canto inferior esquerdo bem arredondado.
  abertura: { backgroundColor: '#0e0e10', borderBottomLeftRadius: 92, minHeight: 180, justifyContent: 'center' },
  aberturaLinha: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingVertical: 40 },
  formulario: { width: '100%', maxWidth: 410, alignSelf: 'center', paddingHorizontal: 26, paddingVertical: 30, gap: 20 },
  titulo: { fontFamily: fontes.titulo, fontSize: 30, lineHeight: 33, letterSpacing: -0.6, color: '#141416' },
  avisoSaida: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#b13732', backgroundColor: '#fbe9e7' },
  textoAvisoSaida: { flex: 1, fontFamily: fontes.medio, fontSize: 14, lineHeight: 20, color: '#b13732' },
  campo: { gap: 7 },
  rotulo: { fontFamily: fontes.forte, fontSize: 14, color: '#141416' },
  entrada: { minHeight: 48, borderWidth: 1, borderColor: '#c4c4ca', borderRadius: 8, backgroundColor: '#ffffff', paddingHorizontal: 12, paddingVertical: 9,
    fontFamily: fontes.medio, fontSize: 16, color: '#141416' },
  manter: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'flex-start' },
  caixa: { width: 20, height: 20, borderRadius: 4, borderWidth: 1.5, borderColor: '#adadb4', backgroundColor: '#ffffff', alignItems: 'center', justifyContent: 'center' },
  caixaMarcada: { backgroundColor: '#0e0e10', borderColor: '#0e0e10' },
  textoManter: { fontFamily: fontes.texto, fontSize: 15, color: '#141416' },
  entrar: { minHeight: 52, borderRadius: 8, backgroundColor: '#0e0e10', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  textoEntrar: { fontFamily: fontes.forte, fontSize: 16, color: '#ffffff' },
  rodape: { fontFamily: fontes.texto, fontSize: 13, color: '#56565f', textAlign: 'center' },
  carregamento: { flex: 1, backgroundColor: '#0e0e10', alignItems: 'center', justifyContent: 'center', gap: 22 },
  textoCarregamento: { fontFamily: fontes.medio, fontSize: 15, color: '#e4e4eb' },
});
