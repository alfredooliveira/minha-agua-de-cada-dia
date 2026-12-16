package br.minhaagua.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.widget.Toast;

import java.util.Calendar;

/**
 * Recebe os toques nos botões do widget e da notificação ("+250 ml")
 * e a conferência automática de meia em meia hora.
 */
public class Acoes extends BroadcastReceiver {

    static final String ACAO_BEBER = "br.minhaagua.app.BEBER";
    static final String ACAO_CONFERIR = "br.minhaagua.app.CONFERIR";
    static final String ACAO_IDA = "br.minhaagua.app.IDA";
    static final String EXTRA_ML = "ml";
    static final String EXTRA_ORIGEM = "origem";

    @Override
    public void onReceive(Context c, Intent i) {
        String acao = i.getAction();
        if (ACAO_BEBER.equals(acao)) {
            int ml = i.getIntExtra(EXTRA_ML, 0);
            String origem = i.getStringExtra(EXTRA_ORIGEM);
            try {
                Banco b = Banco.de(c);
                b.registrar(ml, "agua", 0, "", origem == null ? "widget" : origem, System.currentTimeMillis());
                if ("notificacao".equals(origem)) Avisos.cancelar(c, Avisos.ID_LEMBRETE);
                Avisos.vibrar(c, 40);
                Toast.makeText(c, "💧 +" + ml + " ml · hoje " + Avisos.litros(b.aguaDeHoje()) + " de "
                    + Avisos.litros(b.metaAtual()) + " L", Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(c, "Não consegui registrar: " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        } else if (ACAO_IDA.equals(acao)) {
            try {
                Banco b = Banco.de(c);
                b.registrarIda(b.banheiroProvavel(), "widget", System.currentTimeMillis());
                Avisos.vibrar(c, 40);
                int[] n = b.idasDeHoje();
                Toast.makeText(c, "🚽 Ida registrada · " + n[0] + (n[0] == 1 ? " hoje" : " hoje") + (n[1] > 0 ? " (" + n[1] + " à noite)" : ""),
                    Toast.LENGTH_SHORT).show();
            } catch (Exception e) {
                Toast.makeText(c, "Não consegui registrar: " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        } else if (ACAO_CONFERIR.equals(acao)) {
            try { Avisos.conferir(c); } catch (Exception e) { }
            agendar(c);
        }
    }

    /** Marca a próxima conferência para a próxima hora cheia ou meia hora (05:00, 05:30, 06:00…). */
    static void agendar(Context c) {
        Calendar t = Calendar.getInstance();
        t.set(Calendar.SECOND, 0);
        t.set(Calendar.MILLISECOND, 0);
        if (t.get(Calendar.MINUTE) < 30) {
            t.set(Calendar.MINUTE, 30);
        } else {
            t.set(Calendar.MINUTE, 0);
            t.add(Calendar.HOUR_OF_DAY, 1);
        }
        Intent i = new Intent(c, Acoes.class).setAction(ACAO_CONFERIR);
        PendingIntent pi = PendingIntent.getBroadcast(c, 100, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, t.getTimeInMillis(), pi);
    }
}
