package com.katinails.app;

import android.os.SystemClock;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Spike T-04, prueba 31: reloj que no cambia al tocar la hora del teléfono.
 * elapsedRealtime sigue contando con la app cerrada y se reinicia al apagar el teléfono;
 * BOOT_COUNT dice si hubo un reinicio entre dos lecturas.
 */
@CapacitorPlugin(name = "TrustedClock")
public class TrustedClockPlugin extends Plugin {

    @PluginMethod
    public void now(PluginCall call) {
        JSObject result = new JSObject();
        result.put("elapsedRealtime", SystemClock.elapsedRealtime());
        result.put("bootCount", Settings.Global.getInt(getContext().getContentResolver(), Settings.Global.BOOT_COUNT, -1));
        result.put("wallClock", System.currentTimeMillis());
        call.resolve(result);
    }
}
