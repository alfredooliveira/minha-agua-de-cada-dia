'use strict';
/*
 * Minha Água De Cada Dia — telas do app.
 * Os dados ficam no banco do celular; esta tela conversa com ele por window.Android (MainActivity.Ponte).
 */

// ============================================================== utilidades

var E = null;                 // estado atual (Android.estado())
var aba = 'hoje';
var diaHistorico = null;      // 'aaaa-mm-dd' mostrado no histórico
var periodoGraficos = 7;
var versaoNova = null;        // {versao, apk} quando houver versão nova no GitHub
var gravando = null;          // local cuja tag está sendo gravada
var copiaResumo = null;

var MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
var SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
var SEMANA_CURTA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
var ICONES_LOCAL = ['🧊', '🚰', '💼', '🎒', '🏠', '🛏️', '🛋️', '🍽️', '🚗', '🏋️', '🖥️', '🏫', '🏥', '⛪', '🌳', '💧'];
var ICONES_BEBIDA = ['💧', '🍋', '☕', '🍵', '🧃', '🥛', '🥤', '⚡', '🥥', '🍺', '🍷', '🍶', '🧉', '🍹', '🥃', '🫖'];

function $(sel) { return document.querySelector(sel); }

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

/** 1250 → "1,25" */
function L(ml) { return (ml / 1000).toFixed(2).replace('.', ','); }

/** "Almoço; Calor" → ["Almoço", "Calor"] (vários motivos ficam separados por ponto e vírgula). */
function partesMotivo(m) {
  var vistos = {};
  return String(m || '').split(';').map(function (x) { return x.trim(); }).filter(function (x) {
    if (!x || vistos[x.toLowerCase()]) return false;
    vistos[x.toLowerCase()] = true;
    return true;
  });
}

/**
 * Volumes sugeridos: primeiro os mais usados (do histórico dos últimos 60 dias), depois os comuns,
 * até 'total' valores, em ordem crescente. Devolve {lista, frequentes}.
 */
function volumesSugeridos(frequentes, comuns, total) {
  var lista = [];
  (frequentes || []).forEach(function (v) { if (lista.indexOf(v) < 0 && lista.length < total) lista.push(v); });
  var freq = lista.slice();
  comuns.forEach(function (v) { if (lista.indexOf(v) < 0 && lista.length < total) lista.push(v); });
  lista.sort(function (a, b) { return a - b; });
  return { lista: lista, frequentes: freq };
}

function chipsVolume(sug, atributo) {
  return sug.lista.map(function (v) {
    return '<button class="chip' + (sug.frequentes.indexOf(v) >= 0 ? ' freq' : '') + '" ' + atributo + '="' + v + '">' + v + '</button>';
  }).join('') + (sug.frequentes.length ? '<div class="pequeno legenda-freq">★ mais usados por você</div>' : '');
}

function doisDig(n) { return (n < 10 ? '0' : '') + n; }

function hora(ms) { var d = new Date(ms); return doisDig(d.getHours()) + ':' + doisDig(d.getMinutes()); }

function diaDe(ms) { var d = new Date(ms); return d.getFullYear() + '-' + doisDig(d.getMonth() + 1) + '-' + doisDig(d.getDate()); }

function dataDe(dia) { var p = dia.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }

function somarDias(dia, n) { var d = dataDe(dia); d.setDate(d.getDate() + n); return diaDe(d.getTime()); }

function dataLonga(dia) {
  var d = dataDe(dia);
  return SEMANA[d.getDay()] + ', ' + d.getDate() + ' de ' + MESES[d.getMonth()] + (d.getFullYear() !== new Date().getFullYear() ? ' de ' + d.getFullYear() : '');
}

function dataCurta(dia) { var p = dia.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }

function nomeDoDia(dia) {
  if (dia === E.hoje) return 'Hoje';
  if (dia === somarDias(E.hoje, -1)) return 'Ontem';
  return dataLonga(dia);
}

/** Chama o Android e devolve o JSON da resposta; mostra o erro se houver. */
function chamar(nome) {
  var args = Array.prototype.slice.call(arguments, 1);
  var r;
  try {
    r = JSON.parse(Android[nome].apply(Android, args));
  } catch (e) {
    r = { erro: 'Falha interna: ' + e.message };
  }
  if (r && r.erro) aviso(r.erro);
  return r;
}

function vibrar(ms) { try { Android.vibrar(ms || 25); } catch (e) { } }

function carregar() {
  var r = chamar('estado');
  if (r && !r.erro) E = r;
  return E;
}

function bebida(codigo) {
  for (var i = 0; i < E.bebidas.length; i++) if (E.bebidas[i].codigo === codigo) return E.bebidas[i];
  return { codigo: codigo, nome: 'Bebida', icone: '🍶', contaMeta: false, ml: 200, ativo: false };
}

function local(id) {
  for (var i = 0; i < E.locais.length; i++) if (E.locais[i].id === id) return E.locais[i];
  return null;
}

function botoes(chave) {
  var p = String(E.ajustes[chave] || '').split(',');
  return [parseInt(p[0], 10) || 250, parseInt(p[1], 10) || 500];
}

// ============================================================== aviso rápido (rodapé)

var temporizadorAviso = null;

/** Mostra um aviso no rodapé. 'acoes' = [{texto, fn}] */
function aviso(texto, acoes, ms) {
  var a = $('#aviso');
  var html = '<div class="txt">' + esc(texto) + '</div>';
  (acoes || []).forEach(function (x, i) { html += '<button data-i="' + i + '">' + esc(x.texto) + '</button>'; });
  a.innerHTML = html;
  a.classList.remove('oculto');
  Array.prototype.forEach.call(a.querySelectorAll('button'), function (b) {
    b.onclick = function () { fecharAviso(); acoes[+b.getAttribute('data-i')].fn(); };
  });
  clearTimeout(temporizadorAviso);
  temporizadorAviso = setTimeout(fecharAviso, ms || (acoes && acoes.length ? 6000 : 3500));
}

function fecharAviso() { $('#aviso').classList.add('oculto'); }

// ============================================================== janela (por baixo)

var aoFecharJanela = null;

var receptorProva = null;      // quem recebe a foto/vídeo quando a câmera ou a galeria devolve

function abrirJanela(html, aoFechar) {
  fecharAviso();
  receptorProva = null;
  var j = $('#janela');
  j.innerHTML = html;
  j.classList.remove('oculto');
  $('#fundo-janela').classList.remove('oculto');
  j.scrollTop = 0;
  aoFecharJanela = aoFechar || null;
  return j;
}

function fecharJanela() {
  $('#janela').classList.add('oculto');
  $('#fundo-janela').classList.add('oculto');
  $('#janela').innerHTML = '';
  var f = aoFecharJanela;
  aoFecharJanela = null;
  if (f) f();
}

function janelaAberta() { return !$('#janela').classList.contains('oculto'); }

function confirmar(titulo, texto, botaoSim, fn, perigo) {
  var j = abrirJanela('<h2>' + esc(titulo) + '</h2><p class="sub">' + esc(texto) + '</p>' +
    '<div class="linha-btn"><button class="btn" id="nao">Cancelar</button><button class="btn ' + (perigo ? 'perigo' : 'principal') + '" id="sim">' + esc(botaoSim) + '</button></div>');
  j.querySelector('#nao').onclick = fecharJanela;
  j.querySelector('#sim').onclick = function () { fecharJanela(); fn(); };
}

// ============================================================== navegação

function irPara(nova) {
  fecharAviso();
  aba = nova;
  Array.prototype.forEach.call(document.querySelectorAll('#abas button'), function (b) {
    b.classList.toggle('ativa', b.getAttribute('data-aba') === nova);
  });
  if (nova === 'historico' && !diaHistorico) diaHistorico = E.hoje;
  desenhar();
  window.scrollTo(0, 0);
}

function desenhar() {
  if (!E) { $('#conteudo').innerHTML = '<div class="vazio">Carregando…</div>'; return; }
  var f = { hoje: telaHoje, historico: telaHistorico, graficos: telaGraficos, tags: telaTags, ajustes: telaAjustes }[aba];
  f();
}

// ============================================================== registrar

/** Registro rápido de água pelos botões grandes. */
function registrarRapido(ml) {
  var antes = E.agua;
  var r = chamar('registrar', JSON.stringify({ ml: ml, bebida: 'agua' }));
  if (!r || r.erro) return;
  vibrar(30);
  carregar();
  desenhar();
  if (antes < E.meta && E.agua >= E.meta) { festa(); return; }
  aviso('+' + ml + ' ml de água', [
    { texto: 'Desfazer', fn: function () { chamar('apagarRegistro', String(r.id)); carregar(); desenhar(); } },
    { texto: 'Detalhes', fn: function () { var reg = registroDeHoje(r.id); if (reg) janelaRegistro(reg, { focarMotivo: true }); } }
  ]);
}

function registroDeHoje(id) {
  for (var i = 0; i < E.registros.length; i++) if (E.registros[i].id === id) return E.registros[i];
  return null;
}

function festa() {
  vibrar(80);
  var j = abrirJanela('<div class="festa"><div class="grande-emoji">🎉</div><h2>Meta do dia cumprida!</h2>' +
    '<p class="sub">Você bebeu ' + L(E.agua) + ' L hoje.' +
    (E.sequencia > 1 ? '<br>🔥 São <b>' + E.sequencia + ' dias seguidos</b> cumprindo a meta.' : '') + '</p>' +
    '<div class="linha-btn"><button class="btn principal" id="ok">Ótimo!</button></div></div>');
  j.querySelector('#ok').onclick = fecharJanela;
}

/**
 * Janela de registro: novo (reg sem id) ou edição (reg com id).
 * Campos: bebida, quantidade, dia e hora, local, onde/por quê.
 */
