package br.minhaagua.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** Widget 4×1: "💧 1,25 de 2,80 L", barra de progresso e botões de registro. Também atualiza o widget largo (4×2). */
public class Widget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        m.updateAppWidget(ids, montar(c));
        Acoes.agendar(c);
    }

    static void atualizarTodos(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        if (m == null) return;
        int[] ids = m.getAppWidgetIds(new ComponentName(c, Widget.class));
        if (ids != null && ids.length > 0) m.updateAppWidget(ids, montar(c));
        int[] largos = m.getAppWidgetIds(new ComponentName(c, WidgetLargo.class));
        if (largos != null && largos.length > 0) m.updateAppWidget(largos, montarLargo(c));
    }

    private static PendingIntent beber(Context c, int ml, int codigo) {
        Intent i = new Intent(c, Acoes.class).setAction(Acoes.ACAO_BEBER)
            .putExtra(Acoes.EXTRA_ML, ml).putExtra(Acoes.EXTRA_ORIGEM, "widget");
        return PendingIntent.getBroadcast(c, codigo, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent ida(Context c) {
        return PendingIntent.getBroadcast(c, 205, new Intent(c, Acoes.class).setAction(Acoes.ACAO_IDA),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent abrirApp(Context c) {
        Intent abrir = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, 210, abrir, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Widget largo: litros com a meta, barra, ritmo, sequência, idas ao banheiro e três botões. */
    static RemoteViews montarLargo(Context c) {
        Banco b = Banco.de(c);
        int meta = b.metaAtual(), agua = b.aguaDeHoje();
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_largo);
        int pct = meta > 0 ? Math.round(agua * 100f / meta) : 0;
        v.setTextViewText(R.id.largo_litros, Avisos.litros(agua) + " L");
        v.setTextViewText(R.id.largo_meta, "de " + Avisos.litros(meta) + " L · " + pct + "%");
        v.setProgressBar(R.id.largo_barra, 100, Math.min(100, pct), false);

        String ritmo;
        if (agua >= meta) ritmo = "✅ Meta cumprida!";
        else {
            int atraso = b.esperadoAgora(meta) - agua;
            int copo = b.ajInt("copo_lembrete");
            ritmo = atraso >= copo ? "⏰ " + atraso + " ml atrás do ritmo" : "No ritmo ✓ · faltam " + Avisos.litros(meta - agua) + " L";
        }
        v.setTextViewText(R.id.largo_ritmo, ritmo);

        int seq = b.sequencia();
        v.setTextViewText(R.id.largo_sequencia, seq > 0 ? "🔥 " + seq + (seq == 1 ? " dia" : " dias") : "");

        int[] idas = b.idasDeHoje();
        v.setTextViewText(R.id.largo_banheiro, "🚽 " + idas[0] + (idas[0] == 1 ? " ida" : " idas") + (idas[1] > 0 ? " · 🌙 " + idas[1] : ""));

        int[] botoes = valores(b.aj("botoes_widget"));
        v.setTextViewText(R.id.largo_botao1, "+" + botoes[0] + " ml");
        v.setTextViewText(R.id.largo_botao2, "+" + botoes[1] + " ml");
        v.setOnClickPendingIntent(R.id.largo_botao1, beber(c, botoes[0], 201));
        v.setOnClickPendingIntent(R.id.largo_botao2, beber(c, botoes[1], 202));
        v.setOnClickPendingIntent(R.id.largo_botao3, ida(c));
        v.setOnClickPendingIntent(R.id.largo_info, abrirApp(c));
        return v;
    }

    private static RemoteViews montar(Context c) {
        Banco b = Banco.de(c);
        int meta = b.metaAtual(), agua = b.aguaDeHoje();
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setTextViewText(R.id.widget_texto, (agua >= meta ? "✅ " : "💧 ") + Avisos.litros(agua) + " de " + Avisos.litros(meta) + " L");
        int pct = meta > 0 ? Math.min(100, Math.round(agua * 100f / meta)) : 0;
        v.setProgressBar(R.id.widget_barra, 100, pct, false);

        int[] botoes = valores(b.aj("botoes_widget"));
        int[] ids = {R.id.widget_botao1, R.id.widget_botao2};
        for (int i = 0; i < 2; i++) {
            v.setTextViewText(ids[i], "+" + botoes[i]);
            v.setOnClickPendingIntent(ids[i], beber(c, botoes[i], 201 + i));
        }
        v.setOnClickPendingIntent(R.id.widget_botao3, ida(c));
        PendingIntent pa = abrirApp(c);
        v.setOnClickPendingIntent(R.id.widget_info, pa);
        v.setOnClickPendingIntent(R.id.widget_texto, pa);
        return v;
    }

    static int[] valores(String s) {
        int[] r = {250, 500};
        try {
            String[] p = s.split(",");
            for (int i = 0; i < 2 && i < p.length; i++) r[i] = Integer.parseInt(p[i].trim());
        } catch (Exception e) { }
        return r;
    }
}
