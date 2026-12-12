package br.minhaagua.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;

import java.util.Calendar;
import java.util.Locale;

/** Notificações (lembretes, parabéns, mudança de meta, cópia de segurança) e vibração. */
public final class Avisos {

    /** Canal novo (só vibração, sem som). O canal antigo "lembretes" tinha som e é apagado. */
    static final String CANAL_LEMBRETES = "lembretes_vibracao";
    private static final String CANAL_LEMBRETES_ANTIGO = "lembretes";
    /** Vibração do lembrete: dois toques. */
    static final long[] VIBRACAO = {0, 450, 250, 450};
    static final String CANAL_AVISOS = "avisos";

    static final int ID_LEMBRETE = 1;
    static final int ID_PARABENS = 2;
    static final int ID_META = 3;
    static final int ID_COPIA = 4;
    static final int ID_DIARIO = 5;

    /** Extra da MainActivity: qual tela abrir ("ajustes"). */
    static final String EXTRA_ABRIR = "abrir";

    private static final Locale BR = Locale.forLanguageTag("pt-BR");

    private Avisos() { }

    /** "1,25" a partir de 1250 ml. */
    static String litros(int ml) {
        return String.format(BR, "%.2f", ml / 1000.0);
    }

    static void criarCanais(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        nm.deleteNotificationChannel(CANAL_LEMBRETES_ANTIGO);
        NotificationChannel l = new NotificationChannel(CANAL_LEMBRETES, "Lembretes de beber água", NotificationManager.IMPORTANCE_DEFAULT);
        l.setDescription("Vibram (sem som) a cada 30 minutos enquanto você estiver atrasado em relação ao ritmo do dia.");
        l.setSound(null, null);
        l.enableVibration(true);
        l.setVibrationPattern(VIBRACAO);
        nm.createNotificationChannel(l);
        NotificationChannel a = new NotificationChannel(CANAL_AVISOS, "Conquistas e avisos", NotificationManager.IMPORTANCE_DEFAULT);
        a.setDescription("Meta cumprida, mudança de meta e lembrete da cópia de segurança.");
        nm.createNotificationChannel(a);
    }