function janelaRegistro(reg, opcoes) {
  opcoes = opcoes || {};
  var novo = !reg || !reg.id;
  var agora = Date.now();
  var r = {
    id: novo ? 0 : reg.id,
    bebida: (reg && reg.bebida) || opcoes.bebida || 'agua',
    ml: (reg && reg.ml) || 0,
    quando: (reg && reg.quando) || 0,
    local: (reg && reg.local) || 0,
    motivo: (reg && reg.motivo) || ''
  };
  if (!r.ml) r.ml = bebida(r.bebida).ml;
  if (!r.quando) {
    if (opcoes.dia && opcoes.dia !== diaDe(agora)) {
      var d = dataDe(opcoes.dia); d.setHours(12, 0, 0, 0); r.quando = d.getTime();
    } else r.quando = agora;
  }

  var bebidas = E.bebidas.filter(function (b) { return b.ativo || b.codigo === r.bebida; });
  var COMUNS_AGUA = [100, 150, 200, 250, 300, 350, 500, 750, 1000];
  function sugestoesDe(codigo) {
    var f = E.frequentes && E.frequentes.agua ? E.frequentes.agua[codigo] : null;
    return volumesSugeridos(f, COMUNS_AGUA, 8);
  }

  var html = '<h2>' + (novo ? (r.bebida === 'agua' && !opcoes.outraBebida ? 'Registrar água' : 'Registrar bebida') : 'Editar registro') + '</h2>';
  html += '<label class="campo">Bebida</label><div class="chips" id="bebidas">';
  bebidas.forEach(function (b) {
    html += '<button class="chip' + (b.codigo === r.bebida ? ' sel' : '') + '" data-b="' + esc(b.codigo) + '">' + esc(b.icone + ' ' + b.nome) + '</button>';
  });
  html += '</div><div class="pequeno" id="conta"></div>';

  html += '<label class="campo">Quantidade (ml)</label><input type="number" id="ml" inputmode="numeric" min="1" max="5000" value="' + r.ml + '">';
  html += '<div class="chips" style="margin-top:8px" id="sugestoes">' + chipsVolume(sugestoesDe(r.bebida), 'data-ml') + '</div>';

  html += '<div class="duas"><div><label class="campo">Dia</label><input type="date" id="dia" max="' + diaDe(agora) + '" value="' + diaDe(r.quando) + '"></div>' +
    '<div><label class="campo">Hora</label><input type="time" id="hora" value="' + hora(r.quando) + '"></div></div>';

  html += '<label class="campo">Local</label><div class="chips" id="locais"></div>' +
    '<div id="novo-local" class="caixa oculto">' +
    '<input type="text" id="nl-nome" maxlength="40" placeholder="Nome do local (ex.: Academia)">' +
    '<div class="chips" id="nl-icones" style="margin-top:8px"></div>' +
    '<div class="duas" style="margin-top:8px"><input type="number" id="nl-ml" inputmode="numeric" min="10" max="5000" placeholder="Quantidade padrão (ml)">' +
    '<button class="btn principal" id="nl-criar">Criar local</button></div>' +
    '<div class="pequeno" style="margin-top:6px">Depois, se quiser, grave uma tag para ele na aba Tags.</div></div>';

  html += '<label class="campo">Onde / por quê (opcional, pode marcar vários)</label><div class="chips" id="motivos">';
  var motivosDoRegistro = partesMotivo(r.motivo);
  var listaMotivos = (E.motivos || []).slice();
  motivosDoRegistro.slice().reverse().forEach(function (m) { if (listaMotivos.indexOf(m) < 0) listaMotivos.unshift(m); });
  listaMotivos.forEach(function (m) {
    html += '<button class="chip mini' + (motivosDoRegistro.indexOf(m) >= 0 ? ' sel' : '') + '" data-m="' + esc(m) + '">' + esc(m) + '</button>';
  });
  html += '</div><input type="text" id="motivo" maxlength="60" style="margin-top:8px" placeholder="Outro motivo (é somado aos marcados)…" value="">';

  html += '<label class="campo">Prova (opcional)</label><div id="prova"></div>';

  html += '<div class="linha-btn">' + (novo ? '<button class="btn" id="cancelar">Cancelar</button>' : '<button class="btn perigo" id="apagar">Apagar</button>') +
    '<button class="btn principal" id="salvar">Salvar</button></div>';

  var j = abrirJanela(html);
  var campoMl = j.querySelector('#ml');

  // ---- prova: foto ou vídeo (câmera ou galeria). Registro já salvo: anexa na hora. Registro novo: anexa ao salvar.
  var prova = reg && reg.prova ? { nome: reg.prova, tipo: reg.provaTipo, origem: reg.provaOrigem } : null;
  var esperandoProva = '';
  var confirmandoRemocao = false;
  function desenharProva() {
    var caixa = j.querySelector('#prova');
    if (!caixa) return;
    var h;
    if (esperandoProva) {
      h = '<div class="caixa pequeno">⏳ ' + esc(esperandoProva) + '</div>';
    } else if (prova) {
      var origem = prova.origem === 'galeria' ? 'escolhida da galeria' : 'feita na hora pela câmera';
      var miniatura = prova.tipo === 'foto'
        ? '<img class="miniatura" id="ver-prova" src="file://' + esc(E.sistema.pastaProvas + '/' + prova.nome) + '" onerror="this.outerHTML=\'<div class=&quot;miniatura&quot; id=&quot;ver-prova&quot;>📷</div>\'">'
        : '<div class="miniatura" id="ver-prova">🎥</div>';
      h = '<div class="prova">' + miniatura + '<div class="info"><b>' + (prova.tipo === 'foto' ? '📷 Foto' : '🎥 Vídeo') + '</b>' +
        '<span class="pequeno">' + origem + '</span>' +
        '<div class="chips" style="margin-top:6px"><button class="chip mini" id="abrir-prova">Ver</button>' +
        '<button class="chip mini" id="trocar-prova">Trocar</button>' +
        '<button class="chip mini perigo" id="remover-prova">' + (confirmandoRemocao ? 'Toque de novo para remover' : 'Remover') + '</button></div></div></div>';
    } else {
      h = '<div class="chips"><button class="chip mini" data-cap="foto">📷 Tirar foto</button>' +
        '<button class="chip mini" data-cap="video">🎥 Gravar vídeo (até 30 s)</button>' +
        '<button class="chip mini" data-cap="galeria">🖼️ Da galeria</button></div>' +
        '<div class="pequeno" style="margin-top:6px">Mostra que o registro foi de verdade. A marca “feita na hora” só aparece em foto ou vídeo da câmera.</div>';
    }
    caixa.innerHTML = h;
    Array.prototype.forEach.call(caixa.querySelectorAll('[data-cap]'), function (b) {
      b.onclick = function () { pedirProva(b.getAttribute('data-cap')); };
    });
    var x;
    if ((x = caixa.querySelector('#abrir-prova'))) x.onclick = function () { Android.abrirProva(prova.nome); };
    if ((x = caixa.querySelector('#ver-prova'))) x.onclick = function () { Android.abrirProva(prova.nome); };
    if ((x = caixa.querySelector('#trocar-prova'))) x.onclick = function () { prova = null; confirmandoRemocao = false; desenharProva(); };
    if ((x = caixa.querySelector('#remover-prova'))) x.onclick = function () {
      if (!confirmandoRemocao) { confirmandoRemocao = true; desenharProva(); return; }
      confirmandoRemocao = false;
      if (!novo) {
        var res = chamar('definirProva', String(r.id), JSON.stringify({ nome: '' }));
        if (!res || res.erro) return;
        carregar(); desenhar();
        aviso('Prova removida.');
      }
      prova = null;
      desenharProva();
    };
  }
  function pedirProva(qual) {
    esperandoProva = qual === 'galeria' ? 'Escolha a foto ou o vídeo…' : (qual === 'video' ? 'Gravando o vídeo…' : 'Tirando a foto…');
    desenharProva();
    receptorProva = function (json, erro) {
      esperandoProva = '';
      receptorProva = null;
      if (json) {
        var p = JSON.parse(json);
        if (!novo) {
          var res = chamar('definirProva', String(r.id), JSON.stringify(p));
          if (!res || res.erro) { desenharProva(); return; }
          carregar(); desenhar();
          aviso(p.tipo === 'foto' ? 'Foto anexada ao registro.' : 'Vídeo anexado ao registro.');
        }
        prova = p;
      } else if (erro) {
        aviso(erro, null, 6000);
      }
      desenharProva();
    };
    if (qual === 'galeria') Android.provaGaleria();
    else Android.provaCamera(qual);
  }
  desenharProva();
  if (opcoes.prova && !prova) pedirProva(opcoes.prova);

  function mostrarConta() {
    var b = bebida(r.bebida);
    j.querySelector('#conta').textContent = b.contaMeta ? '✓ Conta na meta de água' : 'Fica registrada à parte (não conta na meta de água)';
  }
  mostrarConta();

  Array.prototype.forEach.call(j.querySelectorAll('#bebidas .chip'), function (c) {
    c.onclick = function () {
      r.bebida = c.getAttribute('data-b');
      Array.prototype.forEach.call(j.querySelectorAll('#bebidas .chip'), function (x) { x.classList.toggle('sel', x === c); });
      if (novo) campoMl.value = bebida(r.bebida).ml;
      mostrarConta();
      j.querySelector('#sugestoes').innerHTML = chipsVolume(sugestoesDe(r.bebida), 'data-ml');
      ligarSugestoes();
    };
  });
  function ligarSugestoes() {
    Array.prototype.forEach.call(j.querySelectorAll('#sugestoes [data-ml]'), function (c) {
      c.onclick = function () { campoMl.value = c.getAttribute('data-ml'); };
    });
  }
  ligarSugestoes();
  // ---- local: botões pequenos, com "+ Novo local" que cria ali mesmo
  var localSel = r.local;
  function desenharLocais() {
    var lista = E.locais.filter(function (l) { return (l.ativo || l.id === localSel) && l.tipo !== 'banheiro'; });
    var h = '<button class="chip mini' + (localSel ? '' : ' sel') + '" data-l="0">Sem local</button>';
    lista.forEach(function (l) {
      h += '<button class="chip mini' + (l.id === localSel ? ' sel' : '') + '" data-l="' + l.id + '">' + esc(l.icone + ' ' + l.nome) + (l.ativo ? '' : ' (apagado)') + '</button>';
    });
    h += '<button class="chip mini novo" id="abrir-novo-local">＋ Novo local</button>';
    var caixa = j.querySelector('#locais');
    caixa.innerHTML = h;
    Array.prototype.forEach.call(caixa.querySelectorAll('[data-l]'), function (c) {
      c.onclick = function () { localSel = +c.getAttribute('data-l'); desenharLocais(); };
    });
    caixa.querySelector('#abrir-novo-local').onclick = function () {
      var nl = j.querySelector('#novo-local');
      nl.classList.toggle('oculto');
      if (!nl.classList.contains('oculto')) {
        j.querySelector('#nl-ml').value = parseInt(campoMl.value, 10) || 250;
        j.querySelector('#nl-nome').focus();
      }
    };
  }
  desenharLocais();
  var iconeNovo = '💧';
  j.querySelector('#nl-icones').innerHTML = ICONES_LOCAL.map(function (ic) {
    return '<button class="chip emoji mini' + (ic === iconeNovo ? ' sel' : '') + '" data-nic="' + esc(ic) + '">' + esc(ic) + '</button>';
  }).join('');
  Array.prototype.forEach.call(j.querySelectorAll('[data-nic]'), function (c) {
    c.onclick = function () {
      iconeNovo = c.getAttribute('data-nic');
      Array.prototype.forEach.call(j.querySelectorAll('[data-nic]'), function (x) { x.classList.toggle('sel', x === c); });
    };
  });
  j.querySelector('#nl-criar').onclick = function () {
    var dados = { nome: j.querySelector('#nl-nome').value.trim(), ml: parseInt(j.querySelector('#nl-ml').value, 10) || 0, icone: iconeNovo };
    if (!dados.nome) { aviso('Dê um nome ao local.'); return; }
    if (!(dados.ml >= 10 && dados.ml <= 5000)) { aviso('Quantidade deve ficar entre 10 e 5000 ml.'); return; }
    var res = chamar('salvarLocal', JSON.stringify(dados));
    if (!res || res.erro) return;
    carregar();
    localSel = res.id;
    j.querySelector('#novo-local').classList.add('oculto');
    j.querySelector('#nl-nome').value = '';
    desenharLocais();
    vibrar(25);
    aviso('Local “' + dados.nome + '” criado.');
  };

  // ---- motivos: vários botões podem ficar marcados (um toque marca, outro desmarca) + texto livre somado
  var campoMotivo = j.querySelector('#motivo');
  var motivosSel = motivosDoRegistro.slice();
  function marcarMotivos() {
    Array.prototype.forEach.call(j.querySelectorAll('[data-m]'), function (x) { x.classList.toggle('sel', motivosSel.indexOf(x.getAttribute('data-m')) >= 0); });
  }
  Array.prototype.forEach.call(j.querySelectorAll('[data-m]'), function (c) {
    c.onclick = function () {
      var m = c.getAttribute('data-m');
      var i = motivosSel.indexOf(m);
      if (i >= 0) motivosSel.splice(i, 1); else motivosSel.push(m);
      marcarMotivos();
    };
  });
  if (opcoes.focarMotivo) setTimeout(function () { var m = j.querySelector('#motivos'); if (m) m.scrollIntoView({ block: 'center' }); }, 200);

  var cancelar = j.querySelector('#cancelar');
  if (cancelar) cancelar.onclick = fecharJanela;
  var apagar = j.querySelector('#apagar');
  if (apagar) apagar.onclick = function () {
    confirmar('Apagar registro?', r.ml + ' ml às ' + hora(r.quando) + '. Isso não pode ser desfeito.', 'Apagar', function () {
      var x = chamar('apagarRegistro', String(r.id));
      if (x && !x.erro) { aviso('Registro apagado.'); carregar(); desenhar(); }
    }, true);
  };

  j.querySelector('#salvar').onclick = function () {
    var ml = parseInt(campoMl.value, 10);
    if (!(ml >= 1 && ml <= 5000)) { aviso('Quantidade deve ficar entre 1 e 5000 ml.'); return; }
    var dia = j.querySelector('#dia').value, hh = j.querySelector('#hora').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}/.test(hh)) { aviso('Confira o dia e a hora.'); return; }
    var d = dataDe(dia);
    d.setHours(+hh.substr(0, 2), +hh.substr(3, 2), novo ? new Date().getSeconds() : 0, 0);
    var quando = d.getTime();
    if (quando > Date.now() + 60000) { aviso('O horário não pode ficar no futuro.'); return; }
    var dados = {
      ml: ml,
      bebida: r.bebida,
      quando: quando,
      local: localSel || 0,
      motivo: partesMotivo(motivosSel.concat([campoMotivo.value.replace(/;/g, ',')]).join(';')).join('; ')
    };
    if (novo && prova) { dados.prova = prova.nome; dados.provaTipo = prova.tipo; dados.provaOrigem = prova.origem; }
    if (esperandoProva) { aviso('Espere a foto ou o vídeo terminar de chegar.'); return; }
    var antes = E.agua;
    var res;
    if (novo) res = chamar('registrar', JSON.stringify(dados));
    else { dados.id = r.id; res = chamar('editarRegistro', JSON.stringify(dados)); }
    if (!res || res.erro) return;
    vibrar(30);
    fecharJanela();
    carregar();
    if (aba === 'historico') diaHistorico = dia;
    desenhar();
    if (antes < E.meta && E.agua >= E.meta) festa();
    else aviso(novo ? 'Registrado: ' + ml + ' ml de ' + bebida(r.bebida).nome.toLowerCase() : 'Registro alterado.');
  };
}

// ============================================================== tela: Hoje

function alertas() {
  var h = '';
  var s = E.sistema || {};
  if (versaoNova) {
    h += '<div class="alerta azul"><div class="txt">🆕 <b>Versão ' + esc(versaoNova.versao) + ' disponível</b></div>' +
      '<button class="btn principal pequeno" id="instalar">Instalar agora</button></div>';
  }
  if (!s.notificacoes) h += '<div class="alerta"><div class="txt">🔕 As notificações estão desligadas: os lembretes não vão aparecer.</div><button class="btn pequeno" id="a-notif">Ativar</button></div>';
  else if (!s.bateria && E.ajustes.lembretes === '1') h += '<div class="alerta"><div class="txt">🔋 Para os lembretes chegarem na hora, libere o app da economia de bateria.</div><button class="btn pequeno" id="a-bat">Liberar</button></div>';
  if (s.nfc && !s.nfcLigado) h += '<div class="alerta"><div class="txt">📡 O NFC está desligado: as tags não vão funcionar.</div><button class="btn pequeno" id="a-nfc">Ligar</button></div>';
  h += alertaDiario();
  var ultimo = parseInt(E.ajustes.ultimo_backup, 10) || 0;
  var temDados = E.sequencia > 0 || E.registros.length > 0;
  if (temDados && Date.now() - ultimo > 7 * 86400000) {
    h += '<div class="alerta"><div class="txt">💾 ' + (ultimo ? 'Última cópia de segurança há ' + Math.floor((Date.now() - ultimo) / 86400000) + ' dias.' : 'Você ainda não fez uma cópia de segurança.') + '</div><button class="btn pequeno" id="a-copia">Salvar</button></div>';
  }
  return h;
}

function ligarAlertas(raiz) {
  var b;
  if ((b = raiz.querySelector('#instalar'))) b.onclick = instalarVersaoNova;
  if ((b = raiz.querySelector('#a-notif'))) b.onclick = function () { Android.pedirNotificacoes(); };
  if ((b = raiz.querySelector('#a-bat'))) b.onclick = function () { Android.pedirBateria(); };
  if ((b = raiz.querySelector('#a-nfc'))) b.onclick = function () { Android.abrirAjustesNfc(); };
  if ((b = raiz.querySelector('#a-copia'))) b.onclick = salvarCopia;
  ligarAlertaDiario(raiz);
}

function anel(agua, meta) {
  var pct = meta > 0 ? agua / meta : 0;
  var r = 64, c = 2 * Math.PI * r;
  var cheio = Math.min(1, pct);
  return '<div class="anel"><svg width="150" height="150" viewBox="0 0 150 150">' +
    '<circle cx="75" cy="75" r="' + r + '" fill="none" stroke="#E3F1FB" stroke-width="14"/>' +
    '<circle cx="75" cy="75" r="' + r + '" fill="none" stroke="' + (pct >= 1 ? '#1E9E5A' : '#0B6FB8') + '" stroke-width="14" stroke-linecap="round" ' +
    'stroke-dasharray="' + (c * cheio).toFixed(1) + ' ' + c.toFixed(1) + '"/></svg>' +
    '<div class="meio"><b>' + L(agua) + ' L</b><span>de ' + L(meta) + ' L · ' + Math.round(pct * 100) + '%</span></div></div>';
}

function resumoOutras(registros) {
  var porBebida = {};
  registros.forEach(function (r) {
    if (r.contaMeta) return;
    var x = porBebida[r.bebida] || (porBebida[r.bebida] = { n: 0, ml: 0 });
    x.n++; x.ml += r.ml;
  });
  var partes = Object.keys(porBebida).map(function (k) {
    var b = bebida(k), x = porBebida[k];
    return b.icone + ' ' + x.n + '× ' + b.nome.toLowerCase() + ' (' + x.ml + ' ml)';
  });
  return partes.join(' · ');
}

function itemRegistro(r) {
  var b = bebida(r.bebida);
  var l = r.local ? local(r.local) : null;
  var origem = { tag: 'tag NFC', widget: 'widget', notificacao: 'notificação' }[r.origem];
  var detalhe = [hora(r.quando)];
  if (l && r.bebida !== 'agua') detalhe.push(l.icone + ' ' + l.nome);
  if (origem) detalhe.push(origem);
  if (r.motivo) detalhe.push(partesMotivo(r.motivo).join(' + '));
  if (r.prova) detalhe.push(r.provaTipo === 'video' ? '🎥 vídeo' : '📷 foto');
  var titulo = r.bebida === 'agua' ? (l ? l.nome : 'Água') : b.nome;
  return '<li class="toque" data-id="' + r.id + '"><div class="ic">' + esc(l && r.bebida === 'agua' ? l.icone : b.icone) + '</div>' +
    '<div class="meio"><div class="t">' + esc(titulo) + '</div>' +
    '<div class="d">' + esc(detalhe.join(' · ')) + '</div></div>' +
    '<div class="dir' + (r.contaMeta ? '' : ' fora') + '">' + r.ml + ' ml</div></li>';
}

function ligarItens(raiz, registros) {
  Array.prototype.forEach.call(raiz.querySelectorAll('li[data-id]'), function (li) {
    li.onclick = function () {
      var id = +li.getAttribute('data-id');
      for (var i = 0; i < registros.length; i++) if (registros[i].id === id) { janelaRegistro(registros[i]); return; }
    };
  });
}

