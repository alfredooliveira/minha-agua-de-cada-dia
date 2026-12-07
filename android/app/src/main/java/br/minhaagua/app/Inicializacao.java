package br.minhaagua.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Celular ligou, app atualizou ou relógio mudou: remarca a conferência e atualiza o widget. */
public class Inicializacao extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(a) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)
            && !Intent.ACTION_TIME_CHANGED.equals(a) && !Intent.ACTION_TIMEZONE_CHANGED.equals(a)) return;
        Acoes.agendar(c);
        try { Widget.atualizarTodos(c); } catch (Exception e) { }
    }
}
