import os
import re

PKG_PATH = "android/app/src/main/java/kz/nomadfit/assistant"
os.makedirs(PKG_PATH, exist_ok=True)

# 1. Нативный сервис чтения уведомлений из шторки (NotificationListenerService)
listener_kt = """package kz.nomadfit.assistant

import android.app.Notification
import android.content.Context
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import org.json.JSONArray
import org.json.JSONObject
import java.util.regex.Pattern

class KaspiNotificationListener : NotificationListenerService() {

    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        if (sbn == null) return
        val pkg = sbn.packageName ?: return
        val extras = sbn.notification?.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString() ?: ""
        val text = extras.getCharSequence(Notification.EXTRA_TEXT)?.toString() ?: ""
        val bigText = extras.getCharSequence(Notification.EXTRA_BIG_TEXT)?.toString() ?: text
        val full = "$title $bigText".trim()
        if (full.isEmpty()) return

        val lowerPkg = pkg.lowercase()
        val lowerFull = full.lowercase()

        // Фильтруем Kaspi или уведомления с тенге / суммами оплаты и перевода
        val isKaspi = lowerPkg.contains("kaspi") || lowerFull.contains("kaspi") || lowerFull.contains("₸")
        if (!isKaspi) return

        val isExpense = lowerFull.contains("покупк") || lowerFull.contains("оплат") ||
            lowerFull.contains("списан") || lowerFull.contains("перевод клиенту") ||
            lowerFull.contains("снятие") || lowerFull.contains("платеж") || lowerFull.contains("платёж")
        val isIncome = lowerFull.contains("пополнен") || lowerFull.contains("перевод от") ||
            lowerFull.contains("зачислен") || lowerFull.contains("возврат") || lowerFull.contains("поступ")

        if (!isExpense && !isIncome) return

        val matcher = Pattern.compile("(\\\\d[\\\\d\\\\s\\\\u00A0]{0,10}(?:[.,]\\\\d{1,2})?)\\\\s*(?:₸|тг|kzt)?", Pattern.CASE_INSENSITIVE).matcher(full)
        var amount = 0
        while (matcher.find()) {
            val rawNum = matcher.group(1)?.replace("[\\\\s\\\\u00A0]".toRegex(), "")?.replace(",", ".") ?: ""
            val parsed = rawNum.toDoubleOrNull()?.toInt() ?: 0
            if (parsed >= 50) {
                amount = parsed
                break
            }
        }
        if (amount <= 0) return

        val prefs = getSharedPreferences("kaspi_bridge_prefs", Context.MODE_PRIVATE)
        val existingRaw = prefs.getString("pending_events", "[]") ?: "[]"
        val arr = try { JSONArray(existingRaw) } catch (e: Exception) { JSONArray() }

        // Антидубль по времени и сумме в пределах 15 секунд
        val now = System.currentTimeMillis()
        for (i in 0 until arr.length()) {
            val item = arr.optJSONObject(i) ?: continue
            if (item.optInt("amount") == amount && Math.abs(now - item.optLong("ts")) < 15000L) {
                return
            }
        }

        val obj = JSONObject()
        obj.put("id", now.toString())
        obj.put("type", if (isIncome && !isExpense) "income" else "expense")
        obj.put("amount", amount)
        obj.put("note", full.take(120))
        obj.put("ts", now)
        arr.put(obj)

        prefs.edit().putString("pending_events", arr.toString()).apply()
    }
}
"""

with open(os.path.join(PKG_PATH, "KaspiNotificationListener.kt"), "w", encoding="utf-8") as f:
    f.write(listener_kt)

# 2. Capacitor Plugin для передачи накопленных пушей в React и открытия настроек
plugin_kt = """package kz.nomadfit.assistant

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.provider.Settings
import android.text.TextUtils
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

@CapacitorPlugin(name = "KaspiBridge")
class KaspiBridgePlugin : Plugin() {

    @PluginMethod
    fun popPending(call: PluginCall) {
        val prefs = context.getSharedPreferences("kaspi_bridge_prefs", Context.MODE_PRIVATE)
        val raw = prefs.getString("pending_events", "[]") ?: "[]"
        prefs.edit().putString("pending_events", "[]").apply()
        val ret = JSObject()
        ret.put("events", raw)
        call.resolve(ret)
    }

    @PluginMethod
    fun isPermissionGranted(call: PluginCall) {
        val pkgName = context.packageName
        val flat = Settings.Secure.getString(context.contentResolver, "enabled_notification_listeners")
        var enabled = false
        if (!TextUtils.isEmpty(flat)) {
            val names = flat.split(":")
            for (name in names) {
                val cn = ComponentName.unflattenFromString(name)
                if (cn != null && TextUtils.equals(pkgName, cn.packageName)) {
                    enabled = true
                    break
                }
            }
        }
        val ret = JSObject()
        ret.put("granted", enabled)
        call.resolve(ret)
    }

    @PluginMethod
    fun openNotificationSettings(call: PluginCall) {
        val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
        call.resolve()
    }
}
"""

with open(os.path.join(PKG_PATH, "KaspiBridgePlugin.kt"), "w", encoding="utf-8") as f:
    f.write(plugin_kt)

# 3. Регистрация плагина в MainActivity
main_act_path = os.path.join(PKG_PATH, "MainActivity.java")
if os.path.exists(main_act_path):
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

# 4. Обновление AndroidManifest.xml (разрешение на уведомления и службу NotificationListenerService)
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

print("Native Kaspi bridge configured successfully.")