function telaHoje() {
  var b = botoes('botoes_app');
  var copo = parseInt(E.ajustes.copo_lembrete, 10) || 250;
  var falta = Math.max(0, E.meta - E.agua);
  var atraso = E.esperado - E.agua;
  var ritmo;
  if (E.agua >= E.meta) ritmo = '<span class="ok">Meta cumprida! 🎉</span><br>Tudo o que vier agora é bônus.';
  else if (atraso >= copo) ritmo = '<span class="atras">' + atraso + ' ml atrás do ritmo</span><br>Faltam ' + falta + ' ml para a meta.';
  else ritmo = '<span class="ok">No ritmo ✓</span><br>Faltam ' + falta + ' ml para a meta, até as ' + esc(E.ajustes.meta_ate) + '.';

  var h = alertas();
  h += '<div class="cartao"><div class="progresso">' + anel(E.agua, E.meta) +
    '<div class="ritmo">' + ritmo + (E.sequencia > 0 ? '<div class="fogo">🔥 ' + E.sequencia + (E.sequencia === 1 ? ' dia' : ' dias seguidos') + ' com a meta</div>' : '') + '</div></div>' +
    '<div class="grande"><button class="btn" data-rapido="' + b[0] + '">+' + b[0] + ' ml<small>água</small></button>' +
    '<button class="btn" data-rapido="' + b[1] + '">+' + b[1] + ' ml<small>água</small></button></div>' +
    '<div class="linha-btn"><button class="btn" id="outra-qtd">💧 Outra quantidade</button><button class="btn" id="outra-beb">☕ Outra bebida</button></div></div>';

  h += cartaoBanheiroHoje();

  var outras = resumoOutras(E.registros);
  if (outras) h += '<div class="cartao"><h2>Outras bebidas hoje</h2><div class="sub">' + esc(outras) + '</div><div class="pequeno" style="margin-top:6px">Ficam à parte: não contam na meta de água.</div></div>';

  var temAlgo = E.registros.length + E.idas.length + E.crises.length;
  h += '<div class="cartao"><h2>Registros de hoje</h2>';
  if (!temAlgo) h += '<div class="vazio">Nada ainda. Encoste numa tag ou use os botões acima.</div>';
  else h += '<ul class="lista">' + linhaDoTempo(E.registros, E.idas, E.crises) + '</ul><div class="pequeno" style="margin-top:6px">Toque num registro para mudar ou apagar.</div>';
  h += '</div>';

  var raiz = $('#conteudo');
  raiz.innerHTML = h;
  ligarAlertas(raiz);
  Array.prototype.forEach.call(raiz.querySelectorAll('[data-rapido]'), function (x) {
    x.onclick = function () { registrarRapido(+x.getAttribute('data-rapido')); };
  });
  raiz.querySelector('#outra-qtd').onclick = function () { janelaRegistro(null); };
  raiz.querySelector('#outra-beb').onclick = function () {
    var primeira = E.bebidas.filter(function (x) { return x.ativo && !x.contaMeta; })[0];
    janelaRegistro(null, { bebida: primeira ? primeira.codigo : 'agua', outraBebida: true });
  };
  ligarBanheiroHoje(raiz);
  ligarLinhaDoTempo(raiz, E.registros, E.idas, E.crises);
}

// ============================================================== tela: Histórico

function telaHistorico() {
  if (!diaHistorico || diaHistorico > E.hoje) diaHistorico = E.hoje;
  var p = chamar('periodo', diaHistorico, diaHistorico);
  if (!p || p.erro) return;
  var regs = p.registros;
  var meta = p.dias[0].meta;
  var agua = 0;
  regs.forEach(function (r) { if (r.contaMeta) agua += r.ml; });

  var h = '<div class="cartao"><div class="navdata">' +
    '<button class="btn" id="ant">‹</button><div class="meio"><b>' + esc(nomeDoDia(diaHistorico)) + '</b><span class="sub">' + dataCurta(diaHistorico) + '</span></div>' +
    '<button class="btn" id="prox"' + (diaHistorico >= E.hoje ? ' disabled' : '') + '>›</button></div>' +
    '<input type="date" id="escolher" max="' + E.hoje + '" value="' + diaHistorico + '" style="margin-top:10px"></div>';

  h += '<div class="cartao"><div class="progresso">' + anel(agua, meta) + '<div class="ritmo">' +
    (agua >= meta ? '<span class="ok">Meta cumprida ✓</span>' : '<span class="atras">' + (diaHistorico === E.hoje ? 'Faltam ' : 'Faltaram ') + (meta - agua) + ' ml</span>') +
    '<br><span class="sub">Meta do dia: ' + L(meta) + ' L</span></div></div></div>';

  var outras = resumoOutras(regs);
  if (outras) h += '<div class="cartao"><h2>Outras bebidas</h2><div class="sub">' + esc(outras) + '</div></div>';

  var nI = contarIdas(p.idas);
  h += '<div class="cartao"><h2>🚽 Banheiro</h2><div class="sub">' + (nI.total ? textoIdas(nI) : 'Nenhuma ida anotada.') +
    (nI.medidas ? '<br>Urina medida: ' + nI.volume + ' ml em ' + nI.medidas + ' de ' + nI.total + (nI.total === 1 ? ' ida' : ' idas') : '') +
    (p.crises.length ? '<br>⚠️ ' + p.crises.length + (p.crises.length === 1 ? ' crise registrada' : ' crises registradas') : '') + '</div></div>';

  h += '<div class="cartao"><h2>Registros</h2>';
  if (!regs.length && !p.idas.length && !p.crises.length) h += '<div class="vazio">Nenhum registro neste dia.</div>';
  else h += '<ul class="lista">' + linhaDoTempo(regs, p.idas, p.crises) + '</ul>';
  h += '<div class="pequeno" style="margin-top:8px">Adicionar neste dia:</div><div class="linha-btn" style="margin-top:6px">' +
    '<button class="btn" id="add">💧 Bebida</button><button class="btn" id="add-ida">🚽 Banheiro</button><button class="btn" id="add-crise">⚠️ Crise</button></div></div>';

  var raiz = $('#conteudo');
  raiz.innerHTML = h;
  raiz.querySelector('#ant').onclick = function () { diaHistorico = somarDias(diaHistorico, -1); desenhar(); };
  raiz.querySelector('#prox').onclick = function () { if (diaHistorico < E.hoje) { diaHistorico = somarDias(diaHistorico, 1); desenhar(); } };
  raiz.querySelector('#escolher').onchange = function () {
    var v = this.value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= E.hoje) { diaHistorico = v; desenhar(); }
  };
  raiz.querySelector('#add').onclick = function () { janelaRegistro(null, { dia: diaHistorico }); };
  raiz.querySelector('#add-ida').onclick = function () { janelaIda(null, { dia: diaHistorico }); };
  raiz.querySelector('#add-crise').onclick = function () { janelaCrise(null, { dia: diaHistorico }); };
  ligarLinhaDoTempo(raiz, regs, p.idas, p.crises);
}

// ============================================================== tela: Gráficos

function seletorGraficos() {
  return '<div class="seletor"><button data-g="agua"' + (graficoTipo === 'agua' ? ' class="ativa"' : '') + '>💧 Água</button>' +
    '<button data-g="banheiro"' + (graficoTipo === 'banheiro' ? ' class="ativa"' : '') + '>🚽 Banheiro</button></div>' +
    '<div class="seletor"><button data-p="7"' + (periodoGraficos === 7 ? ' class="ativa"' : '') + '>7 dias</button>' +
    '<button data-p="30"' + (periodoGraficos === 30 ? ' class="ativa"' : '') + '>30 dias</button></div>';
}

function ligarSeletorGraficos(raiz) {
  Array.prototype.forEach.call(raiz.querySelectorAll('[data-p]'), function (b) {
    b.onclick = function () { periodoGraficos = +b.getAttribute('data-p'); desenhar(); };
  });
  Array.prototype.forEach.call(raiz.querySelectorAll('[data-g]'), function (b) {
    b.onclick = function () { graficoTipo = b.getAttribute('data-g'); desenhar(); };
  });
  var r = raiz.querySelector('#abrir-relatorio');
  if (r) r.onclick = function () { janelaRelatorio(); };
}

function telaGraficos() {
  if (graficoTipo === 'banheiro') { telaGraficosBanheiro(); return; }
  var n = periodoGraficos;
  var ini = somarDias(E.hoje, -(n - 1));
  var p = chamar('periodo', ini, E.hoje);
  if (!p || p.erro) return;

  var porDia = {};
  p.dias.forEach(function (d) { porDia[d.dia] = { meta: d.meta, agua: 0 }; });
  var porLocal = {}, porHora = [], outras = {}, motivos = {};
  for (var i = 0; i < 24; i++) porHora.push(0);
  var totalAgua = 0;
  p.registros.forEach(function (r) {
    var d = diaDe(r.quando);
    if (r.contaMeta) {
      if (porDia[d]) porDia[d].agua += r.ml;
      totalAgua += r.ml;
      var k = r.local ? 'l' + r.local : (r.origem === 'widget' ? 'widget' : 'semtag');
      porLocal[k] = (porLocal[k] || 0) + r.ml;
      porHora[new Date(r.quando).getHours()] += r.ml;
    } else {
      var o = outras[r.bebida] || (outras[r.bebida] = { n: 0, ml: 0 });
      o.n++; o.ml += r.ml;
    }
    partesMotivo(r.motivo).forEach(function (m) { motivos[m] = (motivos[m] || 0) + 1; });
  });

  // Dias do período (sem contar hoje, que ainda não terminou) para média e % de dias cumpridos.
  var diasFechados = p.dias.filter(function (d) { return d.dia < E.hoje; });
  var cumpridos = p.dias.filter(function (d) { return porDia[d.dia].agua >= d.meta; }).length;
  var somaFechados = 0;
  diasFechados.forEach(function (d) { somaFechados += porDia[d.dia].agua; });
  var media = diasFechados.length ? Math.round(somaFechados / diasFechados.length) : porDia[E.hoje].agua;

  var h = seletorGraficos();

  h += '<div class="cartao"><div class="numeros">' +
    '<div><b>' + L(media) + '</b><span>litros por dia (média)</span></div>' +
    '<div><b>' + cumpridos + '/' + p.dias.length + '</b><span>dias com a meta</span></div>' +
    '<div><b>🔥 ' + E.sequencia + '</b><span>dias seguidos</span></div></div></div>';

  // barras por dia
  var maxDia = 0;
  p.dias.forEach(function (d) { maxDia = Math.max(maxDia, porDia[d.dia].agua, d.meta); });
  maxDia = maxDia || 1;
  var metaAtual = E.meta;
  h += '<div class="cartao"><h2>Água por dia</h2><div class="barras">';
  p.dias.forEach(function (d) {
    var x = porDia[d.dia];
    var cls = x.agua >= d.meta ? 'cumpriu' : (d.dia === E.hoje ? 'hoje' : '');
    h += '<div class="col"><i class="' + cls + '" style="height:' + (x.agua / maxDia * 100).toFixed(1) + '%"></i></div>';
  });
  h += '<div class="meta" style="bottom:' + (metaAtual / maxDia * 100).toFixed(1) + '%"></div></div><div class="rotulos">';
  p.dias.forEach(function (d, idx) {
    var dd = dataDe(d.dia);
    var txt = n === 7 ? SEMANA_CURTA[dd.getDay()] : (idx % 5 === 0 || idx === p.dias.length - 1 ? dd.getDate() + '/' + (dd.getMonth() + 1) : '');
    h += '<span>' + txt + '</span>';
  });
  h += '</div><div class="legenda"><span><i style="background:#1E9E5A"></i>meta cumprida</span><span><i style="background:#8EC5EC"></i>abaixo da meta</span>' +
    '<span><i style="background:none;border-top:2px dashed #D9822B;height:0;border-radius:0"></i>meta (' + L(metaAtual) + ' L)</span></div></div>';

  // por local
  var nomesLocal = Object.keys(porLocal).map(function (k) {
    var nome;
    if (k === 'widget') nome = '📱 Widget';
    else if (k === 'semtag') nome = '👆 Botões do app / notificação';
    else { var l = local(+k.substr(1)); nome = l ? l.icone + ' ' + l.nome : 'Local apagado'; }
    return { nome: nome, ml: porLocal[k] };
  }).sort(function (a, b) { return b.ml - a.ml; });
  h += '<div class="cartao"><h2>Água por local</h2>';
  if (!nomesLocal.length) h += '<div class="vazio">Sem registros no período.</div>';
  nomesLocal.forEach(function (x) {
    var pct = totalAgua ? x.ml / totalAgua * 100 : 0;
    h += '<div class="hbar"><div class="nome"><span>' + esc(x.nome) + '</span><b>' + L(x.ml) + ' L · ' + Math.round(pct) + '%</b></div>' +
      '<div class="trilho"><i style="width:' + pct.toFixed(1) + '%"></i></div></div>';
  });
  h += '</div>';

  // por horário (média por dia)
  var maxHora = Math.max.apply(null, porHora) || 1;
  var ini_h = Math.min(5, firstNonZero(porHora)), fim_h = Math.max(22, lastNonZero(porHora));
  h += '<div class="cartao"><h2>Água por horário</h2><div class="sub">Média por dia em cada hora</div><div class="barras" style="height:110px">';
  for (var hh = ini_h; hh <= fim_h; hh++) h += '<div class="col"><i style="height:' + (porHora[hh] / maxHora * 100).toFixed(1) + '%"></i></div>';
  h += '</div><div class="rotulos">';
  for (hh = ini_h; hh <= fim_h; hh++) h += '<span>' + (hh % 3 === 0 ? hh + 'h' : '') + '</span>';
  h += '</div>';
  var melhor = porHora.indexOf(Math.max.apply(null, porHora));
  if (totalAgua) h += '<div class="pequeno" style="margin-top:8px">Você bebe mais por volta das ' + melhor + 'h (' + Math.round(porHora[melhor] / p.dias.length) + ' ml por dia).</div>';
  h += '</div>';

  // outras bebidas
  var ks = Object.keys(outras).sort(function (a, b) { return outras[b].ml - outras[a].ml; });
  h += '<div class="cartao"><h2>Outras bebidas</h2>';
  if (!ks.length) h += '<div class="vazio">Nenhuma no período.</div>';
  else h += '<ul class="lista">' + ks.map(function (k) {
    var b = bebida(k);
    return '<li><div class="ic">' + esc(b.icone) + '</div><div class="meio"><div class="t">' + esc(b.nome) + '</div><div class="d">' + outras[k].n + (outras[k].n === 1 ? ' vez' : ' vezes') + '</div></div><div class="dir fora">' + L(outras[k].ml) + ' L</div></li>';
  }).join('') + '</ul>';
  h += '</div>';

  // motivos
  var ms = Object.keys(motivos).sort(function (a, b) { return motivos[b] - motivos[a]; }).slice(0, 8);
  if (ms.length) {
    h += '<div class="cartao"><h2>Onde / por quê</h2><div class="chips">' + ms.map(function (m) {
      return '<span class="chip">' + esc(m) + ' · ' + motivos[m] + '</span>';
    }).join('') + '</div></div>';
  }
  h += '<div class="linha-btn" style="margin-bottom:14px"><button class="btn" id="abrir-relatorio">📄 Relatório para o médico (PDF)</button></div>';

  var raiz = $('#conteudo');
  raiz.innerHTML = h;
  ligarSeletorGraficos(raiz);
}

function firstNonZero(a) { for (var i = 0; i < a.length; i++) if (a[i]) return i; return 5; }
function lastNonZero(a) { for (var i = a.length - 1; i >= 0; i--) if (a[i]) return i; return 22; }

// ============================================================== tela: Tags

function itemLocalTag(l) {
  var detalhe = l.tipo === 'banheiro' ? 'registra a ida ao banheiro' : l.ml + ' ml';
  if (l.tipo === 'banheiro') detalhe += l.lat !== null && l.lat !== undefined ? ' · 📍 localização salva' : '';
  return '<li><div class="ic">' + esc(l.icone) + '</div><div class="meio"><div class="t">' + esc(l.nome) + '</div>' +
    '<div class="d quebra">' + detalhe + ' · ' + (l.tagGravada ? 'tag gravada em ' + dataCurta(diaDe(l.tagGravada)) : 'tag ainda não gravada') + '</div></div>' +
    '<div style="display:flex;gap:6px"><button class="btn pequeno" data-editar="' + l.id + '">Editar</button>' +
    '<button class="btn principal pequeno" data-gravar="' + l.id + '">Gravar</button></div></li>';
}

