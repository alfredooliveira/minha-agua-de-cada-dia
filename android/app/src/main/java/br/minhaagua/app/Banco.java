package br.minhaagua.app;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Todos os dados do app, guardados só neste celular (SQLite).
 * Usado pela tela (MainActivity), pelas tags (TagActivity), pelo widget e pelos lembretes.
 */
public final class Banco extends SQLiteOpenHelper {

    public static final String URI_TAG = "minhaagua://local/";
    public static final int ML_MAXIMO = 5000;

    private static Banco unico;
    private final Context ctx;

    public static synchronized Banco de(Context c) {
        if (unico == null) unico = new Banco(c.getApplicationContext());
        return unico;
    }

    private Banco(Context c) {
        super(c, "minhaagua.db", null, 4);
        ctx = c;
    }

    // ------------------------------------------------------------------ criação

    @Override
    public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE registros (id INTEGER PRIMARY KEY AUTOINCREMENT, quando INTEGER NOT NULL, ml INTEGER NOT NULL, "
            + "bebida TEXT NOT NULL DEFAULT 'agua', local_id INTEGER, motivo TEXT NOT NULL DEFAULT '', origem TEXT NOT NULL DEFAULT 'app', "
            + "prova TEXT NOT NULL DEFAULT '', prova_tipo TEXT NOT NULL DEFAULT '', prova_origem TEXT NOT NULL DEFAULT '')");
        db.execSQL("CREATE INDEX registros_quando ON registros(quando)");
        db.execSQL("CREATE TABLE locais (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, ml INTEGER NOT NULL, "
            + "icone TEXT NOT NULL DEFAULT '💧', ativo INTEGER NOT NULL DEFAULT 1, tag_gravada INTEGER NOT NULL DEFAULT 0, ordem INTEGER NOT NULL DEFAULT 0)");
        db.execSQL("CREATE TABLE bebidas (codigo TEXT PRIMARY KEY, nome TEXT NOT NULL, icone TEXT NOT NULL, conta_meta INTEGER NOT NULL, "
            + "ml INTEGER NOT NULL, ativo INTEGER NOT NULL DEFAULT 1, ordem INTEGER NOT NULL DEFAULT 0)");
        db.execSQL("CREATE TABLE ajustes (chave TEXT PRIMARY KEY, valor TEXT NOT NULL)");
        db.execSQL("CREATE TABLE metas_dia (dia TEXT PRIMARY KEY, meta INTEGER NOT NULL)");

        String[][] locais = {
            {"Geladeira", "250", "🧊"},
            {"Dispensador de água", "250", "🚰"},
            {"Trabalho", "500", "💼"},
            {"Garrafa de deslocamento", "1000", "🎒"},
        };
        for (int i = 0; i < locais.length; i++) {
            ContentValues v = new ContentValues();
            v.put("nome", locais[i][0]);
            v.put("ml", Integer.parseInt(locais[i][1]));
            v.put("icone", locais[i][2]);
            v.put("ordem", i + 1);
            db.insert("locais", null, v);
        }

