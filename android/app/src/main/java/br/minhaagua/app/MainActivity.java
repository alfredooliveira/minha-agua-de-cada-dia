package br.minhaagua.app;

import android.app.Activity;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.graphics.Color;
import android.net.Uri;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.TagLostException;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * App "Minha Água De Cada Dia". A interface fica em assets/index.html; os dados ficam
 * no banco do celular (Banco). Versões novas são compiladas pelo GitHub (Releases)
 * e instaladas por cima, sem apagar os dados, pelo aviso "Versão nova" da tela inicial.
 */
public class MainActivity extends Activity {

    private static final int PEDIDO_ABRIR_COPIA = 2;
    private static final int PEDIDO_NOTIFICACOES = 10;

    private WebView web;
    private volatile long gravandoLocal = -1;
    private volatile String copiaPendente;
    private final ExecutorService rede = Executors.newSingleThreadExecutor();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        escutarInstalacao();
        getWindow().setStatusBarColor(Color.parseColor("#0B6FB8"));
        Avisos.criarCanais(this);
        Acoes.agendar(this);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                String u = r.getUrl().toString();
                if (u.startsWith("file:")) return false;
                abrirUrl(u);
                return true;
            }

            @Override
            public void onPageFinished(WebView v, String url) {
                abrirTelaPedida(getIntent());
            }
        });
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Ponte(), "Android");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");

        pedirNotificacoesNaPrimeiraVez();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        abrirTelaPedida(intent);
    }

    private void abrirTelaPedida(Intent i) {
        String tela = i == null ? null : i.getStringExtra(Avisos.EXTRA_ABRIR);
        if (tela == null) return;
        i.removeExtra(Avisos.EXTRA_ABRIR);
        chamarJs("__abrir", tela);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (gravandoLocal > 0) ligarLeitorNfc();
        chamarJs("__atualizarTela");
    }

    @Override
    protected void onPause() {
        desligarLeitorNfc();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        try { if (receptorInstalacao != null) unregisterReceiver(receptorInstalacao); } catch (Exception e) { }
        super.onDestroy();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        // A tela fecha janelas abertas ou volta para "Hoje"; se não tiver o que fazer, sai do app.
        web.evaluateJavascript("window.__voltar ? window.__voltar() : false", r -> {
            if (!"true".equals(r)) MainActivity.super.onBackPressed();
        });
    }

    // ---------------------------------------------- utilidades

    private void chamarJs(String funcao, Object... args) {
        StringBuilder b = new StringBuilder("window.").append(funcao).append(" && window.").append(funcao).append("(");
        for (int i = 0; i < args.length; i++) {
            if (i > 0) b.append(",");
            Object a = args[i];
            if (a == null) b.append("null");
            else if (a instanceof String) b.append(JSONObject.quote((String) a));
            else b.append(a.toString());
        }
        b.append(")");
        final String js = b.toString();
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    private void abrirUrl(String url) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception e) {
            chamarJs("__aviso", "Não consegui abrir o link.");
        }
    }

    private String repositorio() {
        try (InputStream in = getAssets().open("repositorio.txt")) {
            return new String(lerTudo(in), StandardCharsets.UTF_8).trim();
        } catch (Exception e) {
            return "";
        }
    }

    private static byte[] lerTudo(InputStream in) throws Exception {
        ByteArrayOutputStream b = new ByteArrayOutputStream();
        byte[] buf = new byte[65536];
        int n;
        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
        return b.toByteArray();
    }

    private static byte[] baixar(String url, boolean json) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(20000);
        c.setReadTimeout(60000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "MinhaAgua-app");
        if (json) c.setRequestProperty("Accept", "application/vnd.github+json");
        int cod = c.getResponseCode();
        // O GitHub manda o arquivo por outro endereço; segue manualmente se precisar.
        if (cod == 301 || cod == 302 || cod == 303 || cod == 307 || cod == 308) {
            String destino = c.getHeaderField("Location");
            c.disconnect();
            return baixar(destino, json);
        }
        if (cod != 200) throw new Exception("O GitHub respondeu " + cod + ".");
        try (InputStream in = c.getInputStream()) { return lerTudo(in); }
        finally { c.disconnect(); }
    }

    @SuppressWarnings("deprecation")
    private int codigoVersao() {
        try {
            return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    private static String erro(Exception e) {
        JSONObject o = new JSONObject();
        try { o.put("erro", e.getMessage() == null ? "Algo deu errado." : e.getMessage()); } catch (Exception x) { }
        return o.toString();
    }

    private static String ok(Object id) {
        JSONObject o = new JSONObject();
        try { o.put("ok", true); if (id != null) o.put("id", id); } catch (Exception x) { }
        return o.toString();
    }

    // ---------------------------------------------- notificações e bateria

    private void pedirNotificacoesNaPrimeiraVez() {
        if (Build.VERSION.SDK_INT < 33) return;
        Banco b = Banco.de(this);
        if (!b.aj("pediu_notificacoes").isEmpty()) return;
        b.defAj("pediu_notificacoes", "1");
        if (checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, PEDIDO_NOTIFICACOES);
        }
    }

    @Override
    public void onRequestPermissionsResult(int pedido, String[] permissoes, int[] resultados) {
        super.onRequestPermissionsResult(pedido, permissoes, resultados);
        chamarJs("__atualizarTela");
    }

    private boolean notificacoesLigadas() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        return nm != null && nm.areNotificationsEnabled();
    }

    private boolean bateriaLiberada() {
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
    }

    // ---------------------------------------------- NFC: gravar uma tag

    private void ligarLeitorNfc() {
        NfcAdapter a = NfcAdapter.getDefaultAdapter(this);
        if (a == null) return;
        try {
            a.enableReaderMode(this, this::gravarTag,
                NfcAdapter.FLAG_READER_NFC_A | NfcAdapter.FLAG_READER_NFC_B | NfcAdapter.FLAG_READER_NFC_F | NfcAdapter.FLAG_READER_NFC_V,
                null);
        } catch (Exception e) {
            chamarJs("__tagGravada", false, "Não consegui ligar o NFC: " + e.getMessage(), true);
        }
    }

    private void desligarLeitorNfc() {
        NfcAdapter a = NfcAdapter.getDefaultAdapter(this);
        if (a == null) return;
        try { a.disableReaderMode(this); } catch (Exception e) { }
    }

    /** Grava na tag o endereço do local (minhaagua://local/N) e o nome do app, para o Android abri-lo sozinho. */
    private void gravarTag(Tag tag) {
        long id = gravandoLocal;
        if (id <= 0) return;
        NdefMessage msg = new NdefMessage(new NdefRecord[]{
            NdefRecord.createUri(Banco.URI_TAG + id),
            NdefRecord.createApplicationRecord(getPackageName())
        });
        int tamanho = msg.toByteArray().length;
        try {
            Ndef ndef = Ndef.get(tag);
            if (ndef != null) {
                ndef.connect();
                try {
                    if (!ndef.isWritable()) throw new Exception("Esta tag está travada contra gravação.");
                    if (ndef.getMaxSize() < tamanho) throw new Exception("Esta tag é pequena demais.");
                    ndef.writeNdefMessage(msg);
                } finally {
                    try { ndef.close(); } catch (Exception e) { }
                }
            } else {
                NdefFormatable f = NdefFormatable.get(tag);
                if (f == null) throw new Exception("Esta tag não é compatível. Use NTAG213, NTAG215 ou NTAG216.");
                f.connect();
                try {
                    f.format(msg);
                } finally {
                    try { f.close(); } catch (Exception e) { }
                }
            }
            gravandoLocal = -1;
            Banco b = Banco.de(this);
            b.marcarTagGravada(id);
            Avisos.vibrar(this, 120);
            runOnUiThread(this::desligarLeitorNfc);
            JSONObject local = b.local(id);
            chamarJs("__tagGravada", true, local == null ? "" : local.optString("nome"), false);
        } catch (TagLostException e) {
            chamarJs("__tagGravada", false, "A tag se afastou antes de terminar. Encoste de novo e segure parado por 2 segundos.", true);
        } catch (Exception e) {
            String m = e.getMessage();
            chamarJs("__tagGravada", false, m == null || m.isEmpty() ? "Não consegui gravar. Encoste de novo e segure parado." : m, true);
        }
    }

    // ---------------------------------------------- cópia de segurança

    private void salvarCopiaNoDrive() throws Exception {
        String json = Banco.de(this).exportar();
        File pasta = new File(getCacheDir(), ArquivoProvider.PASTA);
        if (!pasta.isDirectory() && !pasta.mkdirs()) throw new Exception("Não consegui preparar o arquivo.");
        File[] antigos = pasta.listFiles();
        if (antigos != null) for (File f : antigos) f.delete();
        String nome = "MinhaAgua-copia-" + Banco.hoje() + ".json";
        File arq = new File(pasta, nome);
        try (FileOutputStream o = new FileOutputStream(arq)) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
        // Uma cópia extra fica guardada dentro do app também.
        try (FileOutputStream o = new FileOutputStream(new File(getFilesDir(), "ultima-copia.json"))) {
            o.write(json.getBytes(StandardCharsets.UTF_8));
        }

        Uri uri = new Uri.Builder().scheme("content").authority(ArquivoProvider.AUTORIDADE).appendPath(nome).build();
        Intent s = new Intent(Intent.ACTION_SEND)
            .setType("application/json")
            .putExtra(Intent.EXTRA_STREAM, uri)
            .putExtra(Intent.EXTRA_TITLE, nome)
            .putExtra(Intent.EXTRA_SUBJECT, nome)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        s.setClipData(ClipData.newRawUri(nome, uri));
        runOnUiThread(() -> {
            try {
                startActivity(new Intent(s).setPackage("com.google.android.apps.docs"));
            } catch (ActivityNotFoundException e) {
                startActivity(Intent.createChooser(s, "Salvar a cópia em"));
            }
        });
        Banco.de(this).defAj("ultimo_backup", String.valueOf(System.currentTimeMillis()));
        Avisos.cancelar(this, Avisos.ID_COPIA);
    }

    @Override
    protected void onActivityResult(int pedido, int resultado, Intent dados) {
        super.onActivityResult(pedido, resultado, dados);
        if (pedido != PEDIDO_ABRIR_COPIA || resultado != RESULT_OK || dados == null || dados.getData() == null) return;
        Uri uri = dados.getData();
        rede.execute(() -> {
            try (InputStream in = getContentResolver().openInputStream(uri)) {
                if (in == null) throw new Exception("Não consegui abrir o arquivo.");
                String texto = new String(lerTudo(in), StandardCharsets.UTF_8);
                JSONObject resumo = Banco.resumoCopia(texto);
                copiaPendente = texto;
                chamarJs("__copiaAberta", resumo.toString(), null);
            } catch (Exception e) {
                copiaPendente = null;
                chamarJs("__copiaAberta", null, e.getMessage() == null ? "Não consegui ler o arquivo." : e.getMessage());
            }
        });
    }

    // ---------------------------------------------- ponte entre a tela (JavaScript) e o Android

    private class Ponte {

        @JavascriptInterface
        public String estado() {
            try {
                JSONObject o = Banco.de(MainActivity.this).estado();
                NfcAdapter a = NfcAdapter.getDefaultAdapter(MainActivity.this);
                JSONObject sis = new JSONObject();
                sis.put("nfc", a != null);
                sis.put("nfcLigado", a != null && a.isEnabled());
                sis.put("notificacoes", notificacoesLigadas());
                sis.put("bateria", bateriaLiberada());
                sis.put("versao", versao());
                o.put("sistema", sis);
                return o.toString();
            } catch (Exception e) {
                return erro(e);
            }
        }

        @JavascriptInterface
        public String periodo(String ini, String fim) {
            try { return Banco.de(MainActivity.this).periodo(ini, fim).toString(); } catch (Exception e) { return erro(e); }
        }

        /** {ml, bebida, local, motivo, quando?} */
        @JavascriptInterface
        public String registrar(String json) {
            try {
                JSONObject o = new JSONObject(json);
                long quando = o.optLong("quando", 0);
                long agora = System.currentTimeMillis();
                if (quando <= 0) quando = agora;
                if (quando > agora + 60000) throw new IllegalArgumentException("O horário não pode ficar no futuro.");
                long id = Banco.de(MainActivity.this).registrar(o.getInt("ml"), o.optString("bebida", "agua"),
                    o.optLong("local", 0), o.optString("motivo", ""), "app", quando);
                return ok(id);
            } catch (Exception e) {
                return erro(e);
            }
        }

        @JavascriptInterface
        public String editarRegistro(String json) {
            try { Banco.de(MainActivity.this).editar(new JSONObject(json)); return ok(null); } catch (Exception e) { return erro(e); }
        }

        @JavascriptInterface
        public String apagarRegistro(String id) {
            try { Banco.de(MainActivity.this).apagar(Long.parseLong(id)); return ok(null); } catch (Exception e) { return erro(e); }
        }

        @JavascriptInterface
        public String salvarLocal(String json) {
            try { return ok(Banco.de(MainActivity.this).salvarLocal(new JSONObject(json))); } catch (Exception e) { return erro(e); }
        }

        @JavascriptInterface
        public String apagarLocal(String id) {
            try { Banco.de(MainActivity.this).apagarLocal(Long.parseLong(id)); return ok(null); } catch (Exception e) { return erro(e); }
        }

        @JavascriptInterface
        public String salvarBebida(String json) {
            try { return ok(Banco.de(MainActivity.this).salvarBebida(new JSONObject(json))); } catch (Exception e) { return erro(e); }
        }

        @JavascriptInterface
        public String apagarBebida(String codigo) {
            try { Banco.de(MainActivity.this).apagarBebida(codigo); return ok(null); } catch (Exception e) { return erro(e); }
        }

        @JavascriptInterface
        public String salvarAjustes(String json) {
            try {
                String problema = Banco.de(MainActivity.this).salvarAjustes(new JSONObject(json));
                if (problema != null) throw new IllegalArgumentException(problema);
                Avisos.dadosMudaram(MainActivity.this);
                return ok(null);
            } catch (Exception e) {
                return erro(e);
            }
        }

        @JavascriptInterface
        public void vibrar(int ms) {
            Avisos.vibrar(MainActivity.this, Math.max(10, Math.min(ms, 300)));
        }

        // ---- NFC
        @JavascriptInterface
        public void gravarTag(String id) {
            NfcAdapter a = NfcAdapter.getDefaultAdapter(MainActivity.this);
            if (a == null) { chamarJs("__tagGravada", false, "Este celular não tem NFC.", false); return; }
            if (!a.isEnabled()) { chamarJs("__tagGravada", false, "O NFC está desligado. Ligue em Ajustes do celular › Conexões › NFC.", false); return; }
            try { gravandoLocal = Long.parseLong(id); } catch (Exception e) { return; }
            runOnUiThread(MainActivity.this::ligarLeitorNfc);
        }

        @JavascriptInterface
        public void cancelarGravacao() {
            gravandoLocal = -1;
            runOnUiThread(MainActivity.this::desligarLeitorNfc);
        }

        @JavascriptInterface
        public void abrirAjustesNfc() {
            runOnUiThread(() -> {
                try { startActivity(new Intent(Settings.ACTION_NFC_SETTINGS)); }
                catch (Exception e) { startActivity(new Intent(Settings.ACTION_WIRELESS_SETTINGS)); }
            });
        }

        // ---- permissões
        @JavascriptInterface
        public void pedirNotificacoes() {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33 && shouldShowRequestPermissionRationale("android.permission.POST_NOTIFICATIONS")) {
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, PEDIDO_NOTIFICACOES);
                    return;
                }
                try {
                    Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName());
                    startActivity(i);
                } catch (Exception e) {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
                }
            });
        }

        @JavascriptInterface
        public void pedirBateria() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getPackageName())));
                } catch (Exception e) {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName())));
                }
            });
        }

        // ---- cópia de segurança
        @JavascriptInterface
        public String salvarCopia() {
            try { salvarCopiaNoDrive(); return ok(null); } catch (Exception e) { return erro(e); }
        }

        @JavascriptInterface
        public void escolherCopia() {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                startActivityForResult(i, PEDIDO_ABRIR_COPIA);
            });
        }

        @JavascriptInterface
        public String restaurarCopia() {
            String c = copiaPendente;
            if (c == null) return erro(new Exception("Escolha o arquivo da cópia primeiro."));
            try {
                // Antes de trocar, guarda os dados atuais dentro do app, por segurança.
                String atual = Banco.de(MainActivity.this).exportar();
                try (FileOutputStream o = new FileOutputStream(new File(getFilesDir(), "antes-de-restaurar.json"))) {
                    o.write(atual.getBytes(StandardCharsets.UTF_8));
                }
                Banco.de(MainActivity.this).importar(c);
                copiaPendente = null;
                return ok(null);
            } catch (Exception e) {
                return erro(e);
            }
        }

        // ---- versão e atualização pelo GitHub
        @JavascriptInterface
        public String versao() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (Exception e) {
                return "?";
            }
        }

        @JavascriptInterface
        public int codigoVersao() {
            return MainActivity.this.codigoVersao();
        }

        /** Consulta a última versão publicada no GitHub. Resposta em window.__versaoGithub(json) ou (null, erro). */
        @JavascriptInterface
        public void verificarAtualizacao() {
            rede.execute(() -> {
                try {
                    String repo = repositorio();
                    String txt = new String(baixar("https://api.github.com/repos/" + repo + "/releases/latest", true), StandardCharsets.UTF_8);
                    JSONObject r = new JSONObject(txt);
                    JSONObject saida = new JSONObject();
                    String tag = r.optString("tag_name", "");
                    saida.put("versao", tag.startsWith("v") ? tag.substring(1) : tag);
                    saida.put("pagina", r.optString("html_url", ""));
                    saida.put("notas", r.optString("body", ""));
                    JSONArray assets = r.optJSONArray("assets");
                    if (assets != null) for (int i = 0; i < assets.length(); i++) {
                        JSONObject a = assets.getJSONObject(i);
                        if (a.optString("name").endsWith(".apk")) {
                            saida.put("apk", a.optString("browser_download_url"));
                            saida.put("tamanho", a.optLong("size"));
                        }
                    }
                    chamarJs("__versaoGithub", saida.toString(), null);
                } catch (Exception e) {
                    chamarJs("__versaoGithub", null, e.getMessage() == null ? "Sem internet." : e.getMessage());
                }
            });
        }

        /** Baixa o APK do GitHub e abre o instalador do Android. Resposta em window.__atualizacao(ok, msg). */
        @JavascriptInterface
        public void atualizarApp(final String urlApk) {
            rede.execute(() -> {
                try {
                    if (urlApk == null || !urlApk.startsWith("https://github.com/")) throw new Exception("Endereço da versão nova inválido.");
                    byte[] apk = baixar(urlApk, false);
                    if (apk.length < 10000) throw new Exception("Arquivo do app incompleto.");
                    File destino = new File(getCacheDir(), "atualizacao.apk");
                    try (FileOutputStream o = new FileOutputStream(destino)) { o.write(apk); }
                    boolean valido = mesmaAssinaturaEMaisNova(destino);
                    destino.delete();
                    if (!valido) throw new Exception("O arquivo baixado não é uma versão nova e autêntica do Minha Água. Não instalei.");
                    instalarPorSessao(apk);
                    chamarJs("__atualizacao", true, "");
                } catch (Exception e) {
                    chamarJs("__atualizacao", false, e.getMessage() == null ? "Não consegui baixar a versão nova." : e.getMessage());
                }
            });
        }

        @JavascriptInterface
        public void abrirLink(final String url) {
            runOnUiThread(() -> abrirUrl(url));
        }
    }

    // ---------------------------------------------- instalação pelo PackageInstaller
    private static final String ACAO_INSTALOU = "br.minhaagua.app.INSTALOU";
    private BroadcastReceiver receptorInstalacao;

    private void instalarPorSessao(byte[] apk) throws Exception {
        PackageInstaller pi = getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(getPackageName());
        params.setSize(apk.length);
        int idSessao = pi.createSession(params);
        try (PackageInstaller.Session sessao = pi.openSession(idSessao)) {
            try (OutputStream out = sessao.openWrite("minhaagua.apk", 0, apk.length)) {
                out.write(apk);
                sessao.fsync(out);
            }
            Intent aviso = new Intent(ACAO_INSTALOU).setPackage(getPackageName());
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            PendingIntent pend = PendingIntent.getBroadcast(this, idSessao, aviso, flags);
            sessao.commit(pend.getIntentSender());
        }
    }

    private void escutarInstalacao() {
        receptorInstalacao = new BroadcastReceiver() {
            @Override
            public void onReceive(Context ctx, Intent intent) {
                int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
                if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    @SuppressWarnings("deprecation")
                    Intent confirmar = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                    if (confirmar != null) {
                        confirmar.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        try { startActivity(confirmar); } catch (Exception e) { chamarJs("__atualizacao", false, "Não consegui abrir a confirmação."); }
                    }
                } else if (status != PackageInstaller.STATUS_SUCCESS) {
                    String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                    chamarJs("__atualizacao", false, status == PackageInstaller.STATUS_FAILURE_ABORTED
                        ? "Atualização cancelada."
                        : "A instalação não foi feita (código " + status + (msg != null ? ": " + msg : "") + ").");
                }
            }
        };
        IntentFilter f = new IntentFilter(ACAO_INSTALOU);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(receptorInstalacao, f, Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(receptorInstalacao, f);
    }

    /** Só instala se o arquivo for do mesmo app, assinado com a mesma chave e com versão maior que a instalada. */
    @SuppressWarnings("deprecation")
    private boolean mesmaAssinaturaEMaisNova(File apk) {
        try {
            PackageManager pm = getPackageManager();
            int flag = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
            PackageInfo novo = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flag);
            PackageInfo atual = pm.getPackageInfo(getPackageName(), flag);
            if (novo == null || !getPackageName().equals(novo.packageName)) return false;
            if (novo.versionCode <= atual.versionCode) return false;
            Signature[] a = assinaturas(novo), b = assinaturas(atual);
            if (a == null || b == null || a.length == 0 || a.length != b.length) return false;
            for (int i = 0; i < a.length; i++) if (!a[i].equals(b[i])) return false;
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @SuppressWarnings("deprecation")
    private static Signature[] assinaturas(PackageInfo p) {
        if (Build.VERSION.SDK_INT >= 28) {
            if (p.signingInfo == null) return null;
            return p.signingInfo.hasMultipleSigners() ? p.signingInfo.getApkContentsSigners() : p.signingInfo.getSigningCertificateHistory();
        }
        return p.signatures;
    }
}