function telaTags() {
  var s = E.sistema || {};
  var h = '';
  if (!s.nfc) h += '<div class="alerta"><div class="txt">Este celular não tem NFC. Use os botões, o widget ou as notificações para registrar.</div></div>';
  else if (!s.nfcLigado) h += '<div class="alerta"><div class="txt">📡 O NFC está desligado.</div><button class="btn pequeno" id="a-nfc">Ligar</button></div>';

  var agua = E.locais.filter(function (l) { return l.ativo && l.tipo !== 'banheiro'; });
  var ban = E.locais.filter(function (l) { return l.ativo && l.tipo === 'banheiro'; });

  h += '<div class="cartao"><h2>💧 Locais de água</h2><div class="sub">Cada local tem uma quantidade padrão. Encostando o celular (desbloqueado) na tag, essa quantidade é registrada na hora.</div>';
  if (!agua.length) h += '<div class="vazio">Nenhum local cadastrado.</div>';
  h += '<ul class="lista">' + agua.map(itemLocalTag).join('') + '</ul><div class="linha-btn"><button class="btn" id="novo">+ Novo local de água</button></div></div>';

  h += '<div class="cartao"><h2>🚽 Banheiros</h2><div class="sub">Encostando o celular na tag do banheiro, a ida é registrada na hora e aparecem os botões de sintomas, cor e volume.</div>';
  if (!s.localizacao) h += '<div class="alerta azul" style="margin-top:10px"><div class="txt">📍 Permita a localização para o app escolher o banheiro sozinho quando você registrar sem tag.</div><button class="btn pequeno" id="perm-loc">Permitir</button></div>';
  if (!ban.length) h += '<div class="vazio">Nenhum banheiro cadastrado.</div>';
  h += '<ul class="lista">' + ban.map(itemLocalTag).join('') + '</ul><div class="linha-btn"><button class="btn" id="novo-ban">+ Novo banheiro</button></div></div>';

  h += '<div class="cartao"><h2>Como gravar uma tag</h2><div class="sub">1. Toque em <b>Gravar</b> no local ou no banheiro.<br>' +
    '2. Encoste a etiqueta no meio da parte de trás do celular e segure parado por 2 segundos.<br>' +
    '3. Cole a etiqueta no lugar (geladeira, dispensador, mesa do trabalho, garrafa, porta do banheiro…).<br><br>' +
    'Dá para regravar a mesma etiqueta quantas vezes quiser. Etiquetas coladas em metal podem falhar: prefira plástico, vidro ou madeira.</div></div>';

  var raiz = $('#conteudo');
  raiz.innerHTML = h;
  var b;
  if ((b = raiz.querySelector('#a-nfc'))) b.onclick = function () { Android.abrirAjustesNfc(); };
  raiz.querySelector('#novo').onclick = function () { janelaLocal(null, 'agua'); };
  raiz.querySelector('#novo-ban').onclick = function () { janelaLocal(null, 'banheiro'); };
  if ((b = raiz.querySelector('#perm-loc'))) b.onclick = function () { Android.pedirLocalizacao(); };
  Array.prototype.forEach.call(raiz.querySelectorAll('[data-editar]'), function (x) {
    x.onclick = function () { janelaLocal(local(+x.getAttribute('data-editar'))); };
  });
  Array.prototype.forEach.call(raiz.querySelectorAll('[data-gravar]'), function (x) {
    x.onclick = function () { gravarTag(local(+x.getAttribute('data-gravar'))); };
  });
}

var ICONES_BANHEIRO = ['🚽', '🏠', '🏢', '🚻', '🏥', '🏫', '🛒', '🍽️', '⛽', '🏋️'];

function janelaLocal(l, tipoNovo) {
  var novo = !l;
  var tipo = l ? (l.tipo || 'agua') : (tipoNovo || 'agua');
  var ehBanheiro = tipo === 'banheiro';
  l = l || { id: 0, nome: '', ml: 250, icone: ehBanheiro ? '🚽' : '💧' };
  var lista = ehBanheiro ? ICONES_BANHEIRO : ICONES_LOCAL;
  var html = '<h2>' + (novo ? (ehBanheiro ? 'Novo banheiro' : 'Novo local') : (ehBanheiro ? 'Editar banheiro' : 'Editar local')) + '</h2>' +
    '<label class="campo">Nome</label><input type="text" id="nome" maxlength="40" placeholder="' + (ehBanheiro ? 'Ex.: Banheiro da suíte' : 'Ex.: Quarto, Academia…') + '" value="' + esc(l.nome) + '">' +
    '<label class="campo">Ícone</label><div class="chips" id="icones">';
  var icones = lista.indexOf(l.icone) < 0 ? [l.icone].concat(lista) : lista;
  icones.forEach(function (ic) { html += '<button class="chip emoji' + (ic === l.icone ? ' sel' : '') + '" data-ic="' + esc(ic) + '">' + esc(ic) + '</button>'; });
  html += '</div>';
  if (!ehBanheiro) {
    html += '<label class="campo">Quantidade padrão (ml)</label><input type="number" id="ml" inputmode="numeric" min="10" max="5000" value="' + l.ml + '">' +
      '<div class="chips" style="margin-top:8px">';
    [200, 250, 300, 350, 500, 750, 1000].forEach(function (s) { html += '<button class="chip" data-ml="' + s + '">' + s + '</button>'; });
    html += '</div>';
  }
  if (ehBanheiro && !novo) {
    var temLocal = l.lat !== null && l.lat !== undefined;
    html += '<label class="campo">Localização</label><div class="caixa pequeno" id="loc-status">' +
      (temLocal ? '📍 Salva. Idas registradas perto daqui, sem tag, já vêm com este banheiro.' : 'Ainda não salva. Ela é aprendida sozinha quando você encosta na tag, ou salve agora estando no banheiro.') + '</div>' +
      '<div class="chips" style="margin-top:8px"><button class="chip mini" id="loc-salvar">📍 Salvar a localização atual</button>' +
      (temLocal ? '<button class="chip mini perigo" id="loc-esquecer">Esquecer</button>' : '') + '</div>';
  } else if (ehBanheiro) {
    html += '<div class="pequeno" style="margin-top:10px">Depois de criar, abra o banheiro de novo para salvar a localização (ou encoste na tag dele).</div>';
  }
  html += '<div class="linha-btn">' + (novo ? '<button class="btn" id="cancelar">Cancelar</button>' : '<button class="btn perigo" id="apagar">Apagar</button>') +
    '<button class="btn principal" id="salvar">Salvar</button></div>';
  var j = abrirJanela(html);
  var icone = l.icone;
  var bl;
  if ((bl = j.querySelector('#loc-salvar'))) bl.onclick = function () {
    if (!E.sistema.localizacao) { Android.pedirLocalizacao(); aviso('Permita a localização e toque de novo.'); return; }
    j.querySelector('#loc-status').textContent = '⏳ Pegando a localização…';
    localizacaoAlvo = function (ok, msg) {
      localizacaoAlvo = null;
      var st = j.querySelector('#loc-status');
      if (st) st.textContent = (ok ? '📍 ' : '⚠️ ') + msg;
      carregar();
      desenhar();
    };
    Android.salvarLocalizacaoBanheiro(String(l.id));
  };
  if ((bl = j.querySelector('#loc-esquecer'))) bl.onclick = function () {
    var r = chamar('esquecerLocalizacaoBanheiro', String(l.id));
    if (r && !r.erro) { carregar(); j.querySelector('#loc-status').textContent = 'Localização apagada.'; bl.remove(); }
  };
  Array.prototype.forEach.call(j.querySelectorAll('[data-ic]'), function (c) {
    c.onclick = function () {
      icone = c.getAttribute('data-ic');
      Array.prototype.forEach.call(j.querySelectorAll('[data-ic]'), function (x) { x.classList.toggle('sel', x === c); });
    };
  });
  Array.prototype.forEach.call(j.querySelectorAll('[data-ml]'), function (c) {
    c.onclick = function () { j.querySelector('#ml').value = c.getAttribute('data-ml'); };
  });
  var c = j.querySelector('#cancelar');
  if (c) c.onclick = fecharJanela;
  var a = j.querySelector('#apagar');
  if (a) a.onclick = function () {
    confirmar('Apagar “' + l.nome + '”?', 'A tag deste ' + (ehBanheiro ? 'banheiro' : 'local') + ' deixa de registrar. O histórico continua com o nome dele.', 'Apagar', function () {
      var r = chamar('apagarLocal', String(l.id));
      if (r && !r.erro) { carregar(); desenhar(); aviso(ehBanheiro ? 'Banheiro apagado.' : 'Local apagado.'); }
    }, true);
  };
  j.querySelector('#salvar').onclick = function () {
    var dados = { id: l.id, tipo: tipo, nome: j.querySelector('#nome').value.trim(), ml: ehBanheiro ? 0 : (parseInt(j.querySelector('#ml').value, 10) || 0), icone: icone };
    if (!dados.nome) { aviso('Dê um nome.'); return; }
    if (!ehBanheiro && !(dados.ml >= 10 && dados.ml <= 5000)) { aviso('Quantidade deve ficar entre 10 e 5000 ml.'); return; }
    var r = chamar('salvarLocal', JSON.stringify(dados));
    if (!r || r.erro) return;
    fecharJanela();
    carregar();
    desenhar();
    if (novo) {
      var criado = local(r.id);
      aviso(ehBanheiro ? 'Banheiro criado.' : 'Local criado.', criado ? [{ texto: 'Gravar a tag', fn: function () { gravarTag(criado); } }] : null);
    } else aviso('Salvo.');
  };
}

function gravarTag(l) {
  if (!l) return;
  gravando = l;
  janelaGravando('');
  Android.gravarTag(String(l.id));
}

function janelaGravando(problema) {
  var l = gravando;
  var j = abrirJanela('<div class="gravando"><div class="onda">📲</div><h2>Gravar tag de ' + esc(l.icone + ' ' + l.nome) + '</h2>' +
    '<p class="sub">Encoste a etiqueta no meio da parte de trás do celular e segure parado.</p>' +
    (problema ? '<div class="alerta"><div class="txt">' + esc(problema) + '</div></div>' : '') +
    '<div class="linha-btn"><button class="btn" id="cancelar">Cancelar</button></div></div>', function () {
      if (gravando) { gravando = null; Android.cancelarGravacao(); }
    });
  j.querySelector('#cancelar').onclick = fecharJanela;
}

/** Resposta do Android depois de tentar gravar. 'continua' = segue esperando outra tentativa. */
window.__tagGravada = function (ok, msg, continua) {
  if (ok) {
    var l = gravando;
    gravando = null;
    fecharJanela();
    carregar();
    if (aba === 'tags') desenhar();
    var j = abrirJanela('<div class="festa"><div class="grande-emoji">✅</div><h2>Tag gravada!</h2>' +
      '<p class="sub">Agora é só colar a etiqueta em <b>' + esc(l ? l.nome : msg) + '</b>. Cada vez que encostar o celular nela, ' +
      (l && l.tipo === 'banheiro' ? 'a ida ao banheiro será registrada' : (l ? l.ml + ' ml' : 'a quantidade padrão') + ' serão registrados') +
      '.</p><div class="linha-btn"><button class="btn principal" id="ok">OK</button></div></div>');
    j.querySelector('#ok').onclick = fecharJanela;
    return;
  }
  if (continua && gravando) { janelaGravando(msg); return; }
  gravando = null;
  if (janelaAberta()) fecharJanela();
  aviso(msg, null, 6000);
};

// ============================================================== tela: Ajustes

