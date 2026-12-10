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
  var sugestoes = [100, 150, 200, 250, 300, 350, 500, 750, 1000];

  var html = '<h2>' + (novo ? (r.bebida === 'agua' && !opcoes.outraBebida ? 'Registrar água' : 'Registrar bebida') : 'Editar registro') + '</h2>';
  html += '<label class="campo">Bebida</label><div class="chips" id="bebidas">';
  bebidas.forEach(function (b) {
    html += '<button class="chip' + (b.codigo === r.bebida ? ' sel' : '') + '" data-b="' + esc(b.codigo) + '">' + esc(b.icone + ' ' + b.nome) + '</button>';
  });
  html += '</div><div class="pequeno" id="conta"></div>';

  html += '<label class="campo">Quantidade (ml)</label><input type="number" id="ml" inputmode="numeric" min="1" max="5000" value="' + r.ml + '">';
  html += '<div class="chips" style="margin-top:8px">';
  sugestoes.forEach(function (s) { html += '<button class="chip" data-ml="' + s + '">' + s + '</button>'; });
  html += '</div>';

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
    };
  });
  Array.prototype.forEach.call(j.querySelectorAll('[data-ml]'), function (c) {
    c.onclick = function () { campoMl.value = c.getAttribute('data-ml'); };
  });
  // ---- local: botões pequenos, com "+ Novo local" que cria ali mesmo
  var localSel = r.local;
  function desenharLocais() {
    var lista = E.locais.filter(function (l) { return l.ativo || l.id === localSel; });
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

  var outras = resumoOutras(E.registros);
  if (outras) h += '<div class="cartao"><h2>Outras bebidas hoje</h2><div class="sub">' + esc(outras) + '</div><div class="pequeno" style="margin-top:6px">Ficam à parte: não contam na meta de água.</div></div>';

  var regs = E.registros.slice().reverse();
  h += '<div class="cartao"><h2>Registros de hoje</h2>';
  if (!regs.length) h += '<div class="vazio">Nada ainda. Encoste numa tag ou use os botões acima.</div>';
  else h += '<ul class="lista">' + regs.map(itemRegistro).join('') + '</ul><div class="pequeno" style="margin-top:6px">Toque num registro para mudar ou apagar.</div>';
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
  ligarItens(raiz, E.registros);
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

  h += '<div class="cartao"><h2>Registros</h2>';
  if (!regs.length) h += '<div class="vazio">Nenhum registro neste dia.</div>';
  else h += '<ul class="lista">' + regs.slice().reverse().map(itemRegistro).join('') + '</ul>';
  h += '<div class="linha-btn"><button class="btn" id="add">+ Adicionar registro neste dia</button></div></div>';

  var raiz = $('#conteudo');
  raiz.innerHTML = h;
  raiz.querySelector('#ant').onclick = function () { diaHistorico = somarDias(diaHistorico, -1); desenhar(); };
  raiz.querySelector('#prox').onclick = function () { if (diaHistorico < E.hoje) { diaHistorico = somarDias(diaHistorico, 1); desenhar(); } };
  raiz.querySelector('#escolher').onchange = function () {
    var v = this.value;
    if (/^\d{4}-\d{2}-\d{2}$/.test(v) && v <= E.hoje) { diaHistorico = v; desenhar(); }
  };
  raiz.querySelector('#add').onclick = function () { janelaRegistro(null, { dia: diaHistorico }); };
  ligarItens(raiz, regs);
}

// ============================================================== tela: Gráficos

function telaGraficos() {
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

  var h = '<div class="seletor"><button data-p="7"' + (n === 7 ? ' class="ativa"' : '') + '>7 dias</button>' +
    '<button data-p="30"' + (n === 30 ? ' class="ativa"' : '') + '>30 dias</button></div>';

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

  var raiz = $('#conteudo');
  raiz.innerHTML = h;
  Array.prototype.forEach.call(raiz.querySelectorAll('[data-p]'), function (b) {
    b.onclick = function () { periodoGraficos = +b.getAttribute('data-p'); desenhar(); };
  });
}

function firstNonZero(a) { for (var i = 0; i < a.length; i++) if (a[i]) return i; return 5; }
function lastNonZero(a) { for (var i = a.length - 1; i >= 0; i--) if (a[i]) return i; return 22; }

// ============================================================== tela: Tags

