package com.katinails.app;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Spike T-04, prueba 31: complemento propio, registrado antes de crear el puente.
        registerPlugin(TrustedClockPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