function telaAjustes() {
  var a = E.ajustes, mi = E.metaInfo;
  var bApp = botoes('botoes_app'), bWid = botoes('botoes_widget');
  var manual = (parseInt(a.meta_manual, 10) || 0) > 0;
  var h = alertas();

  h += '<div class="cartao"><h2>🎯 Meta diária</h2>' +
    '<div class="duas"><div><label class="campo">Peso (kg)</label><input type="number" id="peso" inputmode="numeric" min="20" max="300" value="' + esc(a.peso) + '"></div>' +
    '<div><label class="campo">Nascimento</label><input type="date" id="nascimento" value="' + esc(a.nascimento) + '"></div></div>' +
    '<p class="sub">Meta calculada: <b>' + L(mi.calculada) + ' L</b> (' + mi.peso + ' kg × ' + mi.mlPorKg + ' ml, ' + mi.idade + ' anos).';
  if (mi.proxima && !manual) h += '<br>A partir de ' + dataCurta(mi.proxima.dia) + ' (' + mi.proxima.idade + ' anos): <b>' + L(mi.proxima.meta) + ' L</b> (' + mi.proxima.mlPorKg + ' ml/kg). O app muda sozinho e avisa.';
  h += '</p><div class="interruptor"><span>Usar meta manual</span><input type="checkbox" id="usar-manual"' + (manual ? ' checked' : '') + '></div>' +
    '<div id="caixa-manual"' + (manual ? '' : ' class="oculto"') + '><label class="campo">Meta manual (ml)</label>' +
    '<input type="number" id="meta-manual" inputmode="numeric" min="500" max="8000" value="' + (manual ? esc(a.meta_manual) : mi.calculada) + '">' +
    '<div class="pequeno">Com a meta manual, a mudança automática por idade fica desligada.</div></div>' +
    '<div class="pequeno">Regra usada: 35 ml por kg de 18 a 54 anos; 30 ml de 55 a 65; 25 ml a partir de 66. Em caso de problema nos rins ou no coração, combine a meta com o seu médico.</div></div>';

  h += '<div class="cartao"><h2>⏰ Horários e lembretes</h2><div class="tres">' +
    '<div><label class="campo">Acordar</label><input type="time" id="acordar" value="' + esc(a.acordar) + '"></div>' +
    '<div><label class="campo">Meta até</label><input type="time" id="meta_ate" value="' + esc(a.meta_ate) + '"></div>' +
    '<div><label class="campo">Dormir</label><input type="time" id="dormir" value="' + esc(a.dormir) + '"></div></div>' +
    '<div class="interruptor"><span>Lembretes quando estiver atrasado</span><input type="checkbox" id="lembretes"' + (a.lembretes === '1' ? ' checked' : '') + '></div>' +
    '<label class="campo">Tamanho do copo do lembrete (ml)</label><input type="number" id="copo" inputmode="numeric" min="50" max="2000" value="' + esc(a.copo_lembrete) + '">' +
    '<div class="pequeno">O app confere de meia em meia hora, entre acordar e dormir. Se você estiver pelo menos um copo atrás do ritmo, o celular vibra (sem som) e mostra o aviso, a cada 30 minutos até você voltar ao ritmo, com um botão para registrar ali mesmo.</div></div>';

  h += '<div class="cartao"><h2>👆 Botões de registro</h2>' +
    '<label class="campo">Botões da tela Hoje (ml)</label><div class="duas"><input type="number" id="app1" value="' + bApp[0] + '"><input type="number" id="app2" value="' + bApp[1] + '"></div>' +
    '<label class="campo">Botões do widget (ml)</label><div class="duas"><input type="number" id="wid1" value="' + bWid[0] + '"><input type="number" id="wid2" value="' + bWid[1] + '"></div>' +
    '<div class="pequeno" style="margin-top:8px">Para pôr um widget na tela do celular: toque e segure num espaço vazio da tela inicial › Widgets › Minha Água. Há dois: o estreito (4×1) e o largo (4×2), que mostra também o ritmo, a sequência de dias e as idas ao banheiro.</div></div>';

  h += '<div class="cartao" id="saude"><h2>🩺 Saúde</h2>' +
    '<label class="campo">Seu nome (sai no relatório)</label><input type="text" id="nome-pessoa" maxlength="60" value="' + esc(a.nome) + '">' +
    '<label class="campo">Orientação do médico</label><textarea id="orientacao" maxlength="1500" rows="4" placeholder="Ex.: beber 3 L por dia; evitar líquidos depois das 20h…">' + esc(a.orientacao_medico) + '</textarea>' +
    '<div class="pequeno">Entra no relatório. Se o médico passar uma meta de água, ponha também em “Usar meta manual”, acima.</div>' +
    '<div class="linha-btn"><button class="btn" id="aj-relatorio">📄 Relatório (PDF)</button><button class="btn" id="aj-diario">📋 Diário de 3 dias</button></div></div>';

  h += '<div class="linha-btn" style="margin:-2px 0 14px"><button class="btn principal" id="salvar">Salvar ajustes</button></div>';

  // bebidas
  h += '<div class="cartao"><h2>🥤 Bebidas</h2><ul class="lista">';
  E.bebidas.filter(function (b) { return b.ativo; }).forEach(function (b) {
    h += '<li class="toque" data-beb="' + esc(b.codigo) + '"><div class="ic">' + esc(b.icone) + '</div><div class="meio"><div class="t">' + esc(b.nome) + '</div>' +
      '<div class="d">' + b.ml + ' ml · ' + (b.contaMeta ? 'conta na meta' : 'à parte') + '</div></div><div class="dir fora">›</div></li>';
  });
  h += '</ul><div class="linha-btn"><button class="btn" id="nova-beb">+ Nova bebida</button></div></div>';

  // cópia
  var ultimo = parseInt(a.ultimo_backup, 10) || 0;
  var s0 = E.sistema || {};
  h += '<div class="cartao" id="copia"><h2>💾 Cópia de segurança</h2><p class="sub">' +
    (ultimo ? 'Última cópia: ' + dataCurta(diaDe(ultimo)) + ' às ' + hora(ultimo) + '.' : 'Nenhuma cópia feita ainda.') +
    '<br>A cópia vai para o Google Drive: toque em Salvar cópia e depois em Salvar na tela do Drive. Ela leva também as fotos e os vídeos de prova' +
    (s0.provas ? ' (' + s0.provas + (s0.provas === 1 ? ' arquivo, ' : ' arquivos, ') + (s0.provasBytes / 1048576).toFixed(1).replace('.', ',') + ' MB)' : '') +
    '. Aos domingos, às 20h, o app lembra se faz uma semana sem cópia.</p>' +
    '<div class="linha-btn"><button class="btn principal" id="salvar-copia">Salvar cópia</button><button class="btn" id="restaurar">Restaurar</button></div></div>';

  // permissões
  var s = E.sistema || {};
  h += '<div class="cartao"><h2>📱 Celular</h2><ul class="lista">' +
    '<li><div class="ic">🔔</div><div class="meio"><div class="t">Notificações</div><div class="d">' + (s.notificacoes ? 'ligadas' : 'desligadas') + '</div></div>' + (s.notificacoes ? '<div class="dir">✓</div>' : '<button class="btn pequeno" id="p-notif">Ativar</button>') + '</li>' +
    '<li><div class="ic">🔋</div><div class="meio"><div class="t">Economia de bateria</div><div class="d">' + (s.bateria ? 'app liberado' : 'pode atrasar os lembretes') + '</div></div>' + (s.bateria ? '<div class="dir">✓</div>' : '<button class="btn pequeno" id="p-bat">Liberar</button>') + '</li>' +
    '<li><div class="ic">📍</div><div class="meio"><div class="t">Localização</div><div class="d">' + (s.localizacao ? 'permitida: escolhe o banheiro' : 'não permitida') + '</div></div>' + (s.localizacao ? '<div class="dir">✓</div>' : '<button class="btn pequeno" id="p-loc">Permitir</button>') + '</li>' +
    '<li><div class="ic">📡</div><div class="meio"><div class="t">NFC</div><div class="d">' + (!s.nfc ? 'este celular não tem' : (s.nfcLigado ? 'ligado' : 'desligado')) + '</div></div>' + (s.nfc && !s.nfcLigado ? '<button class="btn pequeno" id="p-nfc">Ligar</button>' : (s.nfc ? '<div class="dir">✓</div>' : '')) + '</li>' +
    '</ul></div>';

  h += '<div class="cartao"><h2>ℹ️ Sobre</h2><p class="sub">Minha Água De Cada Dia · versão ' + esc(s.versao || '?') + '<br>Os dados ficam só neste celular.</p>' +
    '<div class="linha-btn"><button class="btn" id="procurar">Procurar versão nova</button></div></div>';

  var raiz = $('#conteudo');
  raiz.innerHTML = h;
  ligarAlertas(raiz);

  raiz.querySelector('#usar-manual').onchange = function () { raiz.querySelector('#caixa-manual').classList.toggle('oculto', !this.checked); };
  raiz.querySelector('#salvar').onclick = function () {
    var v = function (id) { return raiz.querySelector('#' + id).value.trim(); };
    var dados = {
      peso: v('peso'),
      nascimento: v('nascimento'),
      meta_manual: raiz.querySelector('#usar-manual').checked ? v('meta-manual') : '0',
      acordar: v('acordar').substr(0, 5),
      meta_ate: v('meta_ate').substr(0, 5),
      dormir: v('dormir').substr(0, 5),
      lembretes: raiz.querySelector('#lembretes').checked ? '1' : '0',
      copo_lembrete: v('copo'),
      botoes_app: v('app1') + ',' + v('app2'),
      botoes_widget: v('wid1') + ',' + v('wid2'),
      nome: v('nome-pessoa'),
      orientacao_medico: raiz.querySelector('#orientacao').value.trim()
    };
    var r = chamar('salvarAjustes', JSON.stringify(dados));
    if (!r || r.erro) return;
    vibrar(30);
    carregar();
    desenhar();
    aviso('Ajustes salvos. Meta de hoje: ' + L(E.meta) + ' L.');
  };
  Array.prototype.forEach.call(raiz.querySelectorAll('[data-beb]'), function (li) {
    li.onclick = function () { janelaBebida(bebida(li.getAttribute('data-beb'))); };
  });
  raiz.querySelector('#nova-beb').onclick = function () { janelaBebida(null); };
  raiz.querySelector('#aj-relatorio').onclick = janelaRelatorio;
  raiz.querySelector('#aj-diario').onclick = perguntarDiario;
  raiz.querySelector('#salvar-copia').onclick = salvarCopia;
  raiz.querySelector('#restaurar').onclick = function () { Android.escolherCopia(); };
  var b;
  if ((b = raiz.querySelector('#p-notif'))) b.onclick = function () { Android.pedirNotificacoes(); };
  if ((b = raiz.querySelector('#p-bat'))) b.onclick = function () { Android.pedirBateria(); };
  if ((b = raiz.querySelector('#p-nfc'))) b.onclick = function () { Android.abrirAjustesNfc(); };
  if ((b = raiz.querySelector('#p-loc'))) b.onclick = function () { Android.pedirLocalizacao(); };
  raiz.querySelector('#procurar').onclick = function () { procurandoManual = true; aviso('Procurando…'); Android.verificarAtualizacao(); };
}

function janelaBebida(b) {
  var nova = !b;
  b = b || { codigo: '', nome: '', icone: '🍶', ml: 200, contaMeta: false };
  var agua = b.codigo === 'agua';
  var html = '<h2>' + (nova ? 'Nova bebida' : 'Editar bebida') + '</h2>' +
    '<label class="campo">Nome</label><input type="text" id="nome" maxlength="30" value="' + esc(b.nome) + '">' +
    '<label class="campo">Ícone</label><div class="chips">';
  var icones = ICONES_BEBIDA.indexOf(b.icone) < 0 ? [b.icone].concat(ICONES_BEBIDA) : ICONES_BEBIDA;
  icones.forEach(function (ic) { html += '<button class="chip emoji' + (ic === b.icone ? ' sel' : '') + '" data-ic="' + esc(ic) + '">' + esc(ic) + '</button>'; });
  html += '</div><label class="campo">Quantidade padrão (ml)</label><input type="number" id="ml" inputmode="numeric" min="10" max="5000" value="' + b.ml + '">' +
    (agua ? '<p class="pequeno">A água sempre conta na meta.</p>' :
      '<div class="interruptor"><span>Conta na meta de água</span><input type="checkbox" id="conta"' + (b.contaMeta ? ' checked' : '') + '></div>') +
    '<div class="linha-btn">' + (nova || agua ? '<button class="btn" id="cancelar">Cancelar</button>' : '<button class="btn perigo" id="apagar">Apagar</button>') +
    '<button class="btn principal" id="salvar">Salvar</button></div>';
  var j = abrirJanela(html);
  var icone = b.icone;
  Array.prototype.forEach.call(j.querySelectorAll('[data-ic]'), function (c) {
    c.onclick = function () {
      icone = c.getAttribute('data-ic');
      Array.prototype.forEach.call(j.querySelectorAll('[data-ic]'), function (x) { x.classList.toggle('sel', x === c); });
    };
  });
  var c = j.querySelector('#cancelar');
  if (c) c.onclick = fecharJanela;
  var a = j.querySelector('#apagar');
  if (a) a.onclick = function () {
    confirmar('Apagar “' + b.nome + '”?', 'Ela sai da lista. Os registros antigos continuam no histórico.', 'Apagar', function () {
      var r = chamar('apagarBebida', b.codigo);
      if (r && !r.erro) { carregar(); desenhar(); aviso('Bebida apagada.'); }
    }, true);
  };
  j.querySelector('#salvar').onclick = function () {
    var conta = j.querySelector('#conta');
    var dados = { codigo: b.codigo, nome: j.querySelector('#nome').value.trim(), ml: parseInt(j.querySelector('#ml').value, 10) || 0, icone: icone, contaMeta: agua ? true : !!(conta && conta.checked) };
    if (!dados.nome) { aviso('Dê um nome à bebida.'); return; }
    var r = chamar('salvarBebida', JSON.stringify(dados));
    if (!r || r.erro) return;
    fecharJanela();
    carregar();
    desenhar();
    aviso('Bebida salva.');
  };
}

// ============================================================== banheiro, crises e diário miccional

var CORES_URINA = ['#F4F6EC', '#F3ECA0', '#EDD54E', '#DDAA2A', '#B97A16'];
var NOMES_COR = ['quase transparente', 'amarelo-claro', 'amarelo', 'amarelo-escuro', 'âmbar'];
var SINTOMAS = [['urgencia', '⚡', 'Urgência'], ['jato', '💧', 'Jato fraco/esforço'], ['ardor', '🔥', 'Ardor/dor'], ['sangue', '🩸', 'Sangue']];
var TIPOS_CRISE = [['colica', '😣', 'Cólica / dor'], ['calculo', '🪨', 'Cálculo expelido'], ['sangue', '🩸', 'Sangue na urina'], ['ps', '🏥', 'Pronto-socorro'], ['outro', '⚠️', 'Outro']];
var graficoTipo = 'agua';

function nomeCrise(tipo) {
  for (var i = 0; i < TIPOS_CRISE.length; i++) if (TIPOS_CRISE[i][0] === tipo) return TIPOS_CRISE[i][1] + ' ' + TIPOS_CRISE[i][2];
  return '⚠️ Crise';
}

function banheiros(incluirId) {
  return E.locais.filter(function (l) { return l.tipo === 'banheiro' && (l.ativo || l.id === incluirId); });
}

function contarIdas(idas) {
  var n = { total: idas.length, noite: 0, volume: 0, medidas: 0 };
  idas.forEach(function (i) {
    if (i.noturna) n.noite++;
    if (i.volume > 0) { n.volume += i.volume; n.medidas++; }
  });
  return n;
}

function textoIdas(n) {
  return n.total + (n.total === 1 ? ' ida' : ' idas') + (n.noite ? ' · 🌙 ' + n.noite + ' à noite' : '');
}

function sintomasTexto(i) {
  return SINTOMAS.filter(function (s) { return i[s[0]]; }).map(function (s) { return s[1] + ' ' + s[2]; });
}

function bolinhaCor(cor) {
  return cor ? '<span class="bolinha" style="background:' + CORES_URINA[cor - 1] + '"></span>' : '';
}

/** Minuto do dia (0 a 1439). */
function minutoDoDia(ms) { var d = new Date(ms); return d.getHours() * 60 + d.getMinutes(); }

function minutosAjuste(hhmm) { var p = String(hhmm || '00:00').split(':'); return (+p[0]) * 60 + (+p[1]); }

/** Noite de uma ida noturna, pela data da manhã em que ela termina. */
function manhaDaNoite(ms) {
  return minutoDoDia(ms) < minutosAjuste(E.ajustes.acordar) ? diaDe(ms) : somarDias(diaDe(ms), 1);
}

// ---------------------------------------------- itens da linha do tempo

function itemIda(i) {
  var l = i.local ? local(i.local) : null;
  var d = [hora(i.quando)];
  if (i.noturna) d.push('🌙 noturna');
  if (l) d.push(l.nome);
  else if (i.origem === 'widget') d.push('widget');
  if (i.cor) d.push('cor ' + NOMES_COR[i.cor - 1]);
  var s = sintomasTexto(i);
  if (s.length) d.push(s.join(', '));
  if (i.nota) d.push(i.nota);
  return '<li class="toque" data-k="i' + i.id + '"><div class="ic">🚽</div><div class="meio"><div class="t">Banheiro ' + bolinhaCor(i.cor) + '</div>' +
    '<div class="d">' + esc(d.join(' · ')) + '</div></div><div class="dir fora">' + (i.volume ? i.volume + ' ml' : '') + '</div></li>';
}

function itemCrise(c) {
  var d = [hora(c.quando)];
  if (c.dor >= 0) d.push('dor ' + c.dor + '/10');
  if (c.nota) d.push(c.nota);
  if (c.prova) d.push(c.provaTipo === 'video' ? '🎥 vídeo' : '📷 foto');
  return '<li class="toque crise" data-k="c' + c.id + '"><div class="ic">⚠️</div><div class="meio"><div class="t">' + esc(nomeCrise(c.tipo)) + '</div>' +
    '<div class="d">' + esc(d.join(' · ')) + '</div></div></li>';
}

/** Bebidas, idas ao banheiro e crises do dia, juntas, da mais recente para a mais antiga. */
function linhaDoTempo(regs, idas, crises) {
  var itens = [];
  regs.forEach(function (r) { itens.push({ q: r.quando, h: itemRegistro(r) }); });
  idas.forEach(function (i) { itens.push({ q: i.quando, h: itemIda(i) }); });
  crises.forEach(function (c) { itens.push({ q: c.quando, h: itemCrise(c) }); });
  itens.sort(function (a, b) { return b.q - a.q; });
  return itens.map(function (x) { return x.h; }).join('');
}

function ligarLinhaDoTempo(raiz, regs, idas, crises) {
  ligarItens(raiz, regs);
  Array.prototype.forEach.call(raiz.querySelectorAll('li[data-k]'), function (li) {
    li.onclick = function () {
      var k = li.getAttribute('data-k'), id = +k.substr(1), lista = k.charAt(0) === 'i' ? idas : crises;
      for (var x = 0; x < lista.length; x++) {
        if (lista[x].id === id) {
          if (k.charAt(0) === 'i') janelaIda(lista[x]); else janelaCrise(lista[x]);
          return;
        }
      }
    };
  });
}

// ---------------------------------------------- tela Hoje: cartão do banheiro

function cartaoBanheiroHoje() {
  var n = contarIdas(E.idas);
  var ultima = E.idas.length ? hora(E.idas[E.idas.length - 1].quando) : null;
  var diarioLivre = !(E.diario && E.diario.existe && !E.diario.concluido);
  return '<div class="cartao"><h2>🚽 Banheiro</h2><div class="banheiro-linha"><div class="banheiro-info">' +
    '<b class="num">' + n.total + '</b> ' + (n.total === 1 ? 'ida hoje' : 'idas hoje') +
    (n.noite ? '<br><span class="sub">🌙 ' + n.noite + ' à noite</span>' : '') +
    (ultima ? '<br><span class="pequeno">Última às ' + ultima + '</span>' : '') +
    (n.medidas ? '<br><span class="pequeno">Urina medida: ' + n.volume + ' ml em ' + n.medidas + (n.medidas === 1 ? ' ida' : ' idas') + '</span>' : '') +
    '</div><button class="btn principal ida-mais" id="ida-mais">🚽 +1</button></div>' +
    '<div class="linha-btn"><button class="btn" id="crise">⚠️ Registrar crise</button>' +
    (diarioLivre ? '<button class="btn" id="diario">📋 Diário de 3 dias</button>' : '') + '</div></div>';
}

