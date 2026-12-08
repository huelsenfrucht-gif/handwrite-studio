package de.vonhuelsen.handwritten;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import java.io.InputStream;
import java.io.OutputStream;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android counterpart of ios/App/App/HandwriteNativePlugin.swift, with only what the Android app uses
 * (src/native.ts, src/nativeAds.ts). Vision, widgets, sharing and „Mitschreiben“ are iOS only.
 */
@CapacitorPlugin(name = "HandwriteNative")
public class HandwriteNativePlugin extends Plugin {

    /**
     * Where this build comes from, so ads are right without a build switch that could be forgotten:
     * - distribution: "debug" (Android Studio/Gradle debug build: Google's test ads) or "play" (release: real ads)
     * - storageConsent: TCF purpose 1 ("store/access information on a device") from Google's consent form; absent outside the EU form.
     */
    @PluginMethod
    public void adContext(PluginCall call) {
        JSObject result = new JSObject();
        boolean debug = (getContext().getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        result.put("distribution", debug ? "debug" : "play");
        // Google's consent form writes the TCF strings into the app's default preferences.
        SharedPreferences prefs = getContext().getSharedPreferences(getContext().getPackageName() + "_preferences", Context.MODE_PRIVATE);
        String purposes = prefs.getString("IABTCF_PurposeConsents", "");
        if (purposes != null && !purposes.isEmpty()) result.put("storageConsent", purposes.charAt(0) == '1');
        call.resolve(result);
    }

    /**
     * „Speichern unter“ (Android's own save dialog): copies a file the app has written to its cache
     * (src/export.ts) to a place the user picks, e.g. „Downloads“. Used for backups, because Android's
     * share sheet has no „save on this device“. Resolves { saved: false } when the user cancels.
     */
    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name", "Handwritten");
        String mime = call.getString("mime", "application/octet-stream");
        if (call.getString("uri") == null) { call.reject("uri fehlt"); return; }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mime);
        intent.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, intent, "saveFileResult");
    }

    @ActivityCallback
    private void saveFileResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null || data.getData() == null) {
            JSObject r = new JSObject();
            r.put("saved", false);
            call.resolve(r);
            return;
        }
        Uri target = data.getData();
        Uri source = Uri.parse(call.getString("uri"));
        new Thread(() -> {
            try (InputStream in = getContext().getContentResolver().openInputStream(source);
                 OutputStream out = getContext().getContentResolver().openOutputStream(target, "wt")) {
                if (in == null || out == null) throw new java.io.IOException("Datei konnte nicht gespeichert werden.");
                byte[] buffer = new byte[64 * 1024];
                int n;
                while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
                JSObject r = new JSObject();
                r.put("saved", true);
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Datei konnte nicht gespeichert werden.");
            }
        }).start();
    }
}