        // codigo, nome, ícone, conta na meta, ml padrão
        Object[][] bebidas = {
            {"agua", "Água", "💧", 1, 250},
            {"agua_saborizada", "Água saborizada", "🍋", 1, 300},
            {"cafe", "Café", "☕", 0, 100},
            {"cha", "Chá", "🍵", 0, 200},
            {"suco", "Suco", "🧃", 0, 300},
            {"leite", "Leite", "🥛", 0, 200},
            {"refrigerante", "Refrigerante", "🥤", 0, 350},
            {"isotonico", "Isotônico", "⚡", 0, 500},
            {"agua_coco", "Água de coco", "🥥", 0, 300},
            {"cerveja", "Cerveja", "🍺", 0, 350},
            {"vinho", "Vinho", "🍷", 0, 150},
            {"outra", "Outra", "🍶", 0, 200},
        };
        for (int i = 0; i < bebidas.length; i++) {
            ContentValues v = new ContentValues();
            v.put("codigo", (String) bebidas[i][0]);
            v.put("nome", (String) bebidas[i][1]);
            v.put("icone", (String) bebidas[i][2]);
            v.put("conta_meta", (Integer) bebidas[i][3]);
            v.put("ml", (Integer) bebidas[i][4]);
            v.put("ordem", i + 1);
            db.insert("bebidas", null, v);
        }
        atualizarPara3(db);
        atualizarPara4(db);
    }

    /** Versão 4: onde fica cada banheiro (para escolher o banheiro pela localização). */
    private static void atualizarPara4(SQLiteDatabase db) {
        db.execSQL("ALTER TABLE locais ADD COLUMN lat REAL");
        db.execSQL("ALTER TABLE locais ADD COLUMN lng REAL");
    }

    /** Versão 3: idas ao banheiro, crises do cálculo e locais do tipo "banheiro". */
    private static void atualizarPara3(SQLiteDatabase db) {
        db.execSQL("ALTER TABLE locais ADD COLUMN tipo TEXT NOT NULL DEFAULT 'agua'");
        db.execSQL("CREATE TABLE idas (id INTEGER PRIMARY KEY AUTOINCREMENT, quando INTEGER NOT NULL, local_id INTEGER, "
            + "urgencia INTEGER NOT NULL DEFAULT 0, jato INTEGER NOT NULL DEFAULT 0, ardor INTEGER NOT NULL DEFAULT 0, sangue INTEGER NOT NULL DEFAULT 0, "
            + "cor INTEGER NOT NULL DEFAULT 0, volume INTEGER NOT NULL DEFAULT 0, nota TEXT NOT NULL DEFAULT '', origem TEXT NOT NULL DEFAULT 'app')");
        db.execSQL("CREATE INDEX idas_quando ON idas(quando)");
        db.execSQL("CREATE TABLE crises (id INTEGER PRIMARY KEY AUTOINCREMENT, quando INTEGER NOT NULL, tipo TEXT NOT NULL, "
            + "dor INTEGER NOT NULL DEFAULT -1, nota TEXT NOT NULL DEFAULT '', "
            + "prova TEXT NOT NULL DEFAULT '', prova_tipo TEXT NOT NULL DEFAULT '', prova_origem TEXT NOT NULL DEFAULT '')");
        db.execSQL("CREATE INDEX crises_quando ON crises(quando)");
        semearBanheiros(db);
    }

    /** Cria "Banheiro de casa" e "Banheiro do trabalho" se ainda não houver nenhum banheiro. */
    private static void semearBanheiros(SQLiteDatabase db) {
        try (Cursor c = db.rawQuery("SELECT 1 FROM locais WHERE tipo='banheiro'", null)) {
            if (c.moveToFirst()) return;
        }
        int ordem;
        try (Cursor c = db.rawQuery("SELECT COALESCE(MAX(ordem),0)+1 FROM locais", null)) {
            ordem = c.moveToFirst() ? c.getInt(0) : 1;
        }
        String[][] banheiros = {{"Banheiro de casa", "🚽"}, {"Banheiro do trabalho", "🏢"}};
        for (String[] x : banheiros) {
            ContentValues v = new ContentValues();
            v.put("nome", x[0]);
            v.put("ml", 0);
            v.put("icone", x[1]);
            v.put("tipo", "banheiro");
            v.put("ordem", ordem++);
            db.insert("locais", null, v);
        }
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int antiga, int nova) {
        // Versão 2: foto ou vídeo como prova do registro.
        if (antiga < 2) {
            db.execSQL("ALTER TABLE registros ADD COLUMN prova TEXT NOT NULL DEFAULT ''");
            db.execSQL("ALTER TABLE registros ADD COLUMN prova_tipo TEXT NOT NULL DEFAULT ''");
            db.execSQL("ALTER TABLE registros ADD COLUMN prova_origem TEXT NOT NULL DEFAULT ''");
        }
        if (antiga < 3) atualizarPara3(db);
        if (antiga < 4) atualizarPara4(db);
    }

    // ------------------------------------------------------------------ ajustes

    /** Ajustes que a pessoa pode mudar na tela, com o valor de fábrica. */
    private static final Map<String, String> PADRAO = new LinkedHashMap<>();
    static {
        PADRAO.put("peso", "80");
        PADRAO.put("nascimento", "1972-02-19");
        PADRAO.put("meta_manual", "0");
        PADRAO.put("acordar", "05:00");
        PADRAO.put("dormir", "22:00");
        PADRAO.put("meta_ate", "20:00");
        PADRAO.put("lembretes", "1");
        PADRAO.put("copo_lembrete", "250");
        PADRAO.put("botoes_app", "200,500");
        PADRAO.put("botoes_widget", "250,500");
        PADRAO.put("ultimo_backup", "0");
        PADRAO.put("nome", "");
        PADRAO.put("orientacao_medico", "");
    }

    public String aj(String chave) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT valor FROM ajustes WHERE chave=?", new String[]{chave})) {
            if (c.moveToFirst()) return c.getString(0);
        }
        String p = PADRAO.get(chave);
        return p == null ? "" : p;
    }

    public int ajInt(String chave) {
        try { return Integer.parseInt(aj(chave).trim()); } catch (Exception e) { return 0; }
    }

    public long ajLong(String chave) {
        try { return Long.parseLong(aj(chave).trim()); } catch (Exception e) { return 0; }
    }

    public void defAj(String chave, String valor) {
        ContentValues v = new ContentValues();
        v.put("chave", chave);
        v.put("valor", valor);
        getWritableDatabase().insertWithOnConflict("ajustes", null, v, SQLiteDatabase.CONFLICT_REPLACE);
    }

    public JSONObject ajustesJson() throws Exception {
        JSONObject o = new JSONObject();
        for (String k : PADRAO.keySet()) o.put(k, aj(k));
        return o;
    }

    /** Confere e grava os ajustes vindos da tela. Devolve null se deu certo, ou a mensagem do problema. */
    public String salvarAjustes(JSONObject novos) throws Exception {
        Map<String, String> v = new HashMap<>();
        for (String k : PADRAO.keySet()) v.put(k, novos.has(k) ? novos.getString(k).trim() : aj(k));

        int peso = inteiro(v.get("peso"));
        if (peso < 20 || peso > 300) return "Peso deve ficar entre 20 e 300 kg.";
        if (dataValida(v.get("nascimento")) == null) return "Data de nascimento inválida.";
        int manual = inteiro(v.get("meta_manual"));
        if (manual != 0 && (manual < 500 || manual > 8000)) return "A meta manual deve ficar entre 500 e 8000 ml (ou 0 para usar a calculada).";
        int acordar = minutos(v.get("acordar")), dormir = minutos(v.get("dormir")), ate = minutos(v.get("meta_ate"));
        if (acordar < 0 || dormir < 0 || ate < 0) return "Horário inválido.";
        if (!(acordar < ate && ate <= dormir)) return "Os horários devem seguir a ordem: acordar, meta cumprida até, dormir.";
        int copo = inteiro(v.get("copo_lembrete"));
        if (copo < 50 || copo > 2000) return "O copo do lembrete deve ficar entre 50 e 2000 ml.";
        for (String k : new String[]{"botoes_app", "botoes_widget"}) {
            String[] p = v.get(k).split(",");
            if (p.length != 2) return "Os botões precisam de dois valores.";
            for (String s : p) { int n = inteiro(s); if (n < 10 || n > ML_MAXIMO) return "Valor de botão inválido: " + s.trim(); }
        }
        if (!"0".equals(v.get("lembretes")) && !"1".equals(v.get("lembretes"))) return "Valor de lembretes inválido.";
        if (v.get("nome").length() > 60) return "O nome deve ter até 60 letras.";
        if (v.get("orientacao_medico").length() > 1500) return "A orientação do médico deve ter até 1500 letras.";

        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            for (Map.Entry<String, String> e : v.entrySet()) {
                if (e.getKey().equals("ultimo_backup")) continue;
                defAj(e.getKey(), e.getValue());
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        guardarMetaDeHoje();
        return null;
    }

    // ------------------------------------------------------------------ datas

    public static String dia(long ms) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(ms));
    }

    public static String hoje() {
        return dia(System.currentTimeMillis());
    }

    /** Converte "aaaa-mm-dd" num calendário à meia-noite local; null se inválida. */
    public static Calendar dataValida(String d) {
        if (d == null || !d.matches("\\d{4}-\\d{2}-\\d{2}")) return null;
        try {
            SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            f.setLenient(false);
            Calendar c = Calendar.getInstance();
            c.setTime(f.parse(d));
            c.set(Calendar.HOUR_OF_DAY, 0);
            c.set(Calendar.MINUTE, 0);
            c.set(Calendar.SECOND, 0);
            c.set(Calendar.MILLISECOND, 0);
            return c;
        } catch (Exception e) {
            return null;
        }
    }

    public static long inicioDoDia(String d) {
        Calendar c = dataValida(d);
        return c == null ? 0 : c.getTimeInMillis();
    }

    public static long fimDoDia(String d) {
        Calendar c = dataValida(d);
        if (c == null) return 0;
        c.add(Calendar.DAY_OF_MONTH, 1);
        return c.getTimeInMillis();
    }

    public static String somarDias(String d, int n) {
        Calendar c = dataValida(d);
        if (c == null) return d;
        c.add(Calendar.DAY_OF_MONTH, n);
        return dia(c.getTimeInMillis());
    }

    /** "05:30" → 330; -1 se inválido. */
    public static int minutos(String hhmm) {
        if (hhmm == null || !hhmm.matches("\\d{1,2}:\\d{2}")) return -1;
        String[] p = hhmm.split(":");
        int h = Integer.parseInt(p[0]), m = Integer.parseInt(p[1]);
        if (h > 23 || m > 59) return -1;
        return h * 60 + m;
    }

    public static int minutosAgora() {
        Calendar c = Calendar.getInstance();
        return c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
    }

    private static int inteiro(String s) {
        try { return Integer.parseInt(s.trim()); } catch (Exception e) { return -1; }
    }

    // ------------------------------------------------------------------ meta

    /** Idade completa na data informada. */
    public int idadeEm(String d) {
        Calendar nasc = dataValida(aj("nascimento"));
        Calendar data = dataValida(d);
        if (nasc == null || data == null) return 40;
        int idade = data.get(Calendar.YEAR) - nasc.get(Calendar.YEAR);
        int mesD = data.get(Calendar.MONTH), mesN = nasc.get(Calendar.MONTH);
        if (mesD < mesN || (mesD == mesN && data.get(Calendar.DAY_OF_MONTH) < nasc.get(Calendar.DAY_OF_MONTH))) idade--;
        return idade;
    }

    /** ml por kg conforme a idade: até 17 anos 40; 18 a 54 anos 35; 55 a 65 anos 30; 66 ou mais 25. */
    public static int mlPorKg(int idade) {
        if (idade < 18) return 40;
        if (idade < 55) return 35;
        if (idade < 66) return 30;
        return 25;
    }

    public int metaCalculada(String d) {
        int v = ajInt("peso") * mlPorKg(idadeEm(d));
        return Math.round(v / 10f) * 10;
    }

    /** Meta de hoje: a manual, se houver, senão a calculada pelo peso e pela idade. */
    public int metaAtual() {
        int manual = ajInt("meta_manual");
        return manual > 0 ? manual : metaCalculada(hoje());
    }

    /** Guarda a meta de hoje, para que mudar o peso ou a meta depois não altere os dias passados. */
    public void guardarMetaDeHoje() {
        ContentValues v = new ContentValues();
        v.put("dia", hoje());
        v.put("meta", metaAtual());
        getWritableDatabase().insertWithOnConflict("metas_dia", null, v, SQLiteDatabase.CONFLICT_REPLACE);
    }

    public int metaDoDia(String d) {
        if (d.equals(hoje())) return metaAtual();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT meta FROM metas_dia WHERE dia=?", new String[]{d})) {
            if (c.moveToFirst()) return c.getInt(0);
        }
        int manual = ajInt("meta_manual");
        return manual > 0 ? manual : metaCalculada(d);
    }

    public JSONObject metaInfo() throws Exception {
        String h = hoje();
        int idade = idadeEm(h);
        JSONObject o = new JSONObject();
        o.put("meta", metaAtual());
        o.put("manual", ajInt("meta_manual"));
        o.put("calculada", metaCalculada(h));
        o.put("idade", idade);
        o.put("mlPorKg", mlPorKg(idade));
        o.put("peso", ajInt("peso"));
        // Próximo aniversário: a meta calculada muda se a faixa de idade mudar.
        Calendar nasc = dataValida(aj("nascimento"));
        if (nasc != null) {
            Calendar prox = dataValida(h);
            prox.set(Calendar.DAY_OF_MONTH, 1);
            prox.set(Calendar.MONTH, nasc.get(Calendar.MONTH));
            prox.set(Calendar.DAY_OF_MONTH, Math.min(nasc.get(Calendar.DAY_OF_MONTH), prox.getActualMaximum(Calendar.DAY_OF_MONTH)));
            if (dia(prox.getTimeInMillis()).compareTo(h) <= 0) prox.add(Calendar.YEAR, 1);
            String dProx = dia(prox.getTimeInMillis());
            int novaIdade = idadeEm(dProx);
            if (mlPorKg(novaIdade) != mlPorKg(idade)) {
                JSONObject p = new JSONObject();
                p.put("dia", dProx);
                p.put("idade", novaIdade);
                p.put("mlPorKg", mlPorKg(novaIdade));
                p.put("meta", metaCalculada(dProx));
                o.put("proxima", p);
            }
        }
        return o;
    }

    /** Quanto já deveria ter sido bebido até agora para cumprir a meta no horário combinado. */
    public int esperadoAgora(int meta) {
        int m = minutosAgora(), ini = minutos(aj("acordar")), fim = minutos(aj("meta_ate"));
        if (ini < 0 || fim <= ini) return 0;
        if (m <= ini) return 0;
        if (m >= fim) return meta;
        return Math.round(meta * (m - ini) / (float) (fim - ini));
    }

    // ------------------------------------------------------------------ registros

    /** Soma do que conta para a meta (água e água saborizada) entre os dois instantes. */
    public int aguaEntre(long ini, long fim) {
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT COALESCE(SUM(r.ml),0) FROM registros r JOIN bebidas b ON b.codigo=r.bebida "
                    + "WHERE b.conta_meta=1 AND r.quando>=? AND r.quando<?",
                new String[]{String.valueOf(ini), String.valueOf(fim)})) {
            return c.moveToFirst() ? c.getInt(0) : 0;
        }
    }

    public int aguaDoDia(String d) {
        return aguaEntre(inicioDoDia(d), fimDoDia(d));
    }

    public int aguaDeHoje() {
        return aguaDoDia(hoje());
    }

    public boolean bebidaExiste(String codigo) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT 1 FROM bebidas WHERE codigo=?", new String[]{codigo})) {
            return c.moveToFirst();
        }
    }

    public boolean localExiste(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT 1 FROM locais WHERE id=?", new String[]{String.valueOf(id)})) {
            return c.moveToFirst();
        }
    }

    /**
     * Grava um registro. localId &lt;= 0 quer dizer "sem local".
     * Devolve o id do registro novo. Depois avisa o widget e os lembretes.
     */
    public long registrar(int ml, String bebida, long localId, String motivo, String origem, long quando) {
        if (ml < 1 || ml > ML_MAXIMO) throw new IllegalArgumentException("Quantidade deve ficar entre 1 e " + ML_MAXIMO + " ml.");
        if (bebida == null || !bebidaExiste(bebida)) throw new IllegalArgumentException("Bebida desconhecida.");
        if (localId > 0 && !localDoTipo(localId, "agua")) throw new IllegalArgumentException("Local desconhecido.");
        String h = hoje();
        int antes = aguaDeHoje();
        guardarMetaDeHoje();

        ContentValues v = new ContentValues();
        v.put("quando", quando);
        v.put("ml", ml);
        v.put("bebida", bebida);
        if (localId > 0) v.put("local_id", localId); else v.putNull("local_id");
        v.put("motivo", motivo == null ? "" : motivo.trim());
        v.put("origem", origem == null ? "app" : origem);
        long id = getWritableDatabase().insert("registros", null, v);

        int depois = aguaDeHoje();
        int meta = metaAtual();
        if (antes < meta && depois >= meta && !h.equals(aj("meta_batida_avisada"))) {
            defAj("meta_batida_avisada", h);
            Avisos.parabens(ctx, depois, meta, sequencia());
        }
        Avisos.dadosMudaram(ctx);
        return id;
    }

    /** Altera um registro existente (campos presentes no JSON). */
    public void editar(JSONObject o) throws Exception {
        long id = o.getLong("id");
        ContentValues v = new ContentValues();
        if (o.has("ml")) {
            int ml = o.getInt("ml");
            if (ml < 1 || ml > ML_MAXIMO) throw new IllegalArgumentException("Quantidade deve ficar entre 1 e " + ML_MAXIMO + " ml.");
            v.put("ml", ml);
        }
        if (o.has("quando")) {
            long q = o.getLong("quando");
            if (q > System.currentTimeMillis() + 60000) throw new IllegalArgumentException("O horário não pode ficar no futuro.");
            v.put("quando", q);
        }
        if (o.has("bebida")) {
            String b = o.getString("bebida");
            if (!bebidaExiste(b)) throw new IllegalArgumentException("Bebida desconhecida.");
            v.put("bebida", b);
        }
        if (o.has("local")) {
            long l = o.optLong("local", 0);
            if (l > 0 && !localExiste(l)) throw new IllegalArgumentException("Local desconhecido.");
            if (l > 0) v.put("local_id", l); else v.putNull("local_id");
        }
        if (o.has("motivo")) v.put("motivo", o.getString("motivo").trim());
        if (v.size() > 0) getWritableDatabase().update("registros", v, "id=?", new String[]{String.valueOf(id)});
        Avisos.dadosMudaram(ctx);
    }

    public void alterarMl(long id, int ml) {
        if (ml < 1 || ml > ML_MAXIMO) throw new IllegalArgumentException("Quantidade inválida.");
        ContentValues v = new ContentValues();
        v.put("ml", ml);
        getWritableDatabase().update("registros", v, "id=?", new String[]{String.valueOf(id)});
        Avisos.dadosMudaram(ctx);
    }

    public void apagar(long id) {
        String prova = provaDe(id);
        getWritableDatabase().delete("registros", "id=?", new String[]{String.valueOf(id)});
        if (!prova.isEmpty()) Provas.apagarArquivo(ctx, prova);
        Avisos.dadosMudaram(ctx);
    }

    // ------------------------------------------------------------------ provas (foto ou vídeo)

    public String provaDe(long id) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT prova FROM registros WHERE id=?", new String[]{String.valueOf(id)})) {
            return c.moveToFirst() && !c.isNull(0) ? c.getString(0) : "";
        }
    }

    /**
     * Liga (ou, com nome vazio, desliga) a prova de um registro. O arquivo anterior, se houver, é apagado.
     * tipo: "foto" ou "video"; origem: "camera" ou "galeria".
     */
    public void definirProva(long id, String nome, String tipo, String origem) {
        nome = nome == null ? "" : nome.trim();
        if (!nome.isEmpty()) {
            if (!Provas.nomeValido(nome) || !Provas.arquivo(ctx, nome).isFile()) throw new IllegalArgumentException("Arquivo da prova não encontrado.");
            if (!"foto".equals(tipo) && !"video".equals(tipo)) throw new IllegalArgumentException("Tipo de prova inválido.");
            if (!"camera".equals(origem) && !"galeria".equals(origem)) throw new IllegalArgumentException("Origem da prova inválida.");
        }
        String antiga = provaDe(id);
        ContentValues v = new ContentValues();
        v.put("prova", nome);
        v.put("prova_tipo", nome.isEmpty() ? "" : tipo);
        v.put("prova_origem", nome.isEmpty() ? "" : origem);
        if (getWritableDatabase().update("registros", v, "id=?", new String[]{String.valueOf(id)}) == 0)
            throw new IllegalArgumentException("Registro não encontrado.");
        if (!antiga.isEmpty() && !antiga.equals(nome)) Provas.apagarArquivo(ctx, antiga);
    }

    /** Nomes de todos os arquivos de prova em uso. */
    public java.util.Set<String> provasEmUso() {
        java.util.Set<String> s = new java.util.HashSet<>();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT prova FROM registros WHERE prova<>'' UNION SELECT prova FROM crises WHERE prova<>''", null)) {
            while (c.moveToNext()) s.add(c.getString(0));
        }
        return s;
    }

    /** Id de um registro feito por essa tag há menos de 'ms' milissegundos (para não registrar duas vezes); -1 se não houver. */
    public long registroRecenteDaTag(long localId, long ms) {
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT id FROM registros WHERE local_id=? AND origem='tag' AND quando>=? ORDER BY quando DESC LIMIT 1",
                new String[]{String.valueOf(localId), String.valueOf(System.currentTimeMillis() - ms)})) {
            return c.moveToFirst() ? c.getLong(0) : -1;
        }
    }

    public JSONObject registro(long id) throws Exception {
        JSONArray a = consultarRegistros("r.id=?", new String[]{String.valueOf(id)});
        return a.length() > 0 ? a.getJSONObject(0) : null;
    }

    public JSONArray registros(long ini, long fim) throws Exception {
        return consultarRegistros("r.quando>=? AND r.quando<?", new String[]{String.valueOf(ini), String.valueOf(fim)});
    }

    private JSONArray consultarRegistros(String onde, String[] args) throws Exception {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT r.id, r.quando, r.ml, r.bebida, r.local_id, r.motivo, r.origem, COALESCE(b.conta_meta,0), r.prova, r.prova_tipo, r.prova_origem "
                    + "FROM registros r LEFT JOIN bebidas b ON b.codigo=r.bebida WHERE " + onde + " ORDER BY r.quando",
                args)) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", c.getLong(0));
                o.put("quando", c.getLong(1));
                o.put("ml", c.getInt(2));
                o.put("bebida", c.getString(3));
                o.put("local", c.isNull(4) ? 0 : c.getLong(4));
                o.put("motivo", c.getString(5));
                o.put("origem", c.getString(6));
                o.put("contaMeta", c.getInt(7) == 1);
                o.put("prova", c.getString(8));
                o.put("provaTipo", c.getString(9));
                o.put("provaOrigem", c.getString(10));
                a.put(o);
            }
        }
        return a;
    }

    /** Dias seguidos com a meta cumprida (hoje entra se já foi cumprida). */
    public int sequencia() {
        String d = hoje();
        int n = aguaDoDia(d) >= metaDoDia(d) ? 1 : 0;
        // Soma por dia de uma vez só, para os últimos 3 anos.
        String inicio = somarDias(d, -1100);
        Map<String, Integer> somas = new HashMap<>();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT r.quando, r.ml FROM registros r JOIN bebidas b ON b.codigo=r.bebida WHERE b.conta_meta=1 AND r.quando>=? AND r.quando<?",
                new String[]{String.valueOf(inicioDoDia(inicio)), String.valueOf(inicioDoDia(d))})) {
            while (c.moveToNext()) {
                String k = dia(c.getLong(0));
                Integer s = somas.get(k);
                somas.put(k, (s == null ? 0 : s) + c.getInt(1));
            }
        }
        String x = somarDias(d, -1);
        while (x.compareTo(inicio) >= 0) {
            Integer s = somas.get(x);
            if (s == null || s < metaDoDia(x)) break;
            n++;
            x = somarDias(x, -1);
        }
        return n;
    }

    // ------------------------------------------------------------------ locais e bebidas

    public JSONObject local(long id) throws Exception {
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT id, nome, ml, icone, ativo, tag_gravada, ordem, tipo, lat, lng FROM locais WHERE id=?", new String[]{String.valueOf(id)})) {
            return c.moveToFirst() ? localJson(c) : null;
        }
    }

    private static JSONObject localJson(Cursor c) throws Exception {
        JSONObject o = new JSONObject();
        o.put("id", c.getLong(0));
        o.put("nome", c.getString(1));
        o.put("ml", c.getInt(2));
        o.put("icone", c.getString(3));
        o.put("ativo", c.getInt(4) == 1);
        o.put("tagGravada", c.getLong(5));
        o.put("ordem", c.getInt(6));
        o.put("tipo", c.getString(7));
        o.put("lat", c.isNull(8) ? JSONObject.NULL : (Object) c.getDouble(8));
        o.put("lng", c.isNull(9) ? JSONObject.NULL : (Object) c.getDouble(9));
        return o;
    }

    public JSONArray locais() throws Exception {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT id, nome, ml, icone, ativo, tag_gravada, ordem, tipo, lat, lng FROM locais ORDER BY ordem, id", null)) {
            while (c.moveToNext()) a.put(localJson(c));
        }
        return a;
    }

    public long salvarLocal(JSONObject o) throws Exception {
        String nome = o.optString("nome", "").trim();
        int ml = o.optInt("ml", 0);
        String icone = o.optString("icone", "💧").trim();
        long id = o.optLong("id", 0);
        // O tipo (água ou banheiro) é escolhido na criação e não muda depois.
        String tipo = o.optString("tipo", "agua");
        if (id > 0) {
            JSONObject atual = local(id);
            if (atual == null) throw new IllegalArgumentException("Local não encontrado.");
            tipo = atual.getString("tipo");
        }
        if (!"agua".equals(tipo) && !"banheiro".equals(tipo)) throw new IllegalArgumentException("Tipo de local inválido.");
        if (nome.isEmpty() || nome.length() > 40) throw new IllegalArgumentException("Dê um nome ao local (até 40 letras).");
        if ("banheiro".equals(tipo)) ml = 0;
        else if (ml < 10 || ml > ML_MAXIMO) throw new IllegalArgumentException("Quantidade deve ficar entre 10 e " + ML_MAXIMO + " ml.");
        if (icone.isEmpty()) icone = "banheiro".equals(tipo) ? "🚽" : "💧";
        ContentValues v = new ContentValues();
        v.put("nome", nome);
        v.put("ml", ml);
        v.put("icone", icone);
        v.put("ativo", 1);
        if (id > 0) {
            getWritableDatabase().update("locais", v, "id=?", new String[]{String.valueOf(id)});
            return id;
        }
        try (Cursor c = getReadableDatabase().rawQuery("SELECT COALESCE(MAX(ordem),0)+1 FROM locais", null)) {
            v.put("ordem", c.moveToFirst() ? c.getInt(0) : 1);
        }
        v.put("tipo", tipo);
        return getWritableDatabase().insert("locais", null, v);
    }

    /** O local some das listas, mas o histórico continua mostrando o nome. A tag dele deixa de registrar. */
    public void apagarLocal(long id) {
        ContentValues v = new ContentValues();
        v.put("ativo", 0);
        getWritableDatabase().update("locais", v, "id=?", new String[]{String.valueOf(id)});
    }

    public void marcarTagGravada(long id) {
        ContentValues v = new ContentValues();
        v.put("tag_gravada", System.currentTimeMillis());
        getWritableDatabase().update("locais", v, "id=?", new String[]{String.valueOf(id)});
    }

    public JSONArray bebidas() throws Exception {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT codigo, nome, icone, conta_meta, ml, ativo FROM bebidas ORDER BY ordem, nome", null)) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("codigo", c.getString(0));
                o.put("nome", c.getString(1));
                o.put("icone", c.getString(2));
                o.put("contaMeta", c.getInt(3) == 1);
                o.put("ml", c.getInt(4));
                o.put("ativo", c.getInt(5) == 1);
                a.put(o);
            }
        }
        return a;
    }

    public String salvarBebida(JSONObject o) throws Exception {
        String nome = o.optString("nome", "").trim();
        int ml = o.optInt("ml", 0);
        String icone = o.optString("icone", "🍶").trim();
        if (nome.isEmpty() || nome.length() > 30) throw new IllegalArgumentException("Dê um nome à bebida (até 30 letras).");
        if (ml < 10 || ml > ML_MAXIMO) throw new IllegalArgumentException("Quantidade deve ficar entre 10 e " + ML_MAXIMO + " ml.");
        if (icone.isEmpty()) icone = "🍶";
        String codigo = o.optString("codigo", "").trim();
        ContentValues v = new ContentValues();
        v.put("nome", nome);
        v.put("ml", ml);
        v.put("icone", icone);
        v.put("ativo", 1);
        if (!codigo.isEmpty() && bebidaExiste(codigo)) {
            // A água pura sempre conta na meta.
            if (!codigo.equals("agua")) v.put("conta_meta", o.optBoolean("contaMeta", false) ? 1 : 0);
            getWritableDatabase().update("bebidas", v, "codigo=?", new String[]{codigo});
            Avisos.dadosMudaram(ctx);
            return codigo;
        }
        codigo = "b" + System.currentTimeMillis();
        v.put("codigo", codigo);
        v.put("conta_meta", o.optBoolean("contaMeta", false) ? 1 : 0);
        try (Cursor c = getReadableDatabase().rawQuery("SELECT COALESCE(MAX(ordem),0)+1 FROM bebidas", null)) {
            v.put("ordem", c.moveToFirst() ? c.getInt(0) : 1);
        }
        getWritableDatabase().insert("bebidas", null, v);
        return codigo;
    }

    public void apagarBebida(String codigo) {
        if ("agua".equals(codigo)) throw new IllegalArgumentException("A água não pode ser apagada.");
        ContentValues v = new ContentValues();
        v.put("ativo", 0);
        getWritableDatabase().update("bebidas", v, "codigo=?", new String[]{codigo});
    }

    /** Sugestões de "onde/por quê": as que você mais usa primeiro, depois as de fábrica. */
    public JSONArray motivos() {
        JSONArray a = new JSONArray();
        java.util.LinkedHashSet<String> lista = new java.util.LinkedHashSet<>();
        // Um registro pode ter vários motivos, guardados como "Almoço; Calor": conta cada um separado.
        final Map<String, Integer> vezes = new HashMap<>();
        final Map<String, Long> ultima = new HashMap<>();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT motivo, COUNT(*), MAX(quando) FROM registros WHERE motivo<>'' GROUP BY motivo", null)) {
            while (c.moveToNext()) {
                for (String parte : c.getString(0).split(";")) {
                    String m = parte.trim();
                    if (m.isEmpty()) continue;
                    Integer v = vezes.get(m);
                    vezes.put(m, (v == null ? 0 : v) + c.getInt(1));
                    Long u = ultima.get(m);
                    if (u == null || c.getLong(2) > u) ultima.put(m, c.getLong(2));
                }
            }
        }
        java.util.List<String> usados = new java.util.ArrayList<>(vezes.keySet());
        java.util.Collections.sort(usados, (x, y) -> {
            int d = vezes.get(y) - vezes.get(x);
            return d != 0 ? d : Long.compare(ultima.get(y), ultima.get(x));
        });
        for (int i = 0; i < usados.size() && i < 12; i++) lista.add(usados.get(i));
        for (String s : new String[]{"Café da manhã", "Almoço", "Jantar", "Exercício", "Reunião", "Encontro social", "Calor", "Sede"}) lista.add(s);
        for (String s : lista) a.put(s);
        return a;
    }

    // ------------------------------------------------------------------ idas ao banheiro

    private boolean localDoTipo(long id, String tipo) {
        try (Cursor c = getReadableDatabase().rawQuery("SELECT 1 FROM locais WHERE id=? AND tipo=?", new String[]{String.valueOf(id), tipo})) {
            return c.moveToFirst();
        }
    }

    /** Ida "noturna": entre a hora de dormir e a de acordar. */
    public boolean noturna(long quando) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(quando);
        int m = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        return m < minutos(aj("acordar")) || m >= minutos(aj("dormir"));
    }

    public long registrarIda(long localId, String origem, long quando) {
        if (localId > 0 && !localDoTipo(localId, "banheiro")) throw new IllegalArgumentException("Banheiro desconhecido.");
        if (quando > System.currentTimeMillis() + 60000) throw new IllegalArgumentException("O horário não pode ficar no futuro.");
        ContentValues v = new ContentValues();
        v.put("quando", quando);
        if (localId > 0) v.put("local_id", localId); else v.putNull("local_id");
        v.put("origem", origem == null ? "app" : origem);
        long id = getWritableDatabase().insert("idas", null, v);
        Avisos.dadosMudaram(ctx);
        return id;
    }

    /** Altera uma ida (só os campos presentes): sintomas, cor (0 a 5), volume (ml, 0 = não medido), nota, horário e banheiro. */
    public void editarIda(JSONObject o) throws Exception {
        long id = o.getLong("id");
        ContentValues v = new ContentValues();
        for (String k : new String[]{"urgencia", "jato", "ardor", "sangue"}) if (o.has(k)) v.put(k, o.optBoolean(k) ? 1 : 0);
        if (o.has("cor")) {
            int cor = o.getInt("cor");
            if (cor < 0 || cor > 5) throw new IllegalArgumentException("Cor inválida.");
            v.put("cor", cor);
        }
        if (o.has("volume")) {
            int vol = o.getInt("volume");
            if (vol < 0 || vol > 3000) throw new IllegalArgumentException("O volume deve ficar entre 1 e 3000 ml (ou vazio).");
            v.put("volume", vol);
        }
        if (o.has("nota")) {
            String n = o.getString("nota").trim();
            if (n.length() > 200) throw new IllegalArgumentException("A nota deve ter até 200 letras.");
            v.put("nota", n);
        }
        if (o.has("quando")) {
            long q = o.getLong("quando");
            if (q > System.currentTimeMillis() + 60000) throw new IllegalArgumentException("O horário não pode ficar no futuro.");
            v.put("quando", q);
        }
        if (o.has("local")) {
            long l = o.optLong("local", 0);
            if (l > 0 && !localDoTipo(l, "banheiro")) throw new IllegalArgumentException("Banheiro desconhecido.");
            if (l > 0) v.put("local_id", l); else v.putNull("local_id");
        }
        if (v.size() > 0 && getWritableDatabase().update("idas", v, "id=?", new String[]{String.valueOf(id)}) == 0)
            throw new IllegalArgumentException("Registro não encontrado.");
        Avisos.dadosMudaram(ctx);
    }

    public void apagarIda(long id) {
        getWritableDatabase().delete("idas", "id=?", new String[]{String.valueOf(id)});
        Avisos.dadosMudaram(ctx);
    }

    public long idaRecenteDaTag(long localId, long ms) {
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT id FROM idas WHERE local_id=? AND origem='tag' AND quando>=? ORDER BY quando DESC LIMIT 1",
                new String[]{String.valueOf(localId), String.valueOf(System.currentTimeMillis() - ms)})) {
            return c.moveToFirst() ? c.getLong(0) : -1;
        }
    }

    public JSONArray idas(long ini, long fim) throws Exception {
        return consultarIdas("quando>=? AND quando<?", new String[]{String.valueOf(ini), String.valueOf(fim)});
    }

    public JSONObject ida(long id) throws Exception {
        JSONArray a = consultarIdas("id=?", new String[]{String.valueOf(id)});
        return a.length() > 0 ? a.getJSONObject(0) : null;
    }

    private JSONArray consultarIdas(String onde, String[] args) throws Exception {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT id, quando, local_id, urgencia, jato, ardor, sangue, cor, volume, nota, origem FROM idas WHERE " + onde + " ORDER BY quando", args)) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", c.getLong(0));
                o.put("quando", c.getLong(1));
                o.put("local", c.isNull(2) ? 0 : c.getLong(2));
                o.put("urgencia", c.getInt(3) == 1);
                o.put("jato", c.getInt(4) == 1);
                o.put("ardor", c.getInt(5) == 1);
                o.put("sangue", c.getInt(6) == 1);
                o.put("cor", c.getInt(7));
                o.put("volume", c.getInt(8));
                o.put("nota", c.getString(9));
                o.put("origem", c.getString(10));
                o.put("noturna", noturna(c.getLong(1)));
                a.put(o);
            }
        }
        return a;
    }

    // ------------------------------------------------------------------ volumes mais usados

    private static final long SESSENTA_DIAS = 60L * 24 * 60 * 60 * 1000;

    /**
     * Volumes mais registrados nos últimos 60 dias: {agua: {bebida: [ml…]}, urina: [ml…]}.
     * Água: valores exatos que se repetiram (2 vezes ou mais). Urina: arredondada de 50 em 50 ml.
     */
    public JSONObject frequentes() throws Exception {
        long desde = System.currentTimeMillis() - SESSENTA_DIAS;
        JSONObject agua = new JSONObject();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT bebida, ml, COUNT(*) n, MAX(quando) u FROM registros WHERE quando>=? GROUP BY bebida, ml HAVING n>=2 ORDER BY bebida, n DESC, u DESC",
                new String[]{String.valueOf(desde)})) {
            while (c.moveToNext()) {
                JSONArray lista = agua.optJSONArray(c.getString(0));
                if (lista == null) { lista = new JSONArray(); agua.put(c.getString(0), lista); }
                if (lista.length() < 6) lista.put(c.getInt(1));
            }
        }
        JSONArray urina = new JSONArray();
        for (int v : frequentesUrina(6)) urina.put(v);
        JSONObject o = new JSONObject();
        o.put("agua", agua);
        o.put("urina", urina);
        return o;
    }

    /** Volumes de urina mais anotados (de 50 em 50 ml), do mais comum ao menos. */
    public java.util.List<Integer> frequentesUrina(int max) {
        java.util.List<Integer> r = new java.util.ArrayList<>();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT ((volume + 25) / 50) * 50 v, COUNT(*) n, MAX(quando) u FROM idas WHERE volume>0 AND quando>=? GROUP BY v ORDER BY n DESC, u DESC",
                new String[]{String.valueOf(System.currentTimeMillis() - SESSENTA_DIAS)})) {
            while (c.moveToNext() && r.size() < max) if (c.getInt(0) > 0) r.add(c.getInt(0));
        }
        return r;
    }

    // ------------------------------------------------------------------ banheiro pela localização

    /** Guarda onde fica o banheiro (aprendido pela tag ou salvo na hora). Aprendido: aproxima aos poucos. */
    public void localizarBanheiro(long id, double lat, double lng, boolean aprendido) throws Exception {
        JSONObject l = local(id);
        if (l == null || !"banheiro".equals(l.optString("tipo"))) throw new IllegalArgumentException("Banheiro não encontrado.");
        double nLat = lat, nLng = lng;
        if (aprendido && !l.isNull("lat") && !l.isNull("lng")) {
            double d = Localizacao.distancia(l.getDouble("lat"), l.getDouble("lng"), lat, lng);
            if (d <= 500) { nLat = l.getDouble("lat") * 0.8 + lat * 0.2; nLng = l.getDouble("lng") * 0.8 + lng * 0.2; }
        }
        ContentValues v = new ContentValues();
        v.put("lat", nLat);
        v.put("lng", nLng);
        getWritableDatabase().update("locais", v, "id=?", new String[]{String.valueOf(id)});
    }

    public void esquecerLocalBanheiro(long id) {
        ContentValues v = new ContentValues();
        v.putNull("lat");
        v.putNull("lng");
        getWritableDatabase().update("locais", v, "id=? AND tipo='banheiro'", new String[]{String.valueOf(id)});
    }

    /**
     * Banheiro mais provável agora, para uma ida sem tag (0 = nenhum):
     * 1) com uma localização recente, o banheiro salvo mais perto (até ~150 m);
     * 2) sem ela, o que você costuma usar neste horário (dia útil ou fim de semana).
     */
    public long banheiroProvavel() {
        double[] aqui = Localizacao.recente(ctx);
        if (aqui != null) {
            long melhor = 0;
            double menor = Double.MAX_VALUE;
            try (Cursor c = getReadableDatabase().rawQuery(
                    "SELECT id, lat, lng FROM locais WHERE tipo='banheiro' AND ativo=1 AND lat IS NOT NULL AND lng IS NOT NULL", null)) {
                while (c.moveToNext()) {
                    double d = Localizacao.distancia(aqui[0], aqui[1], c.getDouble(1), c.getDouble(2));
                    if (d < menor) { menor = d; melhor = c.getLong(0); }
                }
            }
            double limite = Math.max(150, Math.min(aqui[2] * 1.5, 400));
            if (melhor > 0 && menor <= limite) return melhor;
            if (melhor > 0 && aqui[2] <= 100) return 0; // está bem localizado e longe de todos os banheiros salvos
        }
        // Pelo histórico: mesmo tipo de dia, até 1h30 de diferença no horário.
        Calendar agora = Calendar.getInstance();
        boolean fimDeSemana = agora.get(Calendar.DAY_OF_WEEK) == Calendar.SATURDAY || agora.get(Calendar.DAY_OF_WEEK) == Calendar.SUNDAY;
        int minuto = agora.get(Calendar.HOUR_OF_DAY) * 60 + agora.get(Calendar.MINUTE);
        Map<Long, Integer> votos = new HashMap<>();
        int total = 0;
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT i.quando, i.local_id FROM idas i JOIN locais l ON l.id=i.local_id WHERE l.ativo=1 AND l.tipo='banheiro' AND i.quando>=?",
                new String[]{String.valueOf(System.currentTimeMillis() - SESSENTA_DIAS)})) {
            Calendar q = Calendar.getInstance();
            while (c.moveToNext()) {
                q.setTimeInMillis(c.getLong(0));
                boolean fds = q.get(Calendar.DAY_OF_WEEK) == Calendar.SATURDAY || q.get(Calendar.DAY_OF_WEEK) == Calendar.SUNDAY;
                if (fds != fimDeSemana) continue;
                int m = q.get(Calendar.HOUR_OF_DAY) * 60 + q.get(Calendar.MINUTE);
                int dif = Math.abs(m - minuto);
                if (Math.min(dif, 1440 - dif) > 90) continue;
                Integer n = votos.get(c.getLong(1));
                votos.put(c.getLong(1), (n == null ? 0 : n) + 1);
                total++;
            }
        }
        long melhor = 0;
        int max = 0;
        for (Map.Entry<Long, Integer> e : votos.entrySet()) if (e.getValue() > max) { max = e.getValue(); melhor = e.getKey(); }
        return max >= 3 && max >= total * 0.6 ? melhor : 0;
    }

    /** {total, noite} das idas de hoje. */
    public int[] idasDeHoje() {
        String h = hoje();
        int total = 0, noite = 0;
        try (Cursor c = getReadableDatabase().rawQuery("SELECT quando FROM idas WHERE quando>=? AND quando<?",
                new String[]{String.valueOf(inicioDoDia(h)), String.valueOf(fimDoDia(h))})) {
            while (c.moveToNext()) {
                total++;
                if (noturna(c.getLong(0))) noite++;
            }
        }
        return new int[]{total, noite};
    }

    // ------------------------------------------------------------------ crises do cálculo

    static final String[] TIPOS_CRISE = {"colica", "calculo", "sangue", "ps", "outro"};

    /** Cria ou altera uma crise: {id?, quando, tipo, dor (-1 a 10), nota, prova, provaTipo, provaOrigem}. */
    public long salvarCrise(JSONObject o) throws Exception {
        String tipo = o.optString("tipo", "");
        if (!java.util.Arrays.asList(TIPOS_CRISE).contains(tipo)) throw new IllegalArgumentException("Escolha o tipo da crise.");
        int dor = o.optInt("dor", -1);
        if (dor < -1 || dor > 10) throw new IllegalArgumentException("A dor vai de 0 a 10.");
        long quando = o.optLong("quando", System.currentTimeMillis());
        if (quando > System.currentTimeMillis() + 60000) throw new IllegalArgumentException("O horário não pode ficar no futuro.");
        String nota = o.optString("nota", "").trim();
        if (nota.length() > 500) throw new IllegalArgumentException("A nota deve ter até 500 letras.");
        String prova = o.optString("prova", "").trim();
        String provaTipo = o.optString("provaTipo", ""), provaOrigem = o.optString("provaOrigem", "");
        if (!prova.isEmpty()) {
            if (!Provas.nomeValido(prova) || !Provas.arquivo(ctx, prova).isFile()) throw new IllegalArgumentException("Arquivo da foto não encontrado.");
            if (!"foto".equals(provaTipo) && !"video".equals(provaTipo)) throw new IllegalArgumentException("Tipo de arquivo inválido.");
            if (!"camera".equals(provaOrigem) && !"galeria".equals(provaOrigem)) provaOrigem = "galeria";
        } else {
            provaTipo = "";
            provaOrigem = "";
        }
        ContentValues v = new ContentValues();
        v.put("quando", quando);
        v.put("tipo", tipo);
        v.put("dor", dor);
        v.put("nota", nota);
        v.put("prova", prova);
        v.put("prova_tipo", provaTipo);
        v.put("prova_origem", provaOrigem);
        long id = o.optLong("id", 0);
        if (id > 0) {
            String antiga = "";
            try (Cursor c = getReadableDatabase().rawQuery("SELECT prova FROM crises WHERE id=?", new String[]{String.valueOf(id)})) {
                if (!c.moveToFirst()) throw new IllegalArgumentException("Crise não encontrada.");
                antiga = c.getString(0);
            }
            getWritableDatabase().update("crises", v, "id=?", new String[]{String.valueOf(id)});
            if (!antiga.isEmpty() && !antiga.equals(prova)) Provas.apagarArquivo(ctx, antiga);
            return id;
        }
        return getWritableDatabase().insert("crises", null, v);
    }

    public void apagarCrise(long id) {
        String prova = "";
        try (Cursor c = getReadableDatabase().rawQuery("SELECT prova FROM crises WHERE id=?", new String[]{String.valueOf(id)})) {
            if (c.moveToFirst()) prova = c.getString(0);
        }
        getWritableDatabase().delete("crises", "id=?", new String[]{String.valueOf(id)});
        if (!prova.isEmpty()) Provas.apagarArquivo(ctx, prova);
    }

    public JSONArray crises(long ini, long fim) throws Exception {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery(
                "SELECT id, quando, tipo, dor, nota, prova, prova_tipo, prova_origem FROM crises WHERE quando>=? AND quando<? ORDER BY quando",
                new String[]{String.valueOf(ini), String.valueOf(fim)})) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                o.put("id", c.getLong(0));
                o.put("quando", c.getLong(1));
                o.put("tipo", c.getString(2));
                o.put("dor", c.getInt(3));
                o.put("nota", c.getString(4));
                o.put("prova", c.getString(5));
                o.put("provaTipo", c.getString(6));
                o.put("provaOrigem", c.getString(7));
                a.put(o);
            }
        }
        return a;
    }

    // ------------------------------------------------------------------ diário miccional de 3 dias

    public JSONObject diario() throws Exception {
        JSONObject o = new JSONObject();
        long ini = ajLong("diario_inicio"), fim = ajLong("diario_fim"), agora = System.currentTimeMillis();
        o.put("inicio", ini);
        o.put("fim", fim);
        boolean existe = ini > 0 && fim > ini;
        o.put("existe", existe);
        o.put("pendente", existe && agora < ini);
        o.put("ativo", existe && agora >= ini && agora < fim);
        o.put("concluido", existe && agora >= fim);
        o.put("dia", existe && agora >= ini ? Math.min(3, (int) ((agora - ini) / (24L * 60 * 60 * 1000)) + 1) : 0);
        return o;
    }

    public boolean diarioAtivo() {
        long ini = ajLong("diario_inicio"), fim = ajLong("diario_fim"), agora = System.currentTimeMillis();
        return ini > 0 && agora >= ini && agora < fim;
    }

    /** Começa no próximo horário de acordar e dura 3 dias completos. */
    public void iniciarDiario() {
        int acordar = minutos(aj("acordar"));
        Calendar c = Calendar.getInstance();
        c.set(Calendar.HOUR_OF_DAY, acordar / 60);
        c.set(Calendar.MINUTE, acordar % 60);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        if (c.getTimeInMillis() <= System.currentTimeMillis()) c.add(Calendar.DAY_OF_MONTH, 1);
        long ini = c.getTimeInMillis();
        c.add(Calendar.DAY_OF_MONTH, 3);
        defAj("diario_inicio", String.valueOf(ini));
        defAj("diario_fim", String.valueOf(c.getTimeInMillis()));
    }

    public void cancelarDiario() {
        defAj("diario_inicio", "0");
        defAj("diario_fim", "0");
    }

    // ------------------------------------------------------------------ resumo para a tela

    public JSONObject estado() throws Exception {
        String h = hoje();
        guardarMetaDeHoje();
        JSONObject o = new JSONObject();
        int meta = metaAtual();
        o.put("hoje", h);
        o.put("agora", System.currentTimeMillis());
        o.put("meta", meta);
        o.put("agua", aguaDoDia(h));
        o.put("esperado", esperadoAgora(meta));
        o.put("sequencia", sequencia());
        o.put("registros", registros(inicioDoDia(h), fimDoDia(h)));
        o.put("metaInfo", metaInfo());
        o.put("ajustes", ajustesJson());
        o.put("locais", locais());
        o.put("bebidas", bebidas());
        o.put("motivos", motivos());
        o.put("idas", idas(inicioDoDia(h), fimDoDia(h)));
        o.put("crises", crises(inicioDoDia(h), fimDoDia(h)));
        o.put("diario", diario());
        o.put("frequentes", frequentes());
        return o;
    }

    /** Dias entre as duas datas (inclusive), com a meta de cada um, e todos os registros do período. */
    public JSONObject periodo(String ini, String fim) throws Exception {
        if (dataValida(ini) == null || dataValida(fim) == null || ini.compareTo(fim) > 0) throw new IllegalArgumentException("Período inválido.");
        JSONArray dias = new JSONArray();
        String d = ini;
        int limite = 0;
        while (d.compareTo(fim) <= 0 && limite++ < 400) {
            JSONObject x = new JSONObject();
            x.put("dia", d);
            x.put("meta", metaDoDia(d));
            dias.put(x);
            d = somarDias(d, 1);
        }
        JSONObject o = new JSONObject();
        o.put("dias", dias);
        o.put("registros", registros(inicioDoDia(ini), fimDoDia(fim)));
        o.put("idas", idas(inicioDoDia(ini), fimDoDia(fim)));
        o.put("crises", crises(inicioDoDia(ini), fimDoDia(fim)));
        return o;
    }

    // ------------------------------------------------------------------ cópia de segurança

    public String exportar() throws Exception {
        JSONObject o = new JSONObject();
        o.put("app", "MinhaAgua");
        o.put("formato", 1);
        o.put("criado", System.currentTimeMillis());
        JSONObject aj = new JSONObject();
        try (Cursor c = getReadableDatabase().rawQuery("SELECT chave, valor FROM ajustes", null)) {
            while (c.moveToNext()) aj.put(c.getString(0), c.getString(1));
        }
        o.put("ajustes", aj);
        o.put("locais", tabela("SELECT id, nome, ml, icone, ativo, tag_gravada, ordem, tipo, lat, lng FROM locais",
            new String[]{"id", "nome", "ml", "icone", "ativo", "tag_gravada", "ordem", "tipo", "lat", "lng"}));
        o.put("idas", tabela("SELECT id, quando, local_id, urgencia, jato, ardor, sangue, cor, volume, nota, origem FROM idas ORDER BY quando",
            new String[]{"id", "quando", "local_id", "urgencia", "jato", "ardor", "sangue", "cor", "volume", "nota", "origem"}));
        o.put("crises", tabela("SELECT id, quando, tipo, dor, nota, prova, prova_tipo, prova_origem FROM crises ORDER BY quando",
            new String[]{"id", "quando", "tipo", "dor", "nota", "prova", "prova_tipo", "prova_origem"}));
        o.put("bebidas", tabela("SELECT codigo, nome, icone, conta_meta, ml, ativo, ordem FROM bebidas",
            new String[]{"codigo", "nome", "icone", "conta_meta", "ml", "ativo", "ordem"}));
        o.put("registros", tabela("SELECT id, quando, ml, bebida, local_id, motivo, origem, prova, prova_tipo, prova_origem FROM registros ORDER BY quando",
            new String[]{"id", "quando", "ml", "bebida", "local_id", "motivo", "origem", "prova", "prova_tipo", "prova_origem"}));
        o.put("metas_dia", tabela("SELECT dia, meta FROM metas_dia", new String[]{"dia", "meta"}));
        return o.toString();
    }

    private JSONArray tabela(String sql, String[] colunas) throws Exception {
        JSONArray a = new JSONArray();
        try (Cursor c = getReadableDatabase().rawQuery(sql, null)) {
            while (c.moveToNext()) {
                JSONObject o = new JSONObject();
                for (int i = 0; i < colunas.length; i++) {
                    if (c.isNull(i)) o.put(colunas[i], JSONObject.NULL);
                    else if (c.getType(i) == Cursor.FIELD_TYPE_INTEGER) o.put(colunas[i], c.getLong(i));
                    else if (c.getType(i) == Cursor.FIELD_TYPE_FLOAT) o.put(colunas[i], c.getDouble(i));
                    else o.put(colunas[i], c.getString(i));
                }
                a.put(o);
            }
        }
        return a;
    }

    /** Confere o arquivo de cópia e devolve um resumo (quantos registros, de quando até quando). */
    public static JSONObject resumoCopia(String texto) throws Exception {
        JSONObject o = new JSONObject(texto);
        if (!"MinhaAgua".equals(o.optString("app"))) throw new IllegalArgumentException("Este arquivo não é uma cópia do Minha Água.");
        JSONArray r = o.getJSONArray("registros");
        o.getJSONArray("locais");
        o.getJSONArray("bebidas");
        o.getJSONObject("ajustes");
        JSONObject s = new JSONObject();
        s.put("registros", r.length());
        s.put("criado", o.optLong("criado", 0));
        if (r.length() > 0) {
            s.put("de", r.getJSONObject(0).getLong("quando"));
            s.put("ate", r.getJSONObject(r.length() - 1).getLong("quando"));
        }
        return s;
    }

    /** Troca todos os dados pelos da cópia (tudo ou nada). */
    public void importar(String texto) throws Exception {
        resumoCopia(texto);
        JSONObject o = new JSONObject(texto);
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            for (String t : new String[]{"registros", "locais", "bebidas", "ajustes", "metas_dia", "idas", "crises"}) db.delete(t, null, null);
            JSONObject aj = o.getJSONObject("ajustes");
            java.util.Iterator<String> k = aj.keys();
            while (k.hasNext()) {
                String chave = k.next();
                ContentValues v = new ContentValues();
                v.put("chave", chave);
                v.put("valor", aj.getString(chave));
                db.insert("ajustes", null, v);
            }
            inserirTodos(db, "locais", o.getJSONArray("locais"));
            inserirTodos(db, "bebidas", o.getJSONArray("bebidas"));
            inserirTodos(db, "registros", o.getJSONArray("registros"));
            JSONArray metas = o.optJSONArray("metas_dia");
            if (metas != null) inserirTodos(db, "metas_dia", metas);
            JSONArray idas = o.optJSONArray("idas");
            if (idas != null) inserirTodos(db, "idas", idas);
            JSONArray crises = o.optJSONArray("crises");
            if (crises != null) inserirTodos(db, "crises", crises);
            // Cópias antigas não tinham banheiros: cria os dois de fábrica.
            semearBanheiros(db);
            // A água pura precisa existir sempre.
            try (Cursor c = db.rawQuery("SELECT 1 FROM bebidas WHERE codigo='agua'", null)) {
                if (!c.moveToFirst()) throw new IllegalArgumentException("A cópia está incompleta (falta a água).");
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
        Avisos.dadosMudaram(ctx);
    }

    private static void inserirTodos(SQLiteDatabase db, String tabela, JSONArray linhas) throws Exception {
        for (int i = 0; i < linhas.length(); i++) {
            JSONObject l = linhas.getJSONObject(i);
            ContentValues v = new ContentValues();
            java.util.Iterator<String> k = l.keys();
            while (k.hasNext()) {
                String col = k.next();
                if (!col.matches("[a-z_]+")) continue;
                Object x = l.get(col);
                if (x == JSONObject.NULL) v.putNull(col);
                else if (x instanceof Integer) v.put(col, (Integer) x);
                else if (x instanceof Long) v.put(col, (Long) x);
                else if (x instanceof Double || x instanceof Float) v.put(col, ((Number) x).doubleValue());
                else if (x instanceof Number) v.put(col, ((Number) x).longValue());
                else v.put(col, x.toString());
            }
            if (db.insert(tabela, null, v) == -1) throw new IllegalArgumentException("A cópia tem uma linha inválida em " + tabela + ".");
        }
    }
}