function ligarBanheiroHoje(raiz) {
  var b;
  if ((b = raiz.querySelector('#ida-mais'))) b.onclick = registrarIdaApp;
  if ((b = raiz.querySelector('#crise'))) b.onclick = function () { janelaCrise(null); };
  if ((b = raiz.querySelector('#diario'))) b.onclick = perguntarDiario;
}

function registrarIdaApp() {
  var r = chamar('registrarIda', JSON.stringify({}));
  if (!r || r.erro) return;
  vibrar(30);
  carregar();
  desenhar();
  var ida = null;
  E.idas.forEach(function (i) { if (i.id === r.id) ida = i; });
  if (ida) janelaIda(ida, { recemCriada: true });
}

// ---------------------------------------------- diário miccional de 3 dias

function textoInicioDiario() {
  var acordar = E.ajustes.acordar;
  return (minutoDoDia(Date.now()) < minutosAjuste(acordar) ? 'hoje' : 'amanhã') + ' às ' + acordar;
}

function perguntarDiario() {
  if (E.diario && E.diario.existe && !E.diario.concluido) { aviso('Já há um diário miccional em andamento.'); return; }
  confirmar('Começar o diário miccional?',
    'Começa ' + textoInicioDiario() + ' (seu horário de acordar) e dura 3 dias. Em cada ida ao banheiro, meça e anote o volume (ml) com um copo medidor. ' +
    'Anote também tudo o que beber. No fim, o app oferece o relatório para o médico.', 'Começar', function () {
      var r = chamar('iniciarDiario');
      if (r && !r.erro) { carregar(); desenhar(); aviso('Diário marcado: começa ' + textoInicioDiario() + '.'); }
    });
}

function alertaDiario() {
  var d = E.diario;
  if (!d || !d.existe) return '';
  if (d.pendente) {
    return '<div class="alerta azul"><div class="txt">📋 O diário miccional começa ' + (diaDe(d.inicio) === E.hoje ? 'hoje' : 'amanhã') + ' às ' + hora(d.inicio) + '.</div>' +
      '<button class="btn pequeno" id="diario-cancelar">Cancelar</button></div>';
  }
  if (d.ativo) {
    return '<div class="alerta azul"><div class="txt">📋 <b>Diário miccional: dia ' + d.dia + ' de 3.</b> Anote o volume de cada ida e tudo o que beber.</div>' +
      '<button class="btn pequeno" id="diario-cancelar">Encerrar</button></div>';
  }
  return '<div class="alerta azul"><div class="txt">✅ Diário miccional concluído.</div>' +
    '<button class="btn principal pequeno" id="diario-relatorio">Relatório</button><button class="btn pequeno" id="diario-fechar">Fechar</button></div>';
}

function ligarAlertaDiario(raiz) {
  var b;
  if ((b = raiz.querySelector('#diario-cancelar'))) b.onclick = function () {
    confirmar('Encerrar o diário miccional?', 'Os registros feitos continuam guardados; só a marcação dos 3 dias é encerrada.', 'Encerrar', function () {
      var r = chamar('cancelarDiario');
      if (r && !r.erro) { carregar(); desenhar(); }
    }, true);
  };
  if ((b = raiz.querySelector('#diario-relatorio'))) b.onclick = janelaRelatorio;
  if ((b = raiz.querySelector('#diario-fechar'))) b.onclick = function () {
    var r = chamar('cancelarDiario');
    if (r && !r.erro) { carregar(); desenhar(); }
  };
}

// ---------------------------------------------- janela de uma ida ao banheiro

/** Ida existente (editar) ou nova (opcoes.dia = adicionar em outro dia). */
function janelaIda(ida, opcoes) {
  opcoes = opcoes || {};
  var novo = !ida || !ida.id;
  var agora = Date.now();
  var x = {
    id: novo ? 0 : ida.id,
    quando: (ida && ida.quando) || 0,
    local: (ida && ida.local) || 0,
    cor: (ida && ida.cor) || 0,
    volume: (ida && ida.volume) || 0,
    nota: (ida && ida.nota) || ''
  };
  SINTOMAS.forEach(function (s) { x[s[0]] = !!(ida && ida[s[0]]); });
  if (!x.quando) {
    if (opcoes.dia && opcoes.dia !== diaDe(agora)) { var d0 = dataDe(opcoes.dia); d0.setHours(12, 0, 0, 0); x.quando = d0.getTime(); }
    else x.quando = agora;
  }
  var diario = E.diario && E.diario.existe && x.quando >= E.diario.inicio && x.quando < E.diario.fim;

  var html = '<h2>🚽 ' + (opcoes.recemCriada ? 'Ida registrada' : 'Ida ao banheiro') + '</h2>';
  if (opcoes.recemCriada) html += '<p class="sub">Já está anotada' + (x.local && local(x.local) ? ', em ' + esc(local(x.local).nome) + ' (escolhido pelo app; dá para trocar abaixo)' : '') + '. Se quiser, acrescente os detalhes.</p>';
  if (diario) html += '<div class="alerta azul"><div class="txt">📋 Diário miccional: anote o volume desta ida.</div></div>';
  html += '<label class="campo">Sintomas (toque para marcar)</label><div class="chips" id="sintomas">';
  SINTOMAS.forEach(function (s) {
    html += '<button class="chip mini' + (x[s[0]] ? ' sel' : '') + '" data-s="' + s[0] + '">' + s[1] + ' ' + s[2] + '</button>';
  });
  html += '</div><label class="campo">Cor da urina</label><div class="cores" id="cores">';
  CORES_URINA.forEach(function (c, i) {
    html += '<button class="cor' + (x.cor === i + 1 ? ' sel' : '') + '" data-c="' + (i + 1) + '" style="background:' + c + '" aria-label="' + NOMES_COR[i] + '"></button>';
  });
  html += '</div><div class="pequeno" id="nome-cor">' + (x.cor ? NOMES_COR[x.cor - 1] : 'não informada') + '</div>' +
    '<label class="campo">Volume (ml)' + (diario ? ' — anote!' : ', opcional') + '</label>' +
    '<input type="number" id="volume" inputmode="numeric" min="1" max="3000" placeholder="Ex.: 300" value="' + (x.volume || '') + '">' +
    '<div class="chips" style="margin-top:8px" id="vol-sug">' + chipsVolume(volumesSugeridos(E.frequentes ? E.frequentes.urina : [], [150, 200, 250, 300, 350, 400], 6), 'data-v') + '</div>' +
    '<div class="duas"><div><label class="campo">Dia</label><input type="date" id="dia" max="' + diaDe(agora) + '" value="' + diaDe(x.quando) + '"></div>' +
    '<div><label class="campo">Hora</label><input type="time" id="hora" value="' + hora(x.quando) + '"></div></div>' +
    '<label class="campo">Banheiro</label><div class="chips" id="banheiros"></div>' +
    '<label class="campo">Nota (opcional)</label><input type="text" id="nota" maxlength="200" value="' + esc(x.nota) + '">' +
    '<div class="linha-btn">' + (novo ? '<button class="btn" id="cancelar">Cancelar</button>' : '<button class="btn perigo" id="apagar">Apagar</button>') +
    '<button class="btn principal" id="salvar">Salvar</button></div>';
  var j = abrirJanela(html);

  Array.prototype.forEach.call(j.querySelectorAll('[data-s]'), function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-s');
      x[k] = !x[k];
      b.classList.toggle('sel', x[k]);
    };
  });
  Array.prototype.forEach.call(j.querySelectorAll('[data-c]'), function (b) {
    b.onclick = function () {
      var c = +b.getAttribute('data-c');
      x.cor = x.cor === c ? 0 : c;
      Array.prototype.forEach.call(j.querySelectorAll('[data-c]'), function (y) { y.classList.toggle('sel', +y.getAttribute('data-c') === x.cor); });
      j.querySelector('#nome-cor').textContent = x.cor ? NOMES_COR[x.cor - 1] : 'não informada';
    };
  });
  function desenharBanheiros() {
    var h = '<button class="chip mini' + (x.local ? '' : ' sel') + '" data-b="0">Sem local</button>';
    banheiros(x.local).forEach(function (l) {
      h += '<button class="chip mini' + (l.id === x.local ? ' sel' : '') + '" data-b="' + l.id + '">' + esc(l.icone + ' ' + l.nome) + '</button>';
    });
    var caixa = j.querySelector('#banheiros');
    caixa.innerHTML = h;
    Array.prototype.forEach.call(caixa.querySelectorAll('[data-b]'), function (b) {
      b.onclick = function () { x.local = +b.getAttribute('data-b'); desenharBanheiros(); };
    });
  }
  desenharBanheiros();
  Array.prototype.forEach.call(j.querySelectorAll('[data-v]'), function (b) {
    b.onclick = function () { j.querySelector('#volume').value = b.getAttribute('data-v'); };
  });
  if (diario && !x.volume) setTimeout(function () { var v = j.querySelector('#volume'); if (v) v.scrollIntoView({ block: 'center' }); }, 200);

  var c = j.querySelector('#cancelar');
  if (c) c.onclick = fecharJanela;
  var a = j.querySelector('#apagar');
  if (a) a.onclick = function () {
    confirmar('Apagar esta ida ao banheiro?', 'Das ' + hora(x.quando) + '. Isso não pode ser desfeito.', 'Apagar', function () {
      var r = chamar('apagarIda', String(x.id));
      if (r && !r.erro) { carregar(); desenhar(); aviso('Ida apagada.'); }
    }, true);
  };
  j.querySelector('#salvar').onclick = function () {
    var txtVol = j.querySelector('#volume').value.trim();
    var volume = txtVol === '' ? 0 : parseInt(txtVol, 10);
    if (txtVol !== '' && !(volume >= 1 && volume <= 3000)) { aviso('O volume deve ficar entre 1 e 3000 ml (ou vazio).'); return; }
    var dia = j.querySelector('#dia').value, hh = j.querySelector('#hora').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}/.test(hh)) { aviso('Confira o dia e a hora.'); return; }
    var quando;
    if (dia === diaDe(x.quando) && hh.substr(0, 5) === hora(x.quando)) quando = x.quando;
    else { var d = dataDe(dia); d.setHours(+hh.substr(0, 2), +hh.substr(3, 2), 0, 0); quando = d.getTime(); }
    if (quando > Date.now() + 60000) { aviso('O horário não pode ficar no futuro.'); return; }
    var dados = { cor: x.cor, volume: volume, nota: j.querySelector('#nota').value.trim(), quando: quando, local: x.local };
    SINTOMAS.forEach(function (s) { dados[s[0]] = x[s[0]]; });
    var id = x.id;
    if (novo) {
      var r = chamar('registrarIda', JSON.stringify({ local: x.local, quando: quando }));
      if (!r || r.erro) return;
      id = r.id;
    }
    dados.id = id;
    var res = chamar('editarIda', JSON.stringify(dados));
    if (!res || res.erro) return;
    vibrar(25);
    fecharJanela();
    carregar();
    if (aba === 'historico') diaHistorico = dia;
    desenhar();
    aviso(novo ? 'Ida ao banheiro registrada.' : 'Ida ao banheiro salva.');
  };
}

// ---------------------------------------------- janela de uma crise do cálculo

function janelaCrise(crise, opcoes) {
  opcoes = opcoes || {};
  var novo = !crise || !crise.id;
  var agora = Date.now();
  var x = {
    id: novo ? 0 : crise.id,
    tipo: (crise && crise.tipo) || '',
    dor: crise ? crise.dor : -1,
    quando: (crise && crise.quando) || 0,
    nota: (crise && crise.nota) || ''
  };
  var foto = crise && crise.prova ? { nome: crise.prova, tipo: crise.provaTipo, origem: crise.provaOrigem } : null;
  if (!x.quando) {
    if (opcoes.dia && opcoes.dia !== diaDe(agora)) { var d0 = dataDe(opcoes.dia); d0.setHours(12, 0, 0, 0); x.quando = d0.getTime(); }
    else x.quando = agora;
  }
  var html = '<h2>⚠️ ' + (novo ? 'Registrar crise' : 'Crise') + '</h2>' +
    '<label class="campo">O que aconteceu</label><div class="chips" id="tipos">';
  TIPOS_CRISE.forEach(function (t) {
    html += '<button class="chip mini' + (t[0] === x.tipo ? ' sel' : '') + '" data-t="' + t[0] + '">' + t[1] + ' ' + t[2] + '</button>';
  });
  html += '</div><label class="campo">Intensidade da dor (0 a 10)</label><div class="chips" id="dores">';
  for (var i = 0; i <= 10; i++) html += '<button class="chip mini dor' + (x.dor === i ? ' sel' : '') + '" data-d="' + i + '">' + i + '</button>';
  html += '<button class="chip mini' + (x.dor < 0 ? ' sel' : '') + '" data-d="-1">sem dor / não sei</button></div>' +
    '<div class="duas"><div><label class="campo">Dia</label><input type="date" id="dia" max="' + diaDe(agora) + '" value="' + diaDe(x.quando) + '"></div>' +
    '<div><label class="campo">Hora</label><input type="time" id="hora" value="' + hora(x.quando) + '"></div></div>' +
    '<label class="campo">Nota (opcional)</label><input type="text" id="nota" maxlength="500" placeholder="Ex.: dor do lado direito, tomei remédio…" value="' + esc(x.nota) + '">' +
    '<label class="campo">Foto (opcional)</label><div id="foto"></div>' +
    '<div class="linha-btn">' + (novo ? '<button class="btn" id="cancelar">Cancelar</button>' : '<button class="btn perigo" id="apagar">Apagar</button>') +
    '<button class="btn principal" id="salvar">Salvar</button></div>';
  var j = abrirJanela(html);

  Array.prototype.forEach.call(j.querySelectorAll('[data-t]'), function (b) {
    b.onclick = function () {
      x.tipo = b.getAttribute('data-t');
      Array.prototype.forEach.call(j.querySelectorAll('[data-t]'), function (y) { y.classList.toggle('sel', y === b); });
    };
  });
  Array.prototype.forEach.call(j.querySelectorAll('[data-d]'), function (b) {
    b.onclick = function () {
      x.dor = +b.getAttribute('data-d');
      Array.prototype.forEach.call(j.querySelectorAll('[data-d]'), function (y) { y.classList.toggle('sel', y === b); });
    };
  });

  var esperando = '';
  function desenharFoto() {
    var caixa = j.querySelector('#foto');
    if (!caixa) return;
    var h;
    if (esperando) h = '<div class="caixa pequeno">⏳ ' + esc(esperando) + '</div>';
    else if (foto) {
      h = '<div class="prova">' + (foto.tipo === 'foto'
        ? '<img class="miniatura" src="file://' + esc(E.sistema.pastaProvas + '/' + foto.nome) + '" onerror="this.outerHTML=\'<div class=&quot;miniatura&quot;>📷</div>\'">'
        : '<div class="miniatura">🎥</div>') +
        '<div class="info"><b>' + (foto.tipo === 'foto' ? '📷 Foto' : '🎥 Vídeo') + '</b>' +
        '<div class="chips" style="margin-top:6px"><button class="chip mini" id="ver-foto">Ver</button><button class="chip mini perigo" id="tirar-foto">Remover</button></div></div></div>';
    } else {
      h = '<div class="chips"><button class="chip mini" data-f="foto">📷 Tirar foto</button><button class="chip mini" data-f="galeria">🖼️ Da galeria</button></div>' +
        '<div class="pequeno" style="margin-top:6px">Por exemplo, do cálculo expelido, para mostrar ao médico.</div>';
    }
    caixa.innerHTML = h;
    Array.prototype.forEach.call(caixa.querySelectorAll('[data-f]'), function (b) {
      b.onclick = function () {
        var qual = b.getAttribute('data-f');
        esperando = qual === 'galeria' ? 'Escolha a foto…' : 'Tirando a foto…';
        desenharFoto();
        receptorProva = function (json, erro) {
          esperando = '';
          receptorProva = null;
          if (json) foto = JSON.parse(json);
          else if (erro) aviso(erro, null, 6000);
          desenharFoto();
        };
        if (qual === 'galeria') Android.provaGaleria(); else Android.provaCamera('foto');
      };
    });
    var y;
    if ((y = caixa.querySelector('#ver-foto'))) y.onclick = function () { Android.abrirProva(foto.nome); };
    if ((y = caixa.querySelector('#tirar-foto'))) y.onclick = function () { foto = null; desenharFoto(); };
  }
  desenharFoto();

  var c = j.querySelector('#cancelar');
  if (c) c.onclick = fecharJanela;
  var a = j.querySelector('#apagar');
  if (a) a.onclick = function () {
    confirmar('Apagar esta crise?', 'O registro e a foto dele serão apagados. Isso não pode ser desfeito.', 'Apagar', function () {
      var r = chamar('apagarCrise', String(x.id));
      if (r && !r.erro) { carregar(); desenhar(); aviso('Crise apagada.'); }
    }, true);
  };
  j.querySelector('#salvar').onclick = function () {
    if (!x.tipo) { aviso('Escolha o que aconteceu.'); return; }
    if (esperando) { aviso('Espere a foto terminar de chegar.'); return; }
    var dia = j.querySelector('#dia').value, hh = j.querySelector('#hora').value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}/.test(hh)) { aviso('Confira o dia e a hora.'); return; }
    var quando;
    if (dia === diaDe(x.quando) && hh.substr(0, 5) === hora(x.quando)) quando = x.quando;
    else { var d = dataDe(dia); d.setHours(+hh.substr(0, 2), +hh.substr(3, 2), 0, 0); quando = d.getTime(); }
    if (quando > Date.now() + 60000) { aviso('O horário não pode ficar no futuro.'); return; }
    var dados = { id: x.id, tipo: x.tipo, dor: x.dor, quando: quando, nota: j.querySelector('#nota').value.trim() };
    if (foto) { dados.prova = foto.nome; dados.provaTipo = foto.tipo; dados.provaOrigem = foto.origem; }
    var r = chamar('salvarCrise', JSON.stringify(dados));
    if (!r || r.erro) return;
    vibrar(25);
    fecharJanela();
    carregar();
    if (aba === 'historico') diaHistorico = dia;
    desenhar();
    aviso('Crise registrada.');
  };
}

