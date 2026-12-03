import os

PKG_PATH = "android/app/src/main/java/kz/nomadfit/assistant"
os.makedirs(PKG_PATH, exist_ok=True)

listener_java = """package kz.nomadfit.assistant;

import android.app.Notification;
import android.content.Context;
import android.content.SharedPreferences;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public class KaspiNotificationListener extends NotificationListenerService {

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        String pkg = sbn.getPackageName() != null ? sbn.getPackageName() : "";
        Notification notif = sbn.getNotification();
        if (notif.extras == null) return;

        CharSequence cTitle = notif.extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence cText = notif.extras.getCharSequence(Notification.EXTRA_TEXT);
        CharSequence cBig = notif.extras.getCharSequence(Notification.EXTRA_BIG_TEXT);

        String title = cTitle != null ? cTitle.toString() : "";
        String text = cText != null ? cText.toString() : "";
        String bigText = cBig != null ? cBig.toString() : text;
        String full = (title + " " + bigText).trim();
        if (full.isEmpty()) return;

        String lowerPkg = pkg.toLowerCase();
        String lowerFull = full.toLowerCase();

        boolean isKaspi = lowerPkg.contains("kaspi") || lowerFull.contains("kaspi") || lowerFull.contains("\\u20B8");
        if (!isKaspi) return;

        boolean isExpense = lowerFull.contains("покупк") || lowerFull.contains("оплат")
                || lowerFull.contains("списан") || lowerFull.contains("перевод клиенту")
                || lowerFull.contains("снятие") || lowerFull.contains("платеж") || lowerFull.contains("платёж");
        boolean isIncome = lowerFull.contains("пополнен") || lowerFull.contains("перевод от")
                || lowerFull.contains("зачислен") || lowerFull.contains("возврат") || lowerFull.contains("поступ");

        if (!isExpense && !isIncome) return;

        String spaceClass = "[\\\\s" + (char) 160 + "]";
        Pattern pattern = Pattern.compile("(\\\\d" + spaceClass + "{0,10}(?:[.,]\\\\d{1,2})?)\\\\s*(?:\\u20B8|тг|kzt)?", Pattern.CASE_INSENSITIVE);
        Matcher matcher = pattern.matcher(full);
        int amount = 0;
        while (matcher.find()) {
            String rawNum = matcher.group(1);
            if (rawNum == null) continue;
            rawNum = rawNum.replaceAll(spaceClass, "").replace(",", ".");
            try {
                int parsed = (int) Math.round(Double.parseDouble(rawNum));
                if (parsed >= 50) {
                    amount = parsed;
                    break;
                }
            } catch (Exception ignored) {
            }
        }
        if (amount <= 0) return;

        SharedPreferences prefs = getSharedPreferences("kaspi_bridge_prefs", Context.MODE_PRIVATE);
        String existingRaw = prefs.getString("pending_events", "[]");
        JSONArray arr;
        try {
            arr = new JSONArray(existingRaw);
        } catch (Exception e) {
            arr = new JSONArray();
        }

        long now = System.currentTimeMillis();
        for (int i = 0; i < arr.length(); i++) {
            JSONObject item = arr.optJSONObject(i);
            if (item != null && item.optInt("amount") == amount && Math.abs(now - item.optLong("ts")) < 15000L) {
                return;
            }
        }

        try {
            JSONObject obj = new JSONObject();
            obj.put("id", String.valueOf(now));
            obj.put("type", (isIncome && !isExpense) ? "income" : "expense");
            obj.put("amount", amount);
            obj.put("note", full.length() > 120 ? full.substring(0, 120) : full);
            obj.put("ts", now);
            arr.put(obj);
            prefs.edit().putString("pending_events", arr.toString()).apply();
        } catch (Exception ignored) {
        }
    }
}
"""

with open(os.path.join(PKG_PATH, "KaspiNotificationListener.java"), "w", encoding="utf-8") as f:
    f.write(listener_java)

plugin_java = """package kz.nomadfit.assistant;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.Settings;
import android.text.TextUtils;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "KaspiBridge")
public class KaspiBridgePlugin extends Plugin {

    @PluginMethod
    public void popPending(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences("kaspi_bridge_prefs", Context.MODE_PRIVATE);
        String raw = prefs.getString("pending_events", "[]");
        prefs.edit().putString("pending_events", "[]").apply();
        JSObject ret = new JSObject();
        ret.put("events", raw != null ? raw : "[]");
        call.resolve(ret);
    }

    @PluginMethod
    public void isPermissionGranted(call: PluginCall) {
        Context ctx = getContext();
        String pkgName = ctx.getPackageName();
        String flat = Settings.Secure.getString(ctx.getContentResolver(), "enabled_notification_listeners");
        boolean enabled = false;
        if (!TextUtils.isEmpty(flat)) {
            String[] names = flat.split(":");
            for (String name : names) {
                ComponentName cn = ComponentName.unflattenFromString(name);
                if (cn != null && TextUtils.equals(pkgName, cn.getPackageName())) {
                    enabled = true;
                    break;
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("granted", enabled);
        call.resolve(ret);
    }

    @PluginMethod
    public void openNotificationSettings(call: PluginCall) {
        Context ctx = getContext();
        Intent intent = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(intent);
        call.resolve();
    }
}
"""

with open(os.path.join(PKG_PATH, "KaspiBridgePlugin.java"), "w", encoding="utf-8") as f:
    f.write(plugin_java)

main_act_path = os.path.join(PKG_PATH, "MainActivity.java")
main_java = """package kz.nomadfit.assistant;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KaspiBridgePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
"""
with open(main_act_path, "w", encoding="utf-8") as f:
    f.write(main_java)

manifest_path = "android/app/src/main/AndroidManifest.xml"
if os.path.exists(manifest_path):
    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = f.read()

    perms = ""
    if "RECORD_AUDIO" not in manifest:
        perms += '    <uses-permission android:name="android.permission.RECORD_AUDIO" />\n'
    if "POST_NOTIFICATIONS" not in manifest:
        perms += '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n'
    if "SCHEDULE_EXACT_ALARM" not in manifest:
        perms += '    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />\n'

    manifest = manifest.replace("<application", perms + "<application", 1)

    service_xml = """
        <service
            android:name=".KaspiNotificationListener"
            android:label="CoachAssistant Kaspi Reader"
            android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"
            android:exported="true">
            <intent-filter>
                <action android:name="android.service.notification.NotificationListenerService" />
            </intent-filter>
        </service>
    </application>"""

    if "KaspiNotificationListener" not in manifest:
        manifest = manifest.replace("</application>", service_xml, 1)

    with open(manifest_path, "w", encoding="utf-8") as f:
        f.write(manifest)

print("Native Kaspi Java bridge configured successfully.")
