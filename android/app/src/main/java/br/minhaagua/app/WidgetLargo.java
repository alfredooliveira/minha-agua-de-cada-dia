package br.minhaagua.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;

/** Widget largo (4×2): água, ritmo, sequência, idas ao banheiro e três botões. O desenho fica em Widget.montarLargo. */
public class WidgetLargo extends AppWidgetProvider {

    @Override
    public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        m.updateAppWidget(ids, Widget.montarLargo(c));
        Acoes.agendar(c);
    }
}