    @SuppressWarnings("deprecation")
    private static Notification.Builder montar(Context c, String canal, String titulo, String texto, String abrir) {
        criarCanais(c);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(c, canal) : new Notification.Builder(c);
        Intent i = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (abrir != null) i.putExtra(EXTRA_ABRIR, abrir);
        PendingIntent abrirApp = PendingIntent.getActivity(c, abrir == null ? 0 : (abrir.hashCode() & 0x7fff) + 1, i,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        b.setSmallIcon(R.drawable.ic_gota)
            .setColor(0xFF0B6FB8)
            .setContentTitle(titulo)
            .setContentText(texto)
            .setStyle(new Notification.BigTextStyle().bigText(texto))
            .setAutoCancel(true)
            .setContentIntent(abrirApp);
        return b;
    }

    private static void mostrar(Context c, int id, Notification n) {
        try {
            c.getSystemService(NotificationManager.class).notify(id, n);
        } catch (Exception e) { /* sem permissão de notificação: fica em silêncio */ }
    }

    static void cancelar(Context c, int id) {
        try { c.getSystemService(NotificationManager.class).cancel(id); } catch (Exception e) { }
    }

    /** Lembrete com o botão "+N ml" para registrar direto da notificação. */
    static void lembrete(Context c, int atraso, int agua, int meta, int copo) {
        String texto = "Você está " + atraso + " ml atrás do ritmo. Hoje: " + litros(agua) + " de " + litros(meta) + " L.";
        Notification.Builder b = montar(c, CANAL_LEMBRETES, "Hora de beber água 💧", texto, null);
        if (Build.VERSION.SDK_INT < 26) semSomComVibracao(b);
        Intent beber = new Intent(c, Acoes.class).setAction(Acoes.ACAO_BEBER)
            .putExtra(Acoes.EXTRA_ML, copo).putExtra(Acoes.EXTRA_ORIGEM, "notificacao");
        PendingIntent pi = PendingIntent.getBroadcast(c, 300, beber, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        b.addAction(new Notification.Action.Builder(Icon.createWithResource(c, R.drawable.ic_gota), "+" + copo + " ml", pi).build());
        mostrar(c, ID_LEMBRETE, b.build());
    }

    @SuppressWarnings("deprecation")
    private static void semSomComVibracao(Notification.Builder b) {
        b.setDefaults(0);
        b.setSound(null);
        b.setVibrate(VIBRACAO);
    }

    static void parabens(Context c, int agua, int meta, int sequencia) {
        String texto = "Você bebeu " + litros(agua) + " L hoje. "
            + (sequencia > 1 ? "São " + sequencia + " dias seguidos cumprindo a meta!" : "Continue assim amanhã!");
        mostrar(c, ID_PARABENS, montar(c, CANAL_AVISOS, "Meta do dia cumprida! 🎉", texto, null).build());
    }

    static void metaMudou(Context c, int meta, int idade, int mlPorKg) {
        String texto = "Com " + idade + " anos, a meta calculada passou para " + litros(meta) + " L por dia (" + mlPorKg + " ml por kg).";
        mostrar(c, ID_META, montar(c, CANAL_AVISOS, "Sua meta de água mudou", texto, "ajustes").build());
    }

    static void lembrarCopia(Context c) {
        mostrar(c, ID_COPIA, montar(c, CANAL_AVISOS, "Cópia de segurança",
            "Faz uma semana ou mais sem cópia. Toque para salvar no Google Drive.", "ajustes").build());
    }

    /**
     * Chamado sempre que os registros mudam: atualiza o widget e tira o lembrete
     * se você já voltou ao ritmo.
     */
    static void dadosMudaram(Context c) {
        try {
            Widget.atualizarTodos(c);
            Banco b = Banco.de(c);
            int meta = b.metaAtual(), agua = b.aguaDeHoje();
            if (agua >= meta || b.esperadoAgora(meta) - agua < b.ajInt("copo_lembrete")) cancelar(c, ID_LEMBRETE);
        } catch (Exception e) { }
    }

    /** Conferência de meia em meia hora (ver Acoes): lembrete, aniversário e cópia semanal. */
    static void conferir(Context c) {
        Banco b = Banco.de(c);
        b.guardarMetaDeHoje();
        Widget.atualizarTodos(c);
        conferirFaixaDeIdade(c, b);
        conferirCopia(c, b);
        conferirDiario(c, b);
        conferirAgua(c, b);
    }

    /** Avisa quando o diário miccional de 3 dias começa e quando termina. */
    private static void conferirDiario(Context c, Banco b) {
        long ini = b.ajLong("diario_inicio"), fim = b.ajLong("diario_fim"), agora = System.currentTimeMillis();
        if (ini <= 0 || fim <= ini) return;
        String chave = String.valueOf(ini);
        if (agora >= ini && agora < fim && !chave.equals(b.aj("diario_avisou_inicio"))) {
            b.defAj("diario_avisou_inicio", chave);
            mostrar(c, ID_DIARIO, montar(c, CANAL_AVISOS, "Diário miccional começou 📋",
                "Durante 3 dias, anote o volume (ml) de cada ida ao banheiro e tudo o que beber.", null).build());
        }
        if (agora >= fim && !chave.equals(b.aj("diario_avisou_fim"))) {
            b.defAj("diario_avisou_fim", chave);
            mostrar(c, ID_DIARIO, montar(c, CANAL_AVISOS, "Diário miccional concluído ✅",
                "Os 3 dias terminaram. Toque para gerar o relatório para o médico.", "relatorio").build());
        }
    }

    private static void conferirAgua(Context c, Banco b) {
        if (!"1".equals(b.aj("lembretes"))) { cancelar(c, ID_LEMBRETE); return; }
        int m = Banco.minutosAgora();
        int acordar = Banco.minutos(b.aj("acordar")), dormir = Banco.minutos(b.aj("dormir"));
        if (m < acordar || m >= dormir) return;
        int meta = b.metaAtual(), agua = b.aguaDeHoje();
        if (agua >= meta) { cancelar(c, ID_LEMBRETE); return; }
        int copo = b.ajInt("copo_lembrete");
        int atraso = b.esperadoAgora(meta) - agua;
        if (atraso < copo) return;
        long agora = System.currentTimeMillis();
        // Um aviso a cada conferência de meia hora (folga de 5 minutos, porque o Android pode atrasar a conferência).
        if (agora - b.ajLong("ultimo_lembrete") < 25 * 60 * 1000L) return;
        b.defAj("ultimo_lembrete", String.valueOf(agora));
        lembrete(c, atraso, agua, meta, copo);
    }

    /** No aniversário em que a faixa de idade muda, avisa a meta nova (só se a meta for a calculada). */
    private static void conferirFaixaDeIdade(Context c, Banco b) {
        int idade = b.idadeEm(Banco.hoje());
        String faixa = String.valueOf(Banco.mlPorKg(idade));
        String anterior = b.aj("faixa_avisada");
        if (anterior.equals(faixa)) return;
        b.defAj("faixa_avisada", faixa);
        if (!anterior.isEmpty() && b.ajInt("meta_manual") == 0) metaMudou(c, b.metaAtual(), idade, Banco.mlPorKg(idade));
    }

    /** Domingo, a partir das 20h, se a última cópia tiver 6 dias ou mais. */
    private static void conferirCopia(Context c, Banco b) {
        Calendar agora = Calendar.getInstance();
        if (agora.get(Calendar.DAY_OF_WEEK) != Calendar.SUNDAY) return;
        int h = agora.get(Calendar.HOUR_OF_DAY);
        if (h < 20 || h >= 23) return;
        String hoje = Banco.hoje();
        if (hoje.equals(b.aj("copia_avisada"))) return;
        if (System.currentTimeMillis() - b.ajLong("ultimo_backup") < 6L * 24 * 60 * 60 * 1000) return;
        b.defAj("copia_avisada", hoje);
        lembrarCopia(c);
    }

    @SuppressWarnings("deprecation")
    static void vibrar(Context c, long ms) {
        try {
            Vibrator v = (Vibrator) c.getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null || !v.hasVibrator()) return;
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(ms);
        } catch (Exception e) { }
    }
}