function telaTags() {
  var s = E.sistema || {};
  var h = '';
  if (!s.nfc) h += '<div class="alerta"><div class="txt">Este celular não tem NFC. Use os botões, o widget ou as notificações para registrar.</div></div>';
  else if (!s.nfcLigado) h += '<div class="alerta"><div class="txt">📡 O NFC está desligado.</div><button class="btn pequeno" id="a-nfc">Ligar</button></div>';

  h += '<div class="cartao"><h2>Locais e tags</h2><div class="sub">Cada local tem uma quantidade padrão. Encostando o celular (desbloqueado) na tag, essa quantidade é registrada na hora.</div>';
  var ativos = E.locais.filter(function (l) { return l.ativo; });
  if (!ativos.length) h += '<div class="vazio">Nenhum local cadastrado.</div>';
  h += '<ul class="lista">';
  ativos.forEach(function (l) {
    h += '<li><div class="ic">' + esc(l.icone) + '</div><div class="meio"><div class="t">' + esc(l.nome) + '</div>' +
      '<div class="d quebra">' + l.ml + ' ml · ' + (l.tagGravada ? 'tag gravada em ' + dataCurta(diaDe(l.tagGravada)) : 'tag ainda não gravada') + '</div></div>' +
      '<div style="display:flex;gap:6px"><button class="btn pequeno" data-editar="' + l.id + '">Editar</button>' +
      '<button class="btn principal pequeno" data-gravar="' + l.id + '">Gravar</button></div></li>';
  });
  h += '</ul><div class="linha-btn"><button class="btn" id="novo">+ Novo local</button></div></div>';

  h += '<div class="cartao"><h2>Como gravar uma tag</h2><div class="sub">1. Toque em <b>Gravar</b> no local.<br>' +
    '2. Encoste a etiqueta no meio da parte de trás do celular e segure parado por 2 segundos.<br>' +
    '3. Cole a etiqueta no lugar (geladeira, dispensador, mesa do trabalho, garrafa…).<br><br>' +
    'Dá para regravar a mesma etiqueta quantas vezes quiser. Etiquetas coladas em metal podem falhar: prefira plástico, vidro ou madeira.</div></div>';

  var raiz = $('#conteudo');
  raiz.innerHTML = h;
  var b;
  if ((b = raiz.querySelector('#a-nfc'))) b.onclick = function () { Android.abrirAjustesNfc(); };
  raiz.querySelector('#novo').onclick = function () { janelaLocal(null); };
  Array.prototype.forEach.call(raiz.querySelectorAll('[data-editar]'), function (x) {
    x.onclick = function () { janelaLocal(local(+x.getAttribute('data-editar'))); };
  });
  Array.prototype.forEach.call(raiz.querySelectorAll('[data-gravar]'), function (x) {
    x.onclick = function () { gravarTag(local(+x.getAttribute('data-gravar'))); };
  });
}

function janelaLocal(l) {
  var novo = !l;
  l = l || { id: 0, nome: '', ml: 250, icone: '💧' };
  var html = '<h2>' + (novo ? 'Novo local' : 'Editar local') + '</h2>' +
    '<label class="campo">Nome</label><input type="text" id="nome" maxlength="40" placeholder="Ex.: Quarto, Academia…" value="' + esc(l.nome) + '">' +
    '<label class="campo">Ícone</label><div class="chips" id="icones">';
  var icones = ICONES_LOCAL.indexOf(l.icone) < 0 ? [l.icone].concat(ICONES_LOCAL) : ICONES_LOCAL;
  icones.forEach(function (ic) { html += '<button class="chip emoji' + (ic === l.icone ? ' sel' : '') + '" data-ic="' + esc(ic) + '">' + esc(ic) + '</button>'; });
  html += '</div><label class="campo">Quantidade padrão (ml)</label><input type="number" id="ml" inputmode="numeric" min="10" max="5000" value="' + l.ml + '">' +
    '<div class="chips" style="margin-top:8px">';
  [200, 250, 300, 350, 500, 750, 1000].forEach(function (s) { html += '<button class="chip" data-ml="' + s + '">' + s + '</button>'; });
  html += '</div><div class="linha-btn">' + (novo ? '<button class="btn" id="cancelar">Cancelar</button>' : '<button class="btn perigo" id="apagar">Apagar</button>') +
    '<button class="btn principal" id="salvar">Salvar</button></div>';
  var j = abrirJanela(html);
  var icone = l.icone;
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
    confirmar('Apagar “' + l.nome + '”?', 'A tag deste local deixa de registrar. O histórico continua com o nome dele.', 'Apagar', function () {
      var r = chamar('apagarLocal', String(l.id));
      if (r && !r.erro) { carregar(); desenhar(); aviso('Local apagado.'); }
    }, true);
  };
  j.querySelector('#salvar').onclick = function () {
    var dados = { id: l.id, nome: j.querySelector('#nome').value.trim(), ml: parseInt(j.querySelector('#ml').value, 10) || 0, icone: icone };
    if (!dados.nome) { aviso('Dê um nome ao local.'); return; }
    if (!(dados.ml >= 10 && dados.ml <= 5000)) { aviso('Quantidade deve ficar entre 10 e 5000 ml.'); return; }
    var r = chamar('salvarLocal', JSON.stringify(dados));
    if (!r || r.erro) return;
    fecharJanela();
    carregar();
    desenhar();
    if (novo) {
      var criado = local(r.id);
      aviso('Local criado.', criado ? [{ texto: 'Gravar a tag', fn: function () { gravarTag(criado); } }] : null);
    } else aviso('Local salvo.');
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
      (l ? l.ml + ' ml' : 'a quantidade padrão') + ' serão registrados.</p><div class="linha-btn"><button class="btn principal" id="ok">OK</button></div></div>');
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
    '<div class="pequeno" style="margin-top:8px">Para pôr o widget na tela do celular: toque e segure num espaço vazio da tela inicial › Widgets › Minha Água.</div></div>';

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
      botoes_widget: v('wid1') + ',' + v('wid2')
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
  raiz.querySelector('#salvar-copia').onclick = salvarCopia;
  raiz.querySelector('#restaurar').onclick = function () { Android.escolherCopia(); };
  var b;
  if ((b = raiz.querySelector('#p-notif'))) b.onclick = function () { Android.pedirNotificacoes(); };
  if ((b = raiz.querySelector('#p-bat'))) b.onclick = function () { Android.pedirBateria(); };
  if ((b = raiz.querySelector('#p-nfc'))) b.onclick = function () { Android.abrirAjustesNfc(); };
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

/** Resposta da câmera ou da galeria. */
window.__provaPronta = function (json, erro) {
  if (receptorProva) receptorProva(json, erro);
  else if (erro) aviso(erro, null, 6000);
};

window.__abrir = function (tela) {
  if (janelaAberta()) fecharJanela();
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
