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
