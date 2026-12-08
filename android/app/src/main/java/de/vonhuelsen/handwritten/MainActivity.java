package de.vonhuelsen.handwritten;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // The app's own small plugin (only what Android needs: where the build comes from, for test ads).
        registerPlugin(HandwriteNativePlugin.class);
        super.onCreate(savedInstanceState);
        // Back button/gesture: the web app closes what is open (src/androidBack.ts). When nothing is open,
        // the app only goes to the background, so a document being saved is never cut off.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) { moveTaskToBack(true); return; }
                getBridge().getWebView().evaluateJavascript("window.hsBack ? window.hsBack() : false", value -> {
                    if (!"true".equals(value)) moveTaskToBack(true);
                });
            }
        });
    }
}
