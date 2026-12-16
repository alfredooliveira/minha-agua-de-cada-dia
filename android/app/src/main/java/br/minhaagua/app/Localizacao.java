package br.minhaagua.app;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;

import java.util.function.Consumer;

/**
 * Localização do celular, só para escolher o banheiro de uma ida registrada sem tag.
 * A última posição fica guardada só no celular (fora da cópia de segurança).
 */
final class Localizacao {

    /** Uma posição vale por 15 minutos. */
    private static final long VALIDADE = 15L * 60 * 1000;
    private static final String PREFS = "localizacao";

    private Localizacao() { }

    static boolean permitida(Context c) {
        return c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || c.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    static double distancia(double lat1, double lng1, double lat2, double lng2) {
        float[] r = new float[1];
        Location.distanceBetween(lat1, lng1, lat2, lng2, r);
        return r[0];
    }

    private static void guardar(Context c, Location l) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
            .putString("lat", String.valueOf(l.getLatitude()))
            .putString("lng", String.valueOf(l.getLongitude()))
            .putFloat("precisao", l.hasAccuracy() ? l.getAccuracy() : 200f)
            .putLong("quando", l.getTime())
            .apply();
    }

    private static double[] comoVetor(Location l) {
        return new double[]{l.getLatitude(), l.getLongitude(), l.hasAccuracy() ? l.getAccuracy() : 200};
    }

    /** {lat, lng, precisão em metros} de até 15 minutos atrás, ou null. */
    static double[] recente(Context c) {
        if (!permitida(c)) return null;
        Location melhor = null;
        try {
            LocationManager lm = (LocationManager) c.getSystemService(Context.LOCATION_SERVICE);
            if (lm != null) for (String p : lm.getProviders(true)) {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && (melhor == null || l.getTime() > melhor.getTime())) melhor = l;
            }
        } catch (Exception e) { /* sem acesso agora (app em segundo plano): usa a guardada */ }
        long agora = System.currentTimeMillis();
        SharedPreferences sp = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long q = sp.getLong("quando", 0);
        if (q > 0 && (melhor == null || q > melhor.getTime()) && agora - q <= VALIDADE) {
            try {
                return new double[]{Double.parseDouble(sp.getString("lat", "")), Double.parseDouble(sp.getString("lng", "")), sp.getFloat("precisao", 200f)};
            } catch (Exception e) { return null; }
        }
        if (melhor != null && agora - melhor.getTime() <= VALIDADE) return comoVetor(melhor);
        return null;
    }

    /** Pede uma posição nova ao celular; responde em 'depois' (null se não deu), na linha principal. */
    @SuppressWarnings({"deprecation", "MissingPermission"})
    static void atualizar(Context c, Consumer<double[]> depois) {
        final Context app = c.getApplicationContext();
        if (!permitida(app)) { if (depois != null) depois.accept(null); return; }
        try {
            LocationManager lm = (LocationManager) app.getSystemService(Context.LOCATION_SERVICE);
            String prov = null;
            if (Build.VERSION.SDK_INT >= 31 && lm.hasProvider(LocationManager.FUSED_PROVIDER) && lm.isProviderEnabled(LocationManager.FUSED_PROVIDER))
                prov = LocationManager.FUSED_PROVIDER;
            else if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) prov = LocationManager.NETWORK_PROVIDER;
            else if (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)) prov = LocationManager.GPS_PROVIDER;
            if (prov == null) { if (depois != null) depois.accept(null); return; }
            if (Build.VERSION.SDK_INT >= 30) {
                lm.getCurrentLocation(prov, null, app.getMainExecutor(), l -> {
                    if (l != null) guardar(app, l);
                    if (depois != null) depois.accept(l == null ? null : comoVetor(l));
                });
            } else {
                lm.requestSingleUpdate(prov, new LocationListener() {
                    @Override public void onLocationChanged(Location l) {
                        guardar(app, l);
                        if (depois != null) depois.accept(comoVetor(l));
                    }
                    @Override public void onStatusChanged(String p, int s, Bundle b) { }
                    @Override public void onProviderEnabled(String p) { }
                    @Override public void onProviderDisabled(String p) { }
                }, Looper.getMainLooper());
            }
        } catch (Exception e) {
            if (depois != null) depois.accept(null);
        }
    }
}
