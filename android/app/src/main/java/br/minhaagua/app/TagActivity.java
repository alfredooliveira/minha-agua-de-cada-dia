package br.minhaagua.app;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.nfc.NdefMessage;
import android.nfc.NfcAdapter;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.Parcelable;
import android.text.InputType;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Abre quando o celular encosta numa tag gravada pelo app.
 * Registra na hora a quantidade padrão do local e mostra um aviso com
 * "Desfazer" e "Mudar quantidade". O aviso some sozinho depois de alguns segundos.
 */
public class TagActivity extends Activity {

    private static final long FECHAR_EM = 7000;
    /** Encostar de novo na mesma tag em menos de 15 s não registra outra vez. */
    private static final long REPETIDO_EM = 15000;

    private final Handler relogio = new Handler(Looper.getMainLooper());
    private final Runnable fechar = this::finish;

    private LinearLayout cartao;
    private long registroId = -1;
    /** Ida ao banheiro registrada por uma tag de banheiro. */
    private long idaId = -1;
    private static final long FECHAR_IDA_EM = 10000;
    /** Escala de cor da urina: do quase transparente ao âmbar. */
    private static final int[] CORES = {0xFFF4F6EC, 0xFFF3ECA0, 0xFFEDD54E, 0xFFDDAA2A, 0xFFB97A16};
    private JSONObject local;
    private boolean repetido;