// ---------------------------------------------- gráficos do banheiro

/** Barras empilhadas (a por baixo, b por cima), com rótulos. */
function barrasEmpilhadas(dias, a, b, corA, corB, altura) {
  var max = 1;
  dias.forEach(function (d, i) { max = Math.max(max, a[i] + (b ? b[i] : 0)); });
  var h = '<div class="barras" style="height:' + (altura || 140) + 'px">';
  dias.forEach(function (d, i) {
    h += '<div class="col" title="' + (a[i] + (b ? b[i] : 0)) + '">' +
      (b && b[i] ? '<i style="height:' + (b[i] / max * 100).toFixed(1) + '%;background:' + corB + ';border-radius:4px 4px 0 0"></i>' : '') +
      '<i style="height:' + (a[i] / max * 100).toFixed(1) + '%;background:' + corA + ';border-radius:' + (b && b[i] ? '0' : '4px 4px 0 0') + '"></i></div>';
  });
  h += '</div><div class="rotulos">';
  var n = dias.length;
  dias.forEach(function (d, i) {
    var dd = dataDe(d);
    var txt = n <= 7 ? SEMANA_CURTA[dd.getDay()] : (i % 5 === 0 || i === n - 1 ? dd.getDate() + '/' + (dd.getMonth() + 1) : '');
    h += '<span>' + txt + '</span>';
  });
  return h + '</div>';
}

/** Junta os dados de um período, dia a dia (usado nos gráficos e no relatório). */
function resumirPeriodo(p) {
  var dias = p.dias.map(function (d) { return d.dia; });
  var porDia = {};
  p.dias.forEach(function (d) {
    porDia[d.dia] = { meta: d.meta, agua: 0, outras: 0, idasDia: 0, idasNoite: 0, noitesPorManha: 0, volume: 0, medidas: 0, sintomas: {}, crises: [] };
  });
  var porHora = [];
  for (var i = 0; i < 24; i++) porHora.push(0);
  var sint = { urgencia: 0, jato: 0, ardor: 0, sangue: 0 };
  var outrasPorBebida = {};
  p.registros.forEach(function (r) {
    var x = porDia[diaDe(r.quando)];
    if (!x) return;
    if (r.contaMeta) x.agua += r.ml;
    else {
      x.outras += r.ml;
      var o = outrasPorBebida[r.bebida] || (outrasPorBebida[r.bebida] = { n: 0, ml: 0 });
      o.n++; o.ml += r.ml;
    }
  });
  p.idas.forEach(function (ida) {
    var x = porDia[diaDe(ida.quando)];
    if (x) {
      if (ida.noturna) x.idasNoite++; else x.idasDia++;
      if (ida.volume > 0) { x.volume += ida.volume; x.medidas++; }
      SINTOMAS.forEach(function (s) { if (ida[s[0]]) { x.sintomas[s[0]] = (x.sintomas[s[0]] || 0) + 1; sint[s[0]]++; } });
    }
    porHora[new Date(ida.quando).getHours()]++;
    if (ida.noturna) {
      var m = porDia[manhaDaNoite(ida.quando)];
      if (m) m.noitesPorManha++;
    }
  });
  p.crises.forEach(function (c) { var x = porDia[diaDe(c.quando)]; if (x) x.crises.push(c); });
  return { dias: dias, porDia: porDia, porHora: porHora, sintomas: sint, outrasPorBebida: outrasPorBebida };
}

function telaGraficosBanheiro() {
  var n = periodoGraficos;
  var p = chamar('periodo', somarDias(E.hoje, -(n - 1)), E.hoje);
  if (!p || p.erro) return;
  var R = resumirPeriodo(p);
  var fechados = R.dias.filter(function (d) { return d < E.hoje; });
  var base = fechados.length ? fechados : R.dias;
  var somaIdas = 0, somaNoites = 0;
  base.forEach(function (d) { somaIdas += R.porDia[d].idasDia + R.porDia[d].idasNoite; });
  R.dias.forEach(function (d) { somaNoites += R.porDia[d].noitesPorManha; });
  var comMedicao = R.dias.filter(function (d) { return R.porDia[d].medidas > 0; });

  var h = seletorGraficos();
  h += '<div class="cartao"><div class="numeros">' +
    '<div><b>' + (somaIdas / base.length).toFixed(1).replace('.', ',') + '</b><span>idas por dia (média)</span></div>' +
    '<div><b>' + (somaNoites / R.dias.length).toFixed(1).replace('.', ',') + '</b><span>idas por noite (média)</span></div>' +
    '<div><b>' + p.crises.length + '</b><span>' + (p.crises.length === 1 ? 'crise' : 'crises') + ' no período</span></div></div></div>';

  h += '<div class="cartao"><h2>Idas por dia</h2>' +
    barrasEmpilhadas(R.dias, R.dias.map(function (d) { return R.porDia[d].idasDia; }), R.dias.map(function (d) { return R.porDia[d].idasNoite; }), '#0B6FB8', '#7B5EA7') +
    '<div class="legenda"><span><i style="background:#0B6FB8"></i>de dia</span><span><i style="background:#7B5EA7"></i>à noite (' + esc(E.ajustes.dormir) + '–' + esc(E.ajustes.acordar) + ')</span></div></div>';

  h += '<div class="cartao"><h2>Idas por noite</h2><div class="sub">Cada barra é a noite que terminou naquela manhã.</div>' +
    barrasEmpilhadas(R.dias, R.dias.map(function (d) { return R.porDia[d].noitesPorManha; }), null, '#7B5EA7', null, 110) + '</div>';

  var ini_h = Math.min(5, firstNonZero(R.porHora)), fim_h = Math.max(22, lastNonZero(R.porHora));
  var maxH = Math.max.apply(null, R.porHora) || 1;
  h += '<div class="cartao"><h2>Idas por horário</h2><div class="barras" style="height:110px">';
  for (var hh = ini_h; hh <= fim_h; hh++) h += '<div class="col"><i style="height:' + (R.porHora[hh] / maxH * 100).toFixed(1) + '%"></i></div>';
  h += '</div><div class="rotulos">';
  for (hh = ini_h; hh <= fim_h; hh++) h += '<span>' + (hh % 3 === 0 ? hh + 'h' : '') + '</span>';
  h += '</div></div>';

  h += '<div class="cartao"><h2>Água bebida × urina medida</h2>';
  if (!comMedicao.length) {
    h += '<div class="vazio">Nenhuma ida com volume medido no período. Use o diário miccional de 3 dias para medir.</div>';
  } else {
    var maxV = 2500;
    comMedicao.forEach(function (d) { maxV = Math.max(maxV, R.porDia[d].agua, R.porDia[d].volume); });
    comMedicao.forEach(function (d) {
      var x = R.porDia[d], total = x.idasDia + x.idasNoite;
      h += '<div class="hbar"><div class="nome"><span><b>' + dataCurta(d).substr(0, 5) + '</b> · ' + x.medidas + ' de ' + total + (total === 1 ? ' ida medida' : ' idas medidas') + '</span></div>' +
        '<div class="trilho dupla"><i style="width:' + (x.agua / maxV * 100).toFixed(1) + '%"></i></div><div class="pequeno">💧 bebeu ' + L(x.agua) + ' L</div>' +
        '<div class="trilho dupla urina"><i style="width:' + (x.volume / maxV * 100).toFixed(1) + '%"></i><b class="ref" style="left:' + (2500 / maxV * 100).toFixed(1) + '%"></b></div>' +
        '<div class="pequeno">🚽 urinou ' + L(x.volume) + ' L' + (x.medidas < total ? ' (só das idas medidas)' : '') + '</div></div>';
    });
    h += '<div class="pequeno" style="margin-top:8px">A linha laranja marca 2,5 L de urina por dia, referência usada para quem tem cálculo renal. Confirme a sua meta com o urologista.</div>';
  }
  h += '</div>';

  var totSint = R.sintomas.urgencia + R.sintomas.jato + R.sintomas.ardor + R.sintomas.sangue;
  h += '<div class="cartao"><h2>Sintomas e crises</h2>';
  if (!totSint && !p.crises.length) h += '<div class="vazio">Nenhum sintoma ou crise no período.</div>';
  SINTOMAS.forEach(function (s) {
    if (!R.sintomas[s[0]]) return;
    h += '<div class="hbar"><div class="nome"><span>' + s[1] + ' ' + s[2] + '</span><b>' + R.sintomas[s[0]] + (R.sintomas[s[0]] === 1 ? ' vez' : ' vezes') + '</b></div></div>';
  });
  if (p.crises.length) {
    h += '<ul class="lista">' + p.crises.slice().reverse().map(function (c) {
      return '<li><div class="ic">⚠️</div><div class="meio"><div class="t">' + esc(nomeCrise(c.tipo)) + '</div><div class="d">' +
        esc(dataCurta(diaDe(c.quando)) + ' ' + hora(c.quando) + (c.dor >= 0 ? ' · dor ' + c.dor + '/10' : '') + (c.nota ? ' · ' + c.nota : '')) + '</div></div></li>';
    }).join('') + '</ul>';
  }
  h += '</div><div class="linha-btn" style="margin-bottom:14px"><button class="btn" id="abrir-relatorio">📄 Relatório para o médico (PDF)</button></div>';

  var raiz = $('#conteudo');
  raiz.innerHTML = h;
  ligarSeletorGraficos(raiz);
}

// ---------------------------------------------- relatório para o médico (PDF)

function janelaRelatorio() {
  var d = E.diario || {};
  var temDiario = d.existe && d.inicio <= Date.now();
  var escolha = temDiario && d.concluido ? 'diario' : '30';
  var html = '<h2>📄 Relatório para o médico</h2><p class="sub">Escolha o período. Depois, na tela de impressão do Android, escolha <b>“Salvar como PDF”</b> e compartilhe.</p>' +
    '<label class="campo">Período</label><div class="chips" id="periodos">' +
    (temDiario ? '<button class="chip mini" data-per="diario">📋 Diário miccional (' + dataCurta(diaDe(d.inicio)).substr(0, 5) + ')</button>' : '') +
    '<button class="chip mini" data-per="7">7 dias</button><button class="chip mini" data-per="30">30 dias</button>' +
    '<button class="chip mini" data-per="90">90 dias</button><button class="chip mini" data-per="outro">Outro…</button></div>' +
    '<div class="duas oculto" id="datas"><div><label class="campo">De</label><input type="date" id="de" max="' + E.hoje + '" value="' + somarDias(E.hoje, -29) + '"></div>' +
    '<div><label class="campo">Até</label><input type="date" id="ate" max="' + E.hoje + '" value="' + E.hoje + '"></div></div>' +
    '<div class="linha-btn"><button class="btn" id="cancelar">Cancelar</button><button class="btn principal" id="gerar">Gerar PDF</button></div>';
  var j = abrirJanela(html);
  function marcar() {
    Array.prototype.forEach.call(j.querySelectorAll('[data-per]'), function (b) { b.classList.toggle('sel', b.getAttribute('data-per') === escolha); });
    j.querySelector('#datas').classList.toggle('oculto', escolha !== 'outro');
  }
  Array.prototype.forEach.call(j.querySelectorAll('[data-per]'), function (b) {
    b.onclick = function () { escolha = b.getAttribute('data-per'); marcar(); };
  });
  marcar();
  j.querySelector('#cancelar').onclick = fecharJanela;
  j.querySelector('#gerar').onclick = function () {
    var ini, fim;
    if (escolha === 'diario') { ini = diaDe(d.inicio); fim = diaDe(Math.min(d.fim - 1, Date.now())); }
    else if (escolha === 'outro') { ini = j.querySelector('#de').value; fim = j.querySelector('#ate').value; }
    else { fim = E.hoje; ini = somarDias(E.hoje, -(+escolha - 1)); }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ini) || !/^\d{4}-\d{2}-\d{2}$/.test(fim) || ini > fim) { aviso('Confira as datas do período.'); return; }
    if (dataDe(fim) - dataDe(ini) > 366 * 86400000) { aviso('Escolha no máximo um ano.'); return; }
    var pagina = montarRelatorio(ini, fim, escolha === 'diario');
    if (!pagina) return;
    fecharJanela();
    aviso('Abrindo a impressão… escolha “Salvar como PDF”.', null, 6000);
    Android.imprimir(pagina, 'MinhaAgua-relatorio-' + ini + (ini === fim ? '' : '-a-' + fim));
  };
}

/** Gráfico de barras em SVG para o relatório (series: listas empilhadas). */
function svgBarras(dias, series, cores, ref, formato) {
  var W = 680, H = 170, esq = 40, base = 22, topo = 8;
  var max = ref || 0;
  dias.forEach(function (d, i) { var t = 0; series.forEach(function (s) { t += s[i]; }); max = Math.max(max, t); });
  max = max * 1.1 || 1;
  var larg = (W - esq) / dias.length;
  var y = function (v) { return H - base - v / max * (H - base - topo); };
  var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 ' + W + ' ' + H + '">' +
    '<line x1="' + esq + '" y1="' + (H - base) + '" x2="' + W + '" y2="' + (H - base) + '" stroke="#999" stroke-width="1"/>' +
    '<text x="' + (esq - 4) + '" y="' + (topo + 8) + '" font-size="10" text-anchor="end" fill="#555">' + formato(max / 1.1) + '</text>' +
    '<text x="' + (esq - 4) + '" y="' + (H - base) + '" font-size="10" text-anchor="end" fill="#555">0</text>';
  dias.forEach(function (d, i) {
    var acc = 0, x = esq + i * larg + larg * 0.15, w = larg * 0.7;
    series.forEach(function (s, k) {
      if (!s[i]) return;
      svg += '<rect x="' + x.toFixed(1) + '" y="' + y(acc + s[i]).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + (y(acc) - y(acc + s[i])).toFixed(1) + '" fill="' + cores[k] + '"/>';
      acc += s[i];
    });
    if (dias.length <= 31 || i % Math.ceil(dias.length / 15) === 0) {
      var dd = dataDe(d);
      svg += '<text x="' + (x + w / 2).toFixed(1) + '" y="' + (H - 7) + '" font-size="9" text-anchor="middle" fill="#555">' + dd.getDate() + '/' + (dd.getMonth() + 1) + '</text>';
    }
  });
  if (ref) svg += '<line x1="' + esq + '" y1="' + y(ref).toFixed(1) + '" x2="' + W + '" y2="' + y(ref).toFixed(1) + '" stroke="#D9822B" stroke-width="1.5" stroke-dasharray="5,4"/>';
  return svg + '</svg>';
}

