// Protocolo compartilhado pelo app e painel; sem dependência de DOM ou React Native.
// Rádio pelo servidor (estilo Zello): a voz vai em pedaços de ~200 ms pela conexão já aberta com a API,
// que repassa na hora para o outro lado. Não há ligação para montar: chamar → o outro lado atende sozinho → canal ativo.
// media: abrir(opcoes) prepara a saída de áudio (opcoes.soOuvir: nunca abre o microfone); nativo = verdadeiro quando o
// aparelho toca sozinho a voz do rádio para todos (Android); microfone(modo, aoPedaco) com modo 'parado' | 'pronto'
// (microfone aberto, guardando a voz sem enviar) | 'enviando' (sai primeiro o que foi guardado) e, ao parar de enviar,
// devolve o último pedaço; tocar(pedaco); fimFala(); clear(). Opcional: destino(alvo, id) faz a voz sair direto do
// microfone para o servidor (Android), sem passar por aqui; sem ele, cada pedaço chega em aoPedaco e é enviado daqui.
export class RadioClient {
  // autoAtender(chamada): quem é chamado conecta sozinho, como num rádio (sem aceitar).
  // bipe(tipo): toca o bipe do rádio ('falar' ao apertar, 'ouvir' quando o outro começa a falar). A fala não espera o bipe.
  // aoAlertar(chamada): quem é chamado recebeu um alerta (entre motoristas; no terceiro, conecta).
  // aoAlertaAvulso(alerta): alguém mandou um alerta pelo chat, sem abrir o rádio ({ id, de: pessoa, em }).
  constructor({ hub, config, media, update, invite = () => {}, id = uuid, autoAtender = () => false, bipe = () => 0, aoAlertar = () => {}, aoAlertaAvulso = () => {} }) {
    Object.assign(this, { hub, config, media, update, invite, id, autoAtender, bipe, aoAlertar, aoAlertaAvulso });
    // apertado: botão de falar seguro com o canal livre (a tela já mostra "falando" antes da resposta do servidor).
    // retornos: pedidos de retorno em aberto ({ motoristaId, agenciaId, nome, em }). Na agência é a fila, por ordem de
    // chegada; no motorista, o próprio pedido (lista vazia = sem pedido). O pedido é só um registro: não abre conversa,
    // não ocupa o canal e não liga microfone.
    // geral (agência): rádio para todos em uso ({ apertado, falando, falaAte, ouvintes }) ou nulo.
    // ouvindoGeral (motorista): a agência está falando com todos ({ nome, falaAte, fala }) ou nulo.
    this.state = { chamada: null, eu: null, conectado: false, preparando: false, erro: '', apertado: false, retornos: [], geral: null, ouvindoGeral: null };
    // O servidor guarda os pedidos de retorno (true). Servidor antigo (false): o pedido vai como alerta para a agência
    // e a fila fica só neste aparelho. Nulo: ainda não se sabe.
    this.retornoServidor = null;
    this.closed = new Set(); this.held = false; this.disposed = false;
    // soltando: devolução da vez em andamento (microfone fechando + resposta do servidor). aperto: conta os toques no botão.
    this.soltando = null; this.aperto = 0;
    this.modo = 'parado'; this.micFila = Promise.resolve(); this.geracao = 0; this.seq = 0; this.avisoMs = 2000;
    // Rádio para todos: botão seguro, toques, número da fala dado pelo servidor, áudio aberto e devolução em andamento.
    this.geralHeld = false; this.geralAperto = 0; this.geralFala = 0; this.geralAberto = false; this.geralSoltando = null; this.geralFimMs = 2000;
    hub.on('RadioEstado', e => this.receive(e));
    hub.on('RadioVoz', v => this.ouvir(v));
    hub.on('RadioAlertaAvulso', a => { if (this.disposed) return; this.retornoPorAlerta(a); this.aoAlertaAvulso(a); });
    hub.on('RadioRetornos', lista => this.receberRetornos(lista));
    hub.on('GrupoRadio', e => this.receberGeral(e));
    hub.on('GrupoVoz', v => this.ouvirGeral(v));
    hub.onreconnecting(() => this.offline());
    hub.onreconnected(() => { this.emit({ conectado: true }); this.sincronizar(); });
    hub.onclose(() => { this.offline(); if (!this.disposed) this.retry = setTimeout(() => this.start(), 4000); });
  }
  emit(patch = {}) { this.state = { ...this.state, ...patch }; if (!this.disposed) this.update(this.state); }
  async start() {
    if (this.disposed) return;
    try {
      const c = await this.config(); if (this.disposed) return;
      this.emit({ eu: c.eu });
      await this.hub.start();
      if (this.disposed) { await this.hub.stop(); return; }
      this.emit({ conectado: true });
      this.sincronizar();
      clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => {
        if (this.state.conectado) this.hub.invoke('Batimento').catch(() => { this.offline(); this.hub.stop(); });
      }, 15000);
    } catch { if (!this.disposed) this.retry = setTimeout(() => this.start(), 5000); }
  }
  // Conversa em andamento (ex.: o rádio nativo do Android atendeu com o app fechado): a tela abre no mesmo estado.
  async sincronizar() {
    try { const atual = await this.hub.invoke('Atual'); if (atual) this.receive(atual); } catch { /* servidor antigo */ }
    try { this.receberRetornos(await this.hub.invoke('Retornos')); }
    catch (e) { if (metodoAusente(e)) this.retornoServidor = false; }
  }
  receberRetornos(lista) {
    if (this.disposed) return;
    this.retornoServidor = true;
    this.emit({ retornos: Array.isArray(lista) ? lista : [] });
  }
  // Fila guardada neste aparelho (só com o servidor antigo, que não guarda os pedidos).
  restaurarRetornos(lista) {
    if (this.disposed || this.retornoServidor === true || !Array.isArray(lista)) return;
    this.emit({ retornos: retornosValidos(lista) });
  }
  // Servidor antigo: o alerta que o motorista manda para a agência é o pedido de retorno dele.
  retornoPorAlerta(a) {
    if (this.retornoServidor !== false || this.state.eu?.perfil !== 'Agencia' || a?.de?.perfil !== 'Motorista') return;
    if (this.state.retornos.some(r => r.motoristaId === a.de.id)) return;
    this.emit({ retornos: [...retornosValidos(this.state.retornos), { motoristaId: a.de.id, agenciaId: a.de.agenciaId, nome: a.de.nome, em: a.em || new Date().toISOString() }] });
  }
  // Motorista: pede que a agência o chame. Devolve o pedido; vários toques não criam outro.
  async solicitarRetorno() {
    const eu = this.state.eu;
    if (!this.state.conectado || !eu) throw new Error('Rádio sem conexão. Aguarde a reconexão.');
    if (eu.perfil !== 'Motorista') throw new Error('Só o motorista solicita o retorno da agência.');
    const aberto = this.state.retornos.find(r => r.motoristaId === eu.id);
    if (aberto) return aberto;
    if (this.retornoServidor !== false) {
      try {
        const pedido = await this.hub.invoke('SolicitarRetorno');
        this.retornoServidor = true;
        if (pedido && !this.state.retornos.some(r => r.motoristaId === pedido.motoristaId)) this.emit({ retornos: [pedido] });
        return pedido;
      } catch (e) {
        if (!metodoAusente(e)) throw new Error(cleanError(e, 'Não foi possível enviar a solicitação.'));
        this.retornoServidor = false;
      }
    }
    await this.alertarAvulso('Agencia', eu.agenciaId);
    const pedido = { motoristaId: eu.id, agenciaId: eu.agenciaId, nome: eu.nome, em: new Date().toISOString() };
    this.emit({ retornos: [pedido] });
    return pedido;
  }
  async cancelarRetorno() {
    if (this.retornoServidor) {
      try { await this.hub.invoke('CancelarRetorno'); }
      catch (e) { throw new Error(cleanError(e, 'Não foi possível cancelar a solicitação.')); }
    }
    const eu = this.state.eu;
    this.emit({ retornos: this.state.retornos.filter(r => r.motoristaId !== eu?.id) });
  }
  // Agência: tira o pedido da fila sem chamar.
  async dispensarRetorno(motoristaId) {
    if (this.retornoServidor) {
      try { await this.hub.invoke('DispensarRetorno', motoristaId); }
      catch (e) { throw new Error(cleanError(e, 'Não foi possível dispensar a solicitação.')); }
    }
    this.emit({ retornos: this.state.retornos.filter(r => r.motoristaId !== motoristaId) });
  }
  async call(perfil, id) {
    if (this.state.chamada || this.state.preparando) return;
    if (!this.state.conectado) { this.emit({ erro: 'Rádio sem conexão. Aguarde a reconexão.' }); return; }
    this.emit({ preparando: true, erro: '' });
    try { this.receive(await this.hub.invoke('ChamarServidor', perfil, id, this.id())); }
    catch (e) { await this.end(); this.emit({ erro: cleanError(e) }); }
    finally { this.emit({ preparando: false }); }
  }
  // Entre motoristas: quem chamou envia um alerta (até três) para quem não está no app.
  // Alerta avulso pelo chat (BIP BIP ALERTA), inclusive para a agência. Devolve a mensagem de confirmação.
  async alertarAvulso(perfil, id) {
    if (!this.state.conectado) throw new Error('Rádio sem conexão. Aguarde a reconexão.');
    try { return await this.hub.invoke('AlertaAvulso', perfil, id); }
    catch (e) { throw new Error(cleanError(e, 'Não foi possível enviar o alerta.')); }
  }
  async alertar() {
    const c = this.state.chamada;
    if (!c || c.status !== 'Tocando' || c.origem.chave !== this.state.eu?.chave) return;
    try { this.receive(await this.hub.invoke('Alertar', c.id)); }
    catch (e) { this.emit({ erro: cleanError(e) }); }
  }
  async accept(automatico = false) {
    const c = this.state.chamada;
    if (!c || c.status !== 'Tocando' || c.destino.chave !== this.state.eu?.chave || this.atendendo === c.id) return;
    this.atendendo = c.id;
    try { this.receive(await this.hub.invoke('Acao', c.id, 'Atender')); }
    catch (e) {
      // Conexão automática que outro aparelho (ou o rádio nativo) atendeu primeiro: sem aviso. Se foi este aparelho,
      // o estado seguinte do servidor mostra a conversa ativa.
      this.atendendo = null;
      if (automatico) { if (this.state.chamada?.id === c.id && this.state.chamada.status === 'Tocando') { this.cleanup(); this.emit({ chamada: null }); } return; }
      await this.end(); this.emit({ erro: cleanError(e) });
    }
  }
  // Ao voltar para o app com uma chamada aguardando, conecta direto.
  atenderPendente() {
    const c = this.state.chamada;
    if (c?.status === 'Tocando' && c.destino.chave === this.state.eu?.chave) this.accept(true);
  }
  tocarBipe(tipo) {
    try { this.bipe(tipo); } catch { /* sem som */ }
  }
  receive(e) {
    if (this.disposed || this.closed.has(e.id) || !this.state.eu) return;
    const current = this.state.chamada;
    if (current && current.id === e.id && e.versao <= current.versao) return;
    const mine = e.origem.chave === this.state.eu.chave ? e.origemAparelho : e.destinoAparelho;
    if (mine && mine !== this.hub.connectionId) {
      if (current?.id === e.id) { this.cleanup(); this.emit({ chamada: null }); }
      return;
    }
    if (e.status === 'Encerrada') {
      this.closed.add(e.id); if (this.closed.size > 50) this.closed.delete(this.closed.values().next().value);
      if (current?.id === e.id) { this.cleanup(); this.emit({ chamada: null, erro: e.motivo || '' }); this.avisoBreve(e.motivo); }
      return;
    }
    if (current && current.id !== e.id) return;
    const nova = !current;
    const falanteAntes = current?.falante;
    this.emit({ chamada: e, erro: '' });
    clearTimeout(this.expiry);
    this.expiry = setTimeout(() => this.end('O tempo do rádio terminou.'), Math.max(0, Date.parse(e.expiraEm) - Date.now()));
    if (e.status === 'Tocando' && e.destino.chave === this.state.eu.chave) {
      if (!e.servidor) { this.end('Quem chamou está com o rádio antigo. Peça para atualizar o app ou o painel.'); return; }
      if (nova) this.invite(e);
      if ((e.alertas || 0) > (current?.alertas || 0)) this.aoAlertar(e);
      if (this.autoAtender(e)) this.accept(true);
    }
    if (e.status === 'Ativa') {
      // A agência retornou e o motorista conectou: o pedido dele está atendido (o servidor novo já avisa sozinho).
      if (this.retornoServidor !== true && e.origem.perfil === 'Agencia' && e.destino.perfil === 'Motorista' && this.state.retornos.some(r => r.motoristaId === e.destino.id))
        this.emit({ retornos: this.state.retornos.filter(r => r.motoristaId !== e.destino.id) });
      // Saída de áudio (alto-falante/fone) abre uma vez por conversa; o microfone só ao apertar.
      if (!this.aberto) {
        this.aberto = true;
        Promise.resolve().then(() => this.media.abrir()).catch(err => { if (this.state.chamada?.id === e.id) this.fail(err); });
      }
      const outro = falanteAntes && falanteAntes !== this.state.eu.chave;
      if (e.falante && e.falante !== this.state.eu.chave && e.falante !== falanteAntes) this.tocarBipe('ouvir');
      if (outro && e.falante !== falanteAntes) this.media.fimFala();
    }
    this.applyFloor();
  }
  // Pedaço de voz de quem tem a vez (o servidor só repassa de quem pode falar): toca na hora.
  ouvir(v) {
    const c = this.state.chamada;
    if (!c || v?.id !== c.id || c.status !== 'Ativa' || this.held) return;
    // Um pedaço perdido não derruba o rádio; só avisa se o aparelho não consegue tocar a voz.
    try { this.media.tocar(v); } catch (e) { if (e?.message) this.emit({ erro: e.message }); }
  }
  async press() {
    const atual = this.state.chamada;
    if (this.held || atual?.status !== 'Ativa') return;
    this.held = true;
    const aperto = ++this.aperto;
    // Canal livre: toca o bipe e o botão já fica "falando". O microfone abre na hora e guarda a voz; quando o
    // servidor der a vez, sai primeiro o que foi dito (o começo da fala não se perde).
    // A vez que eu mesmo acabei de soltar também é canal livre: o servidor leva uma fração de segundo para confirmar a
    // devolução e, nesse intervalo, apertar de novo ficava sem o bipe.
    const outroFalando = !!atual.falante && atual.falante !== this.state.eu?.chave && !!atual.falaAte && Date.parse(atual.falaAte) > Date.now();
    if (!outroFalando) { this.tocarBipe('falar'); this.emit({ apertado: true }); }
    this.applyFloor();
    try {
      // A devolução da fala anterior chega ao servidor antes do novo pedido (ele recusa o pedido de quem ainda está
      // com a vez). A espera tem limite: uma resposta que não vem não prende o botão.
      const devolucao = this.soltando;
      if (devolucao) {
        await Promise.race([devolucao, new Promise(resolve => setTimeout(resolve, 2500))]);
        if (this.soltando === devolucao) { this.soltando = null; this.applyFloor(); }
        // Soltou de novo (ou a conversa acabou) enquanto esperava: nada a pedir.
        if (!this.held || aperto !== this.aperto || this.state.chamada?.id !== atual.id) return;
      }
      const e = await this.hub.invoke('Acao', atual.id, 'PedirFala');
      this.receive(e);
      // Soltar antes da resposta nunca pode transmitir.
      if (!this.held) await this.release();
    } catch (e) { this.held = false; this.applyFloor(); this.emit({ erro: cleanError(e) }); }
  }
  async release() {
    this.held = false;
    // Uma devolução por vez, na ordem; quem apertar de novo espera por ela antes de pedir a vez.
    const anterior = this.soltando;
    const esta = this.soltando = (async () => {
      if (anterior) await anterior;
      // O último pedaço da fala sai antes de liberar a vez.
      await this.applyFloor();
      const c = this.state.chamada;
      if (c && this.state.conectado) try { this.receive(await this.hub.invoke('Acao', c.id, 'LiberarFala')); } catch { /* microfone já fechado */ }
    })().catch(() => {});
    await esta;
    if (this.soltando === esta) { this.soltando = null; this.applyFloor(); }
  }
  applyFloor() {
    clearTimeout(this.floorTimer);
    const c = this.state.chamada;
    const remaining = c?.falaAte ? Date.parse(c.falaAte) - Date.now() : 0;
    const valid = c?.status === 'Ativa' && remaining > 0 && this.state.conectado;
    // Com uma devolução em andamento, a vez que ainda aparece como minha é a que está sendo devolvida: o microfone
    // só guarda a voz ("pronto") até o servidor dar a vez nova.
    const minhaVez = Boolean(valid && this.held && !this.soltando && c.falante === this.state.eu?.chave);
    // Cada fala vai até 30 s (o servidor corta no mesmo tempo).
    if (remaining > 0) this.floorTimer = setTimeout(() => { this.held = false; this.applyFloor(); }, Math.min(remaining + 10, 30010));
    if (!this.held && this.state.apertado) this.emit({ apertado: false });
    const modo = minhaVez ? 'enviando' : this.held && c?.status === 'Ativa' && this.state.conectado ? 'pronto' : 'parado';
    return this.microfone(modo);
  }
  // As trocas de modo do microfone acontecem uma de cada vez, na ordem; um modo já superado por outro
  // pedido é pulado. Se a conversa acabar no meio (ex.: enquanto o celular pede a permissão), o microfone fecha de novo.
  microfone(modo) {
    if (modo === this.modo) return this.micFila;
    this.modo = modo;
    const id = this.state.chamada?.id, geracao = this.geracao;
    this.micFila = this.micFila.then(async () => {
      if (geracao !== this.geracao || modo !== this.modo) return;
      if (modo === 'enviando' && id) this.media.destino?.('Voz', id, 0);
      const ultimo = await this.media.microfone(modo, p => this.enviarVoz(id, p));
      if (geracao !== this.geracao) { if (modo !== 'parado') await this.media.microfone('parado', () => {}); return; }
      if (ultimo) this.enviarVoz(id, ultimo);
    }).catch(e => {
      if (modo === 'parado' || geracao !== this.geracao) return;
      // Sem microfone (permissão negada, ocupado): solta o botão e avisa depois de liberar a vez.
      const erro = cleanError(e, 'Não foi possível abrir o microfone.');
      this.held = false; this.modo = 'falhou';
      setTimeout(() => { this.release().finally(() => { if (geracao === this.geracao) this.emit({ erro }); }); }, 0);
    });
    return this.micFila;
  }
  enviarVoz(id, p) {
    if (!id || !p?.dados || this.state.chamada?.id !== id || !this.state.conectado) return;
    try { Promise.resolve(this.hub.send('Voz', id, p.fala, this.seq++, p.codec, p.dados)).catch(() => {}); } catch { /* pedaço perdido */ }
  }
  // ---- Rádio para todos (MIL-LIN): a agência segura o botão e fala; os motoristas online dela escutam. ----
  // Só a agência fala; não abre conversa nem mexe no rádio individual. motoristas: nulo = todos os online; lista de
  // ids = só eles. O microfone abre na hora e guarda a voz; quando o servidor dá a vez, sai primeiro o que foi dito.
  async pressGeral(motoristas = null) {
    if (this.geralHeld || this.state.chamada || this.state.preparando) return;
    if (!this.state.conectado) { this.emit({ erro: 'Rádio sem conexão. Aguarde a reconexão.' }); return; }
    this.geralHeld = true;
    const aperto = ++this.geralAperto;
    this.tocarBipe('falar');
    this.emit({ geral: { apertado: true, falando: false, falaAte: null, ouvintes: this.state.geral?.ouvintes ?? null }, erro: '' });
    try {
      if (!this.geralAberto) { this.geralAberto = true; await this.media.abrir(); }
      this.micGeral('pronto');
      // A devolução da fala anterior chega ao servidor antes do novo pedido.
      if (this.geralSoltando) await this.geralSoltando;
      if (!this.geralHeld || aperto !== this.geralAperto) return;
      const e = await this.hub.invoke('GeralFalar', motoristas);
      // Soltou antes da resposta: quem soltou já devolveu a vez, e nada foi transmitido.
      if (!this.geralHeld || aperto !== this.geralAperto) return;
      this.geralFala = e.fala;
      this.emit({ geral: { apertado: true, falando: true, falaAte: e.falaAte, ouvintes: e.ouvintes } });
      // Cada fala vai até 30 s (o servidor corta no mesmo tempo).
      clearTimeout(this.geralTimer);
      this.geralTimer = setTimeout(() => this.releaseGeral(), Math.max(0, Math.min(30010, Date.parse(e.falaAte) - Date.now() + 10)));
      await this.micGeral('enviando');
    } catch (e) {
      this.geralHeld = false; clearTimeout(this.geralTimer);
      await this.micGeral('parado');
      this.geralFala = 0;
      // Servidor que ainda não recebeu o rádio para todos (painel atualizado antes da API).
      this.emit({ geral: this.geralParado(), erro: metodoAusente(e) ? 'O rádio para todos ainda não está disponível no servidor.' : cleanError(e, 'Não foi possível falar com todos.') });
    }
  }
  async releaseGeral() {
    if (!this.geralHeld) return;
    this.geralHeld = false; clearTimeout(this.geralTimer);
    const esta = this.geralSoltando = (async () => {
      // O último pedaço da fala sai antes de liberar a vez.
      await this.micGeral('parado');
      if (this.state.conectado) try { await this.hub.invoke('GeralLiberar'); } catch { /* a fala vence sozinha em 30 s */ }
      this.geralFala = 0;
    })().catch(() => {});
    this.emit({ geral: this.geralParado() });
    await esta;
    if (this.geralSoltando === esta) this.geralSoltando = null;
  }
  // A agência saiu do rádio para todos: solta a vez e devolve o microfone.
  async fecharGeral() {
    await this.releaseGeral();
    if (this.geralSoltando) await this.geralSoltando;
    if (this.geralAberto && !this.state.chamada) { this.geralAberto = false; this.modo = 'parado'; try { this.media.clear(); } catch { /* mídia já fechada */ } }
    this.emit({ geral: null });
  }
  geralParado() { return this.state.geral ? { ...this.state.geral, apertado: false, falando: false, falaAte: null } : null; }
  micGeral(modo) {
    this.modo = modo;
    this.micFila = this.micFila.then(async () => {
      const ultimo = await this.media.microfone(modo, p => this.enviarGeral(p));
      if (ultimo) this.enviarGeral(ultimo);
    }).catch(e => {
      if (modo === 'parado') return;
      // Sem microfone (permissão negada, ocupado): solta o botão, devolve a vez e avisa.
      const erro = cleanError(e, 'Não foi possível abrir o microfone.');
      this.geralHeld = false; clearTimeout(this.geralTimer); this.geralFala = 0;
      Promise.resolve(this.hub.invoke('GeralLiberar')).catch(() => {});
      this.emit({ geral: this.geralParado(), erro });
    });
    return this.micFila;
  }
  enviarGeral(p) {
    if (!p?.dados || !this.geralFala || !this.state.conectado) return;
    try { Promise.resolve(this.hub.send('GeralVoz', this.geralFala, this.seq++, p.codec, p.dados)).catch(() => {}); } catch { /* pedaço perdido */ }
  }
  // Motorista: a agência começou (falante) ou terminou de falar com todos. No Android quem toca a voz e o bipe é o
  // rádio nativo (media.nativo), inclusive com a tela apagada; aqui fica só o aviso na tela.
  receberGeral(e) {
    if (this.disposed || e?.grupoId !== RADIO_GERAL || this.state.eu?.perfil !== 'Motorista') return;
    clearTimeout(this.geralFim);
    if (e.falante) {
      const nova = this.state.ouvindoGeral?.fala !== e.fala;
      this.emit({ ouvindoGeral: { nome: e.falante.nome, falaAte: e.falaAte, fala: e.fala } });
      if (nova && !this.state.chamada) this.tocarBipe('ouvir');
      // Fim que não chegou (conexão caiu no meio): a fala nunca passa de 30 s.
      this.geralFim = setTimeout(() => this.fimGeral(), 32000);
      return;
    }
    if (this.geralAberto) try { this.media.fimFala(); } catch { /* sem áudio aberto */ }
    // Os últimos pedaços ainda tocam antes de o aviso sair.
    this.geralFim = setTimeout(() => this.fimGeral(), this.geralFimMs);
  }
  fimGeral() {
    clearTimeout(this.geralFim);
    if (this.state.ouvindoGeral) this.emit({ ouvindoGeral: null });
    if (this.geralAberto && !this.state.chamada && this.state.eu?.perfil === 'Motorista') { this.geralAberto = false; try { this.media.clear(); } catch { /* mídia já fechada */ } }
  }
  // Pedaço de voz da agência para todos. Com o rádio individual aberto, a conversa tem a preferência.
  ouvirGeral(v) {
    if (this.disposed || v?.grupoId !== RADIO_GERAL || this.state.chamada || this.media.nativo || this.state.eu?.perfil !== 'Motorista') return;
    if (!this.geralAberto) { this.geralAberto = true; Promise.resolve().then(() => this.media.abrir({ soOuvir: true })).catch(() => {}); }
    // Números de fala separados dos da conversa (o tocador recomeça a cada fala nova).
    try { this.media.tocar({ ...v, id: 'geral', fala: 1000000 + v.fala }); } catch (e) { if (e?.message) this.emit({ erro: e.message }); }
  }
  async end(message = '') {
    const c = this.state.chamada;
    this.cleanup(); this.emit({ chamada: null, erro: message }); this.avisoBreve(message);
    if (c) {
      this.closed.add(c.id);
      try { await this.hub.invoke('Acao', c.id, 'Encerrar'); } catch { /* expiração também limpa o servidor */ }
    }
  }
  fail(e) { return this.end(cleanError(e)); }
  // Aviso de conversa encerrada fica só 2 s na tela.
  avisoBreve(mensagem) {
    clearTimeout(this.avisoTimer);
    if (!mensagem) return;
    this.avisoTimer = setTimeout(() => { if (this.state.erro === mensagem && !this.state.chamada) this.emit({ erro: '' }); }, this.avisoMs);
  }
  offline() {
    const c = this.state.chamada; if (c) this.closed.add(c.id);
    clearTimeout(this.geralFim);
    this.cleanup(); this.emit({ conectado: false, chamada: null, geral: this.geralParado(), ouvindoGeral: null, erro: c ? 'Conexão perdida. Chame novamente quando reconectar.' : this.state.erro });
    if (c) this.avisoBreve(this.state.erro);
  }
  cleanup() {
    this.held = false; this.aberto = false; this.atendendo = null; this.soltando = null;
    // A mídia fecha logo abaixo: o rádio para todos reabre o áudio no próximo uso.
    this.geralHeld = false; this.geralAberto = false; this.geralFala = 0; clearTimeout(this.geralTimer);
    this.state = { ...this.state, apertado: false };
    clearTimeout(this.floorTimer); clearTimeout(this.expiry);
    this.modo = 'parado'; this.geracao++;
    try { this.media.clear(); } catch { /* mídia já fechada */ }
  }
  async dispose() {
    this.disposed = true; clearInterval(this.heartbeat); clearTimeout(this.retry); clearTimeout(this.avisoTimer); clearTimeout(this.geralFim); clearTimeout(this.geralTimer);
    if (this.geralHeld) Promise.resolve(this.hub.invoke('GeralLiberar')).catch(() => {});
    await this.end(); await this.hub.stop();
  }
}
export function uuid() { return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const n = Math.random() * 16 | 0; return (c === 'x' ? n : (n & 3) | 8).toString(16); }); }
// Rádio para todos: os apps recebem a fala da agência como a de um "grupo" reservado (os grupos de verdade têm id positivo).
export const RADIO_GERAL = -1;
// Pedido de retorno vale por 2 h (o mesmo prazo do servidor).
export const VALIDADE_RETORNO_MS = 2 * 60 * 60 * 1000;
export function retornosValidos(lista, agora = Date.now()) {
  return (Array.isArray(lista) ? lista : []).filter(r => r && Number.isFinite(r.motoristaId) && agora - Date.parse(r.em) < VALIDADE_RETORNO_MS)
    .sort((x, y) => Date.parse(x.em) - Date.parse(y.em));
}
// Servidor que ainda não tem o método pedido (API antiga).
function metodoAusente(e) { return /does not exist|n[aã]o existe|unknown hub method|method not found/i.test(e?.message || ''); }
export function cleanError(e, padrao = 'Não foi possível conectar o rádio.') { return (e?.message || padrao).replace(/^.*HubException:\s*/, ''); }