    private static final int AZUL = 0xFF0B6FB8;
    private static final int AZUL_CLARO = 0xFFE3F1FB;
    private static final int CINZA = 0xFF5B6B7A;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        getWindow().setGravity(Gravity.BOTTOM);
        getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE | WindowManager.LayoutParams.SOFT_INPUT_STATE_HIDDEN);
        processar(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        processar(intent);
    }

    @Override
    protected void onDestroy() {
        relogio.removeCallbacks(fechar);
        super.onDestroy();
    }

    @Override
    public boolean dispatchTouchEvent(MotionEvent ev) {
        // Mexeu no aviso: ele não fecha mais sozinho.
        relogio.removeCallbacks(fechar);
        return super.dispatchTouchEvent(ev);
    }

    // ------------------------------------------------------------------ leitura da tag

    private static long idDoLocal(Intent i) {
        Uri u = i.getData();
        if (u == null) {
            @SuppressWarnings("deprecation")
            Parcelable[] msgs = i.getParcelableArrayExtra(NfcAdapter.EXTRA_NDEF_MESSAGES);
            if (msgs != null && msgs.length > 0 && msgs[0] instanceof NdefMessage) {
                NdefMessage m = (NdefMessage) msgs[0];
                if (m.getRecords().length > 0) u = m.getRecords()[0].toUri();
            }
        }
        if (u == null || !u.toString().startsWith(Banco.URI_TAG)) return -1;
        try { return Long.parseLong(u.getLastPathSegment()); } catch (Exception e) { return -1; }
    }

    private void processar(Intent i) {
        relogio.removeCallbacks(fechar);
        registroId = -1;
        idaId = -1;
        repetido = false;
        local = null;
        Banco b = Banco.de(this);
        long id = idDoLocal(i);
        try {
            local = id > 0 ? b.local(id) : null;
        } catch (Exception e) {
            local = null;
        }
        if (local == null || !local.optBoolean("ativo")) {
            mensagem("Tag não cadastrada",
                "Esta tag é de um local que foi apagado ou não é do Minha Água. Grave-a de novo em Tags, dentro do app.", true);
            return;
        }
        if ("banheiro".equals(local.optString("tipo"))) {
            processarIda(b, id);
            return;
        }
        try {
            long recente = b.registroRecenteDaTag(id, REPETIDO_EM);
            if (recente > 0) {
                registroId = recente;
                repetido = true;
            } else {
                registroId = b.registrar(local.getInt("ml"), "agua", id, "", "tag", System.currentTimeMillis());
                Avisos.vibrar(this, 60);
            }
        } catch (Exception e) {
            mensagem("Não consegui registrar", e.getMessage() == null ? "Tente de novo." : e.getMessage(), true);
            return;
        }
        mostrarRegistro();
        relogio.postDelayed(fechar, FECHAR_EM);
    }

    // ------------------------------------------------------------------ telas do aviso

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private LinearLayout novoCartao() {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setPadding(dp(22), dp(20), dp(22), dp(18));
        GradientDrawable fundo = new GradientDrawable();
        fundo.setColor(Color.WHITE);
        fundo.setCornerRadius(dp(26));
        c.setBackground(fundo);
        LinearLayout moldura = new LinearLayout(this);
        moldura.setPadding(dp(10), 0, dp(10), dp(14));
        moldura.addView(c, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(moldura);
        cartao = c;
        return c;
    }

    private TextView texto(String s, int sp, int cor, boolean negrito) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(cor);
        if (negrito) t.setTypeface(Typeface.DEFAULT, Typeface.BOLD);
        return t;
    }

    private Button botao(String s, boolean principal, View.OnClickListener acao) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setTextSize(15);
        b.setTextColor(principal ? Color.WHITE : AZUL);
        GradientDrawable f = new GradientDrawable();
        f.setColor(principal ? AZUL : AZUL_CLARO);
        f.setCornerRadius(dp(22));
        b.setBackground(f);
        b.setMinHeight(dp(46));
        b.setPadding(dp(10), 0, dp(10), 0);
        b.setOnClickListener(acao);
        if (Build.VERSION.SDK_INT >= 21) b.setStateListAnimator(null);
        return b;
    }

    private LinearLayout linha() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        p.topMargin = dp(14);
        l.setLayoutParams(p);
        return l;
    }

    private void adicionar(LinearLayout l, View v, boolean ultimo) {
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1);
        if (!ultimo) p.rightMargin = dp(8);
        l.addView(v, p);
    }

    private void mensagem(String titulo, String msg, boolean abrirApp) {
        LinearLayout c = novoCartao();
        c.addView(texto(titulo, 20, 0xFF102A43, true));
        TextView t = texto(msg, 15, CINZA, false);
        t.setPadding(0, dp(6), 0, 0);
        c.addView(t);
        LinearLayout l = linha();
        if (abrirApp) adicionar(l, botao("Abrir o app", false, v -> {
            startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            finish();
        }), false);
        adicionar(l, botao("OK", true, v -> finish()), true);
        c.addView(l);
    }

    private void mostrarRegistro() {
        Banco b = Banco.de(this);
        JSONObject r;
        try { r = b.registro(registroId); } catch (Exception e) { r = null; }
        if (r == null) { finish(); return; }
        int ml = r.optInt("ml");
        int meta = b.metaAtual(), agua = b.aguaDeHoje();
        String hora = new SimpleDateFormat("HH:mm", Locale.US).format(new Date(r.optLong("quando")));

        LinearLayout c = novoCartao();
        c.addView(texto("💧 +" + ml + " ml", 26, AZUL, true));
        TextView sub = texto(local.optString("icone") + " " + local.optString("nome") + " · " + hora
            + (repetido ? " · já registrado agora há pouco" : ""), 15, CINZA, false);
        sub.setPadding(0, dp(2), 0, dp(12));
        c.addView(sub);

        int pct = meta > 0 ? Math.round(agua * 100f / meta) : 0;
        c.addView(texto((agua >= meta ? "✅ Meta cumprida! " : "Hoje: ") + Avisos.litros(agua) + " de " + Avisos.litros(meta) + " L (" + pct + "%)",
            16, 0xFF102A43, true));
        ProgressBar barra = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        barra.setMax(100);
        barra.setProgress(Math.min(100, pct));
        LinearLayout.LayoutParams pb = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(10));
        pb.topMargin = dp(6);
        c.addView(barra, pb);

        LinearLayout l = linha();
        adicionar(l, botao("Desfazer", false, v -> desfazer()), false);
        adicionar(l, botao("Mudar quantidade", false, v -> mostrarQuantidades(ml)), false);
        adicionar(l, botao("OK", true, v -> finish()), true);
        c.addView(l);

        // Foto ou vídeo como prova: abre o app direto na janela deste registro.
        LinearLayout l2 = linha();
        final long id = registroId;
        adicionar(l2, botao(r.optString("prova").isEmpty() ? "📷 Anexar foto ou vídeo" : "📷 Ver ou trocar a prova", false, v -> {
            startActivity(new Intent(this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP)
                .putExtra(MainActivity.EXTRA_REGISTRO, id));
            finish();
        }), true);
        c.addView(l2);
    }

    // ------------------------------------------------------------------ ida ao banheiro

    private void processarIda(Banco b, long localId) {
        try {
            long recente = b.idaRecenteDaTag(localId, REPETIDO_EM);
            if (recente > 0) {
                idaId = recente;
                repetido = true;
            } else {
                idaId = b.registrarIda(localId, "tag", System.currentTimeMillis());
                Avisos.vibrar(this, 60);
                aprenderLocal(localId);
            }
        } catch (Exception e) {
            mensagem("Não consegui registrar", e.getMessage() == null ? "Tente de novo." : e.getMessage(), true);
            return;
        }
        mostrarIda();
        // Durante o diário miccional o aviso fica aberto até você anotar o volume.
        if (!b.diarioAtivo()) relogio.postDelayed(fechar, FECHAR_IDA_EM);
    }

    /** Encostou na tag do banheiro: o app guarda onde ele fica (só com a localização permitida e precisa). */
    private void aprenderLocal(long localId) {
        final android.content.Context app = getApplicationContext();
        Localizacao.atualizar(app, l -> {
            if (l == null || l[2] > 100) return;
            try { Banco.de(app).localizarBanheiro(localId, l[0], l[1], true); } catch (Exception e) { }
        });
    }

    private void salvarIda(String chave, Object valor) {
        try {
            JSONObject o = new JSONObject();
            o.put("id", idaId);
            o.put(chave, valor);
            Banco.de(this).editarIda(o);
        } catch (Exception e) {
            Toast.makeText(this, e.getMessage() == null ? "Não consegui salvar." : e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private Button alternador(String texto, boolean ligado) {
        Button b = botao(texto, ligado, null);
        b.setTextSize(14);
        b.setMinHeight(dp(42));
        return b;
    }

    private void mostrarIda() {
        Banco b = Banco.de(this);
        JSONObject ida;
        try { ida = b.ida(idaId); } catch (Exception e) { ida = null; }
        if (ida == null) { finish(); return; }
        int[] n = b.idasDeHoje();
        boolean diario = b.diarioAtivo();
        String hora = new SimpleDateFormat("HH:mm", Locale.US).format(new Date(ida.optLong("quando")));

        LinearLayout c = novoCartao();
        c.addView(texto("🚽 Ida ao banheiro", 24, AZUL, true));
        TextView sub = texto(local.optString("icone") + " " + local.optString("nome") + " · " + hora
            + (ida.optBoolean("noturna") ? " · 🌙 noturna" : "") + (repetido ? " · já registrada agora há pouco" : ""), 15, CINZA, false);
        sub.setPadding(0, dp(2), 0, dp(6));
        c.addView(sub);
        c.addView(texto("Hoje: " + n[0] + (n[0] == 1 ? " ida" : " idas") + (n[1] > 0 ? " · " + n[1] + " à noite" : ""), 16, 0xFF102A43, true));
        if (diario) {
            TextView d = texto("📋 Diário miccional: anote o volume desta ida.", 15, 0xFFB5651D, true);
            d.setPadding(0, dp(6), 0, 0);
            c.addView(d);
        }

        // Sintomas: um toque liga, outro desliga.
        String[][] sintomas = {{"urgencia", "⚡ Urgência"}, {"jato", "💧 Jato fraco"}, {"ardor", "🔥 Ardor/dor"}, {"sangue", "🩸 Sangue"}};
        for (int linha = 0; linha < 2; linha++) {
            LinearLayout l = linha();
            for (int k = 0; k < 2; k++) {
                final String chave = sintomas[linha * 2 + k][0];
                final boolean ligado = ida.optBoolean(chave);
                Button bt = alternador(sintomas[linha * 2 + k][1], ligado);
                bt.setOnClickListener(v -> { salvarIda(chave, !ligado); mostrarIda(); });
                adicionar(l, bt, k == 1);
            }
            c.addView(l);
        }

        // Cor da urina (toque de novo na mesma cor para desmarcar).
        TextView rotuloCor = texto("Cor da urina", 14, CINZA, true);
        rotuloCor.setPadding(0, dp(12), 0, 0);
        c.addView(rotuloCor);
        LinearLayout cores = linha();
        ((LinearLayout.LayoutParams) cores.getLayoutParams()).topMargin = dp(6);
        final int corAtual = ida.optInt("cor");
        for (int i = 0; i < CORES.length; i++) {
            final int valor = i + 1;
            View bolinha = new View(this);
            GradientDrawable g = new GradientDrawable();
            g.setShape(GradientDrawable.OVAL);
            g.setColor(CORES[i]);
            g.setStroke(valor == corAtual ? dp(4) : dp(1), valor == corAtual ? AZUL : 0xFFB0BEC5);
            bolinha.setBackground(g);
            bolinha.setOnClickListener(v -> { salvarIda("cor", valor == corAtual ? 0 : valor); mostrarIda(); });
            LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, dp(40), 1);
            if (i < CORES.length - 1) p.rightMargin = dp(10);
            cores.addView(bolinha, p);
        }
        c.addView(cores);

        // Volumes mais anotados: um toque salva.
        java.util.List<Integer> freq = b.frequentesUrina(4);
        int[] padrao = {200, 250, 300, 350};
        for (int i = 0; freq.size() < 4 && i < padrao.length; i++) if (!freq.contains(padrao[i])) freq.add(padrao[i]);
        java.util.Collections.sort(freq);
        LinearLayout rapidos = linha();
        final int volAtual = ida.optInt("volume");
        for (int i = 0; i < freq.size(); i++) {
            final int ml = freq.get(i);
            Button bt = alternador(ml + " ml", ml == volAtual);
            bt.setOnClickListener(v -> {
                salvarIda("volume", ml == volAtual ? 0 : ml);
                mostrarIda();
            });
            adicionar(rapidos, bt, i == freq.size() - 1);
        }
        c.addView(rapidos);

        // Volume (ml)
        LinearLayout lv = linha();
        final EditText campo = new EditText(this);
        campo.setHint(diario ? "Outro volume (ml) — anote!" : "Outro volume (ml)");
        campo.setInputType(InputType.TYPE_CLASS_NUMBER);
        campo.setImeOptions(EditorInfo.IME_ACTION_DONE);
        campo.setTextSize(17);
        if (ida.optInt("volume") > 0) campo.setText(String.valueOf(ida.optInt("volume")));
        LinearLayout.LayoutParams pc = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 2);
        pc.rightMargin = dp(8);
        lv.addView(campo, pc);
        Button salvarVol = botao("Salvar", true, v -> {
            int ml;
            try { ml = Integer.parseInt(campo.getText().toString().trim()); } catch (Exception e) { campo.setError("Digite um número"); return; }
            if (ml < 1 || ml > 3000) { campo.setError("Entre 1 e 3000 ml"); return; }
            salvarIda("volume", ml);
            Toast.makeText(this, "Volume salvo: " + ml + " ml", Toast.LENGTH_SHORT).show();
            mostrarIda();
        });
        lv.addView(salvarVol, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        c.addView(lv);
        campo.setOnEditorActionListener((v, a, e) -> { salvarVol.performClick(); return true; });

        LinearLayout fim = linha();
        adicionar(fim, botao("Desfazer", false, v -> desfazerIda()), false);
        adicionar(fim, botao("OK", true, v -> finish()), true);
        c.addView(fim);
    }

    private void desfazerIda() {
        try { Banco.de(this).apagarIda(idaId); } catch (Exception e) { }
        idaId = -1;
        mensagem("Registro desfeito", "Esta ida ao banheiro não foi anotada.", false);
        relogio.postDelayed(fechar, 1500);
    }

    private void desfazer() {
        try { Banco.de(this).apagar(registroId); } catch (Exception e) { }
        registroId = -1;
        mensagem("Registro desfeito", "Nada foi anotado desta vez.", false);
        relogio.postDelayed(fechar, 1500);
    }

    /** Frações da quantidade padrão do local (¼, ½, ¾, inteira) ou outro valor digitado. */
    private void mostrarQuantidades(int atual) {
        int padrao = local.optInt("ml", atual);
        LinearLayout c = novoCartao();
        c.addView(texto("Quanto você bebeu?", 20, 0xFF102A43, true));
        TextView sub = texto(local.optString("icone") + " " + local.optString("nome") + " · padrão " + padrao + " ml", 15, CINZA, false);
        sub.setPadding(0, dp(2), 0, 0);
        c.addView(sub);

        String[] nomes = {"¼", "½", "¾", "Inteira"};
        float[] fr = {0.25f, 0.5f, 0.75f, 1f};
        LinearLayout l = linha();
        for (int i = 0; i < 4; i++) {
            final int ml = Math.max(1, Math.round(padrao * fr[i]));
            adicionar(l, botao(nomes[i] + "\n" + ml + " ml", ml == atual, v -> trocar(ml)), i == 3);
        }
        c.addView(l);

        LinearLayout l2 = linha();
        final EditText campo = new EditText(this);
        campo.setHint("Outro valor (ml)");
        campo.setInputType(InputType.TYPE_CLASS_NUMBER);
        campo.setImeOptions(EditorInfo.IME_ACTION_DONE);
        campo.setTextSize(17);
        LinearLayout.LayoutParams pc = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 2);
        pc.rightMargin = dp(8);
        l2.addView(campo, pc);
        Button salvar = botao("Salvar", true, v -> {
            try {
                trocar(Integer.parseInt(campo.getText().toString().trim()));
            } catch (Exception e) {
                campo.setError("Digite um número");
            }
        });
        l2.addView(salvar, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        c.addView(l2);
        campo.setOnEditorActionListener((v, a, e) -> { salvar.performClick(); return true; });
    }

    private void trocar(int ml) {
        if (ml < 1 || ml > Banco.ML_MAXIMO) {
            mensagem("Quantidade inválida", "Use um valor entre 1 e " + Banco.ML_MAXIMO + " ml.", false);
            relogio.postDelayed(this::mostrarRegistro, 1800);
            return;
        }
        try { Banco.de(this).alterarMl(registroId, ml); } catch (Exception e) { }
        mostrarRegistro();
        relogio.postDelayed(fechar, FECHAR_EM);
    }
}