function montarRelatorio(ini, fim, ehDiario) {
  var p = chamar('periodo', ini, fim);
  if (!p || p.erro) return null;
  var R = resumirPeriodo(p);
  var a = E.ajustes, mi = E.metaInfo;
  var nDias = R.dias.length;
  var tot = { agua: 0, outras: 0, idas: 0, noite: 0, cumpridos: 0, volume: 0, medidas: 0, diasMedidos: 0 };
  R.dias.forEach(function (d) {
    var x = R.porDia[d];
    tot.agua += x.agua; tot.outras += x.outras; tot.idas += x.idasDia + x.idasNoite; tot.noite += x.noitesPorManha;
    if (x.agua >= x.meta) tot.cumpridos++;
    if (x.medidas) { tot.volume += x.volume; tot.medidas += x.medidas; tot.diasMedidos++; }
  });
  var um = function (v) { return v.toFixed(1).replace('.', ','); };
  var css = 'body{font-family:sans-serif;color:#102A43;font-size:11pt;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    '.bloco{page-break-inside:avoid;break-inside:avoid}h2{page-break-after:avoid;break-after:avoid}' +
    '@page{size:A4;margin:12mm}h1{font-size:17pt;margin:0 0 2px;color:#075A96}' +
    'h2{font-size:12.5pt;margin:16px 0 6px;color:#075A96;border-bottom:1px solid #D9E6F1;padding-bottom:3px}.sub{color:#5B6B7A;font-size:9.5pt}' +
    'table{border-collapse:collapse;width:100%;font-size:9pt}th,td{border:1px solid #D9E6F1;padding:3px 5px;text-align:left;vertical-align:top}' +
    'th{background:#E3F1FB}.num{text-align:right}.resumo td{font-size:10pt}.caixa{background:#F2F8FD;border:1px solid #D9E6F1;border-radius:6px;padding:8px;white-space:pre-wrap}' +
    '.leg span{display:inline-block;margin-right:14px;font-size:9pt;color:#5B6B7A}.leg i{display:inline-block;width:10px;height:10px;margin-right:4px;vertical-align:-1px}' +
    'img.foto{max-width:150px;max-height:150px;border-radius:6px;margin:4px 6px 0 0}tr{page-break-inside:avoid}';
  var h = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>Relatório</title><style>' + css + '</style></head><body>';
  h += '<h1>Relatório de hidratação e micção</h1><div class="sub">' + (a.nome ? esc(a.nome) + ' · ' : '') + mi.idade + ' anos · ' + mi.peso + ' kg · ' +
    'Período: ' + dataCurta(ini) + ' a ' + dataCurta(fim) + ' (' + nDias + (nDias === 1 ? ' dia' : ' dias') + ')' + (ehDiario ? ' · <b>Diário miccional de 3 dias</b>' : '') +
    '<br>Gerado em ' + dataCurta(E.hoje) + ' às ' + hora(Date.now()) + ' pelo app Minha Água De Cada Dia (registro feito pelo próprio paciente).</div>';
  if (a.orientacao_medico) h += '<h2>Orientação do médico</h2><div class="caixa">' + esc(a.orientacao_medico) + '</div>';

  h += '<h2>Resumo</h2><table class="resumo">' +
    '<tr><td>Meta de água atual</td><td class="num">' + L(E.meta) + ' L/dia' + (mi.manual ? ' (manual)' : ' (' + mi.mlPorKg + ' ml/kg)') + '</td></tr>' +
    '<tr><td>Água bebida (média)</td><td class="num">' + L(Math.round(tot.agua / nDias)) + ' L/dia</td></tr>' +
    '<tr><td>Dias com a meta de água cumprida</td><td class="num">' + tot.cumpridos + ' de ' + nDias + '</td></tr>' +
    '<tr><td>Outras bebidas (média, fora da meta)</td><td class="num">' + L(Math.round(tot.outras / nDias)) + ' L/dia</td></tr>' +
    '<tr><td>Idas ao banheiro (média)</td><td class="num">' + um(tot.idas / nDias) + ' por dia</td></tr>' +
    '<tr><td>Idas noturnas (' + esc(a.dormir) + '–' + esc(a.acordar) + ', média)</td><td class="num">' + um(tot.noite / nDias) + ' por noite</td></tr>' +
    '<tr><td>Urina medida</td><td class="num">' + (tot.medidas ? tot.medidas + ' medições em ' + tot.diasMedidos + (tot.diasMedidos === 1 ? ' dia' : ' dias') + ', média ' + Math.round(tot.volume / tot.medidas) + ' ml por micção' : 'sem medições') + '</td></tr>' +
    '<tr><td>Sintomas anotados</td><td class="num">' + (SINTOMAS.map(function (s) { return R.sintomas[s[0]] ? s[2] + ': ' + R.sintomas[s[0]] : ''; }).filter(Boolean).join(' · ') || 'nenhum') + '</td></tr>' +
    '<tr><td>Crises registradas</td><td class="num">' + p.crises.length + '</td></tr></table>';

  var outras = Object.keys(R.outrasPorBebida);
  if (outras.length) {
    h += '<div class="sub" style="margin-top:4px">Outras bebidas no período: ' + esc(outras.map(function (k) {
      var b = bebida(k), x = R.outrasPorBebida[k];
      return b.nome + ' ' + x.n + '× (' + L(x.ml) + ' L)';
    }).join(' · ')) + '</div>';
  }

  h += '<div class="bloco"><h2>Água bebida por dia</h2>' + svgBarras(R.dias, [R.dias.map(function (d) { return R.porDia[d].agua / 1000; })], ['#0B6FB8'], E.meta / 1000, function (v) { return v.toFixed(1) + ' L'; }) +
    '<div class="leg"><span><i style="background:#0B6FB8"></i>água (L)</span><span><i style="background:#D9822B"></i>meta atual</span></div></div>';
  h += '<div class="bloco"><h2>Idas ao banheiro por dia</h2>' + svgBarras(R.dias, [R.dias.map(function (d) { return R.porDia[d].idasDia; }), R.dias.map(function (d) { return R.porDia[d].idasNoite; })], ['#0B6FB8', '#7B5EA7'], 0, function (v) { return Math.round(v); }) +
    '<div class="leg"><span><i style="background:#0B6FB8"></i>de dia</span><span><i style="background:#7B5EA7"></i>à noite</span></div></div>';
  if (tot.medidas) {
    h += '<div class="bloco"><h2>Urina medida por dia</h2>' + svgBarras(R.dias, [R.dias.map(function (d) { return R.porDia[d].volume / 1000; })], ['#C9A227'], 2.5, function (v) { return v.toFixed(1) + ' L'; }) +
      '<div class="leg"><span><i style="background:#C9A227"></i>urina medida (L)</span><span><i style="background:#D9822B"></i>2,5 L (referência para cálculo renal)</span></div></div>';
  }

  h += '<h2>Dia a dia</h2><table><tr><th>Data</th><th class="num">Água (L)</th><th class="num">Outras (L)</th><th class="num">Idas dia/noite</th><th class="num">Urina medida</th><th>Sintomas</th><th>Crises</th></tr>';
  R.dias.slice().reverse().forEach(function (d) {
    var x = R.porDia[d];
    var sint = SINTOMAS.map(function (s) { return x.sintomas[s[0]] ? s[2] + ' ' + x.sintomas[s[0]] : ''; }).filter(Boolean).join(', ');
    h += '<tr><td>' + dataCurta(d).substr(0, 5) + ' ' + SEMANA_CURTA[dataDe(d).getDay()] + '</td><td class="num">' + L(x.agua) + (x.agua >= x.meta ? ' ✓' : '') + '</td>' +
      '<td class="num">' + (x.outras ? L(x.outras) : '–') + '</td><td class="num">' + x.idasDia + ' / ' + x.idasNoite + '</td>' +
      '<td class="num">' + (x.medidas ? x.volume + ' ml (' + x.medidas + ')' : '–') + '</td><td>' + esc(sint || '–') + '</td>' +
      '<td>' + esc(x.crises.map(function (c) { return TIPOS_CRISE.filter(function (t) { return t[0] === c.tipo; })[0][2] + (c.dor >= 0 ? ' (dor ' + c.dor + ')' : ''); }).join(', ') || '–') + '</td></tr>';
  });
  h += '</table><div class="sub">Idas noturnas na tabela: as do próprio dia entre ' + esc(a.dormir) + ' e ' + esc(a.acordar) + '.</div>';

  if (p.crises.length) {
    h += '<h2>Crises</h2><table><tr><th>Quando</th><th>O que</th><th>Dor</th><th>Nota</th></tr>';
    p.crises.forEach(function (c) {
      h += '<tr><td>' + dataCurta(diaDe(c.quando)) + ' ' + hora(c.quando) + '</td><td>' + esc(nomeCrise(c.tipo)) + '</td><td>' + (c.dor >= 0 ? c.dor + '/10' : '–') + '</td><td>' + esc(c.nota || '') +
        (c.prova && c.provaTipo === 'foto' ? '<br><img class="foto" src="file://' + esc(E.sistema.pastaProvas + '/' + c.prova) + '">' : '') + '</td></tr>';
    });
    h += '</table>';
  }

  // Períodos curtos (como o diário de 3 dias): cada registro, hora a hora.
  if (nDias <= 7) {
    var ev = [];
    p.registros.forEach(function (r) {
      var b = bebida(r.bebida), l = r.local ? local(r.local) : null;
      ev.push({ q: r.quando, o: 'Bebeu ' + b.nome.toLowerCase(), v: r.ml + ' ml', d: (l ? l.nome : '') + (r.motivo ? (l ? ' · ' : '') + partesMotivo(r.motivo).join(', ') : '') });
    });
    p.idas.forEach(function (i) {
      ev.push({ q: i.quando, o: 'Urinou' + (i.noturna ? ' (noite)' : ''), v: i.volume ? i.volume + ' ml' : 'não medido',
        d: sintomasTexto(i).map(function (t) { return t.replace(/^\S+ /, ''); }).concat(i.cor ? ['cor ' + NOMES_COR[i.cor - 1]] : []).concat(i.nota ? [i.nota] : []).join(', ') });
    });
    p.crises.forEach(function (c) { ev.push({ q: c.quando, o: nomeCrise(c.tipo).replace(/^\S+ /, ''), v: c.dor >= 0 ? 'dor ' + c.dor + '/10' : '', d: c.nota || '' }); });
    ev.sort(function (x, y) { return x.q - y.q; });
    h += '<h2>Registro detalhado</h2><table><tr><th>Data</th><th>Hora</th><th>Evento</th><th class="num">Quantidade</th><th>Detalhes</th></tr>';
    ev.forEach(function (e) {
      h += '<tr><td>' + dataCurta(diaDe(e.q)).substr(0, 5) + '</td><td>' + hora(e.q) + '</td><td>' + esc(e.o) + '</td><td class="num">' + esc(e.v) + '</td><td>' + esc(e.d) + '</td></tr>';
    });
    h += '</table>';
  }
  return h + '</body></html>';
}

// ============================================================== cópia de segurança

function salvarCopia() {
  aviso('Preparando a cópia…', null, 20000);
  setTimeout(function () {
    var r = chamar('salvarCopia');
    if (r && !r.erro) { fecharAviso(); carregar(); desenhar(); }
  }, 60);
}

window.__copiaAberta = function (json, erro) {
  if (erro) { aviso(erro, null, 6000); return; }
  var s = JSON.parse(json);
  var periodo = s.registros ? ' de ' + dataCurta(diaDe(s.de)) + ' a ' + dataCurta(diaDe(s.ate)) : '';
  confirmar('Restaurar esta cópia?',
    'A cópia de ' + (s.criado ? dataCurta(diaDe(s.criado)) : '?') + ' tem ' + s.registros + ' registros' + periodo +
    (s.provas ? ' e ' + s.provas + (s.provas === 1 ? ' foto/vídeo' : ' fotos/vídeos') : '') + '. ' +
    'Todos os dados de agora serão trocados pelos da cópia.', 'Restaurar', function () {
      var r = chamar('restaurarCopia');
      if (r && !r.erro) { carregar(); desenhar(); aviso('Cópia restaurada.'); }
    }, true);
};

// ============================================================== versão nova pelo GitHub

var procurandoManual = false;

window.__versaoGithub = function (json, erro) {
  var manual = procurandoManual;
  procurandoManual = false;
  if (!json) { if (manual) aviso('Não consegui verificar: ' + (erro || 'sem internet') + '.'); return; }
  var v = JSON.parse(json);
  var n = parseInt(String(v.versao).split('.')[1], 10);
  if (v.apk && n > Android.codigoVersao()) {
    versaoNova = v;
    desenhar();
    if (manual) aviso('Versão ' + v.versao + ' disponível.', [{ texto: 'Instalar', fn: instalarVersaoNova }]);
  } else if (manual) aviso('Você já está na versão mais nova.');
};

function instalarVersaoNova() {
  if (!versaoNova) return;
  aviso('Baixando a versão ' + versaoNova.versao + '…', null, 20000);
  Android.atualizarApp(versaoNova.apk);
}

window.__atualizacao = function (ok, msg) {
  if (ok) aviso('Confirme a instalação na tela do Android.');
  else aviso(msg || 'Não consegui atualizar.', null, 7000);
};

// ============================================================== chamadas do Android

window.__aviso = function (msg) { aviso(msg); };

window.__atualizarTela = function () {
  carregar();
  desenhar();
};

/** Vindo do aviso da tag: abre a janela do registro para anexar a prova. */
window.__abrirRegistro = function (id) {
  carregar();
  irPara('hoje');
  var reg = registroDeHoje(id);
  if (reg) janelaRegistro(reg);
  else aviso('Não encontrei esse registro.');
};

var localizacaoAlvo = null;
window.__localizacaoSalva = function (ok, msg) {
  if (localizacaoAlvo) localizacaoAlvo(ok, msg);
  else aviso(msg);
};

/** Resposta da câmera ou da galeria. */
window.__provaPronta = function (json, erro) {
  if (receptorProva) receptorProva(json, erro);
  else if (erro) aviso(erro, null, 6000);
};

window.__abrir = function (tela) {
  if (janelaAberta()) fecharJanela();
  if (tela === 'relatorio') { irPara('hoje'); janelaRelatorio(); return; }
  irPara(tela === 'ajustes' ? 'ajustes' : 'hoje');
  if (tela === 'ajustes') setTimeout(function () { var c = $('#copia'); if (c) c.scrollIntoView(); }, 100);
};

/** Botão "voltar" do Android: fecha a janela ou volta para Hoje. Devolve true se tratou. */
window.__voltar = function () {
  if (janelaAberta()) { fecharJanela(); return true; }
  if (aba !== 'hoje') { irPara('hoje'); return true; }
  return false;
};

// ============================================================== início

Array.prototype.forEach.call(document.querySelectorAll('#abas button'), function (b) {
  b.onclick = function () { irPara(b.getAttribute('data-aba')); };
});
$('#fundo-janela').onclick = fecharJanela;

carregar();
desenhar();
try { Android.verificarAtualizacao(); } catch (e) { }

// O dia virou com o app aberto: recarrega.
setInterval(function () {
  if (E && diaDe(Date.now()) !== E.hoje) { carregar(); if (!janelaAberta()) desenhar(); }
}, 60000);
