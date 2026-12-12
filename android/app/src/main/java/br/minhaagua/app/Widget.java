package br.minhaagua.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;

/** Widget 4×1: "💧 1,25 de 2,80 L", barra de progresso e dois botões de registro. */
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
        if (ids == null || ids.length == 0) return;
        m.updateAppWidget(ids, montar(c));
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
            Intent beber = new Intent(c, Acoes.class).setAction(Acoes.ACAO_BEBER)
                .putExtra(Acoes.EXTRA_ML, botoes[i]).putExtra(Acoes.EXTRA_ORIGEM, "widget");
            v.setOnClickPendingIntent(ids[i], PendingIntent.getBroadcast(c, 201 + i, beber,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        }
        Intent ida = new Intent(c, Acoes.class).setAction(Acoes.ACAO_IDA);
        v.setOnClickPendingIntent(R.id.widget_botao3, PendingIntent.getBroadcast(c, 205, ida,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        Intent abrir = new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pa = PendingIntent.getActivity(c, 210, abrir, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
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
