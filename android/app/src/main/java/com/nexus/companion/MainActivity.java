package com.nexus.companion;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.Reader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * NEXUS Android shell: a full-screen WebView that loads the web app from assets and
 * provides the native features the web page cannot do alone:
 *   • streaming HTTP to any AI provider (no CORS limits)
 *   • speech recognition (SpeechRecognizer) and read-aloud (TextToSpeech)
 *   • share sheet, and the system back button (closes sheets/screens first)
 * The JavaScript side talks to this class through window.NexusNative (see src/lib/native.ts)
 * and receives events through window.__nx(kind, id, a, b).
 */
public class MainActivity extends Activity {
    private static final String TAG = "NEXUS";
    private static final int REQ_MIC = 7;
    private static final String START_URL = "file:///android_asset/www/index.html";

    private WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final Map<String, HttpURLConnection> connections = new ConcurrentHashMap<>();

    private SpeechRecognizer recognizer;
    private String pendingSttLang;

    private TextToSpeech tts;
    private boolean ttsReady = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#07010F"));
        getWindow().setNavigationBarColor(Color.parseColor("#07010F"));

        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#07010F"));
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true); // localStorage: chats, API settings
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setTextZoom(100); // the app controls text size itself
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(android.webkit.ConsoleMessage m) {
                if (m.messageLevel() == android.webkit.ConsoleMessage.MessageLevel.ERROR) {
                    Log.w(TAG, "js: " + m.message());
                }
                return true;
            }
        });
        web.addJavascriptInterface(new Bridge(), "NexusNative");

        tts = new TextToSpeech(this, status -> {
            ttsReady = status == TextToSpeech.SUCCESS;
            if (ttsReady) {
                tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String utteranceId) { }
                    @Override public void onDone(String utteranceId) { emit("tts", utteranceId); }
                    @Override public void onError(String utteranceId) { emit("tts", utteranceId); }
                });
            }
        });

        web.loadUrl(START_URL);
    }

    /** System back: let the web app close its top-most sheet/screen first; exit only from home. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(window.__nexusBack && window.__nexusBack()) ? 'yes' : 'no'", value -> {
            if (value == null || !value.contains("yes")) {
                leaveApp();
            }
        });
    }

    private void leaveApp() {
        super.onBackPressed();
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
        if (recognizer != null) recognizer.cancel();
        if (tts != null) tts.stop();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        for (HttpURLConnection c : connections.values()) c.disconnect();
        connections.clear();
        if (recognizer != null) recognizer.destroy();
        if (tts != null) tts.shutdown();
        web.destroy();
        super.onDestroy();
    }

    /* ------------------------------------------------------------------ */
    /* events into JavaScript                                              */
    /* ------------------------------------------------------------------ */

    /** Calls window.__nx(kind, id, a, b) on the UI thread. Safe from any thread. */
    private void emit(String kind, String id) { emit(kind, id, null, null); }
    private void emit(String kind, String id, String a) { emit(kind, id, a, null); }

    private void emit(final String kind, final String id, final String a, final String b) {
        main.post(() -> {
            String js = "window.__nx && window.__nx(" + JSONObject.quote(kind) + "," + JSONObject.quote(id)
                    + "," + (a == null ? "undefined" : JSONObject.quote(a))
                    + "," + (b == null ? "undefined" : JSONObject.quote(b)) + ")";
            web.evaluateJavascript(js, null);
        });
    }

    /* ------------------------------------------------------------------ */
    /* the bridge object                                                   */
    /* ------------------------------------------------------------------ */

    public final class Bridge {

        /* ---- HTTP (streamed) ---- */
        @JavascriptInterface
        public void httpStart(final String id, final String method, final String url, final String headersJson, final String body) {
            new Thread(() -> streamRequest(id, method, url, headersJson, body), "nexus-http").start();
        }

        @JavascriptInterface
        public void httpAbort(String id) {
            HttpURLConnection c = connections.remove(id);
            if (c != null) c.disconnect();
        }

        /* ---- speech recognition ---- */
        @JavascriptInterface
        public boolean sttAvailable() {
            return SpeechRecognizer.isRecognitionAvailable(MainActivity.this);
        }

        @JavascriptInterface
        public void sttStart(final String lang) {
            runOnUiThread(() -> startRecognition(lang));
        }

        @JavascriptInterface
        public void sttStop() {
            runOnUiThread(() -> { if (recognizer != null) recognizer.stopListening(); });
        }

        @JavascriptInterface
        public void sttAbort() {
            runOnUiThread(() -> { if (recognizer != null) recognizer.cancel(); });
        }

        /* ---- read aloud ---- */
        @JavascriptInterface
        public void speak(final String id, final String text, final String lang, final double rate, final double volume) {
            runOnUiThread(() -> {
                if (!ttsReady) {
                    emit("tts", id);
                    return;
                }
                tts.setLanguage(Locale.forLanguageTag(lang));
                tts.setSpeechRate((float) Math.max(0.5, Math.min(2.0, rate)));
                android.os.Bundle params = new android.os.Bundle();
                params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, (float) Math.max(0, Math.min(1, volume)));
                tts.speak(text, TextToSpeech.QUEUE_ADD, params, id);
            });
        }

        @JavascriptInterface
        public void stopSpeaking() {
            runOnUiThread(() -> { if (tts != null) tts.stop(); });
        }

        /* ---- share / misc ---- */
        @JavascriptInterface
        public void shareText(final String title, final String text) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_SUBJECT, title);
                send.putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(send, title));
            });
        }

        @JavascriptInterface
        public String appVersion() {
            return "2.0.0";
        }
    }

    /* ------------------------------------------------------------------ */
    /* HTTP streaming                                                      */
    /* ------------------------------------------------------------------ */

    private void streamRequest(String id, String method, String url, String headersJson, String body) {
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL(url).openConnection();
            c.setConnectTimeout(20_000);
            c.setReadTimeout(120_000);
            c.setRequestMethod(method == null || method.isEmpty() ? "POST" : method);
            c.setUseCaches(false);
            JSONObject headers = new JSONObject(headersJson == null ? "{}" : headersJson);
            Iterator<String> keys = headers.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                c.setRequestProperty(k, headers.getString(k));
            }
            byte[] data = (body == null ? "" : body).getBytes(StandardCharsets.UTF_8);
            if (data.length > 0 && !"GET".equalsIgnoreCase(method)) {
                c.setDoOutput(true);
                c.setFixedLengthStreamingMode(data.length);
                try (OutputStream os = c.getOutputStream()) {
                    os.write(data);
                }
            }
            connections.put(id, c);
            int status = c.getResponseCode();
            String ct = c.getContentType() == null ? "" : c.getContentType();
            emit("http.res", id, String.valueOf(status), ct);

            InputStream is = status >= 400 ? c.getErrorStream() : c.getInputStream();
            if (is != null) {
                try (Reader r = new InputStreamReader(is, StandardCharsets.UTF_8)) {
                    char[] buf = new char[2048];
                    int n;
                    while ((n = r.read(buf)) != -1) {
                        emit("http.chunk", id, new String(buf, 0, n));
                    }
                }
            }
            emit("http.end", id);
        } catch (Exception e) {
            if (connections.containsKey(id)) Log.w(TAG, "http failed: " + e);
            emit("http.err", id, String.valueOf(e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage()));
        } finally {
            connections.remove(id);
            if (c != null) c.disconnect();
        }
    }

    /* ------------------------------------------------------------------ */
    /* speech recognition                                                  */
    /* ------------------------------------------------------------------ */

    private void startRecognition(String lang) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            emit("stt", "error", "unsupported");
            return;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingSttLang = lang;
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
            return;
        }
        if (recognizer == null) {
            recognizer = SpeechRecognizer.createSpeechRecognizer(this);
        }
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override public void onReadyForSpeech(android.os.Bundle params) { emit("stt", "start"); }
            @Override public void onBeginningOfSpeech() { }
            @Override public void onBufferReceived(byte[] buffer) { }
            @Override public void onEndOfSpeech() { }
            @Override public void onEvent(int eventType, android.os.Bundle params) { }

            @Override
            public void onRmsChanged(float rmsdB) {
                // roughly -2 … 10 dB for speech → 0 … 1 for the orb
                float v = Math.max(0f, Math.min(1f, (rmsdB + 2f) / 12f));
                emit("stt", "rms", String.valueOf(v));
            }

            @Override
            public void onPartialResults(android.os.Bundle partial) {
                String t = firstResult(partial);
                if (t != null && !t.isEmpty()) emit("stt", "partial", t);
            }

            @Override
            public void onResults(android.os.Bundle results) {
                emit("stt", "final", firstResult(results));
            }

            @Override
            public void onError(int error) {
                emit("stt", "error", sttErrorCode(error));
            }
        });

        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        i.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        recognizer.startListening(i);
    }

    private static String firstResult(android.os.Bundle b) {
        if (b == null) return "";
        List<String> list = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return list == null || list.isEmpty() ? "" : list.get(0).trim();
    }

    /** Maps Android's recogniser errors onto the codes the web app understands. */
    private static String sttErrorCode(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "no-speech";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "denied";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
                return "network";
            case 12: // ERROR_LANGUAGE_NOT_SUPPORTED
            case 13: // ERROR_LANGUAGE_UNAVAILABLE
                return "language";
            default:
                return "other";
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_MIC) {
            boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
            if (granted && pendingSttLang != null) {
                startRecognition(pendingSttLang);
            } else {
                emit("stt", "error", "denied");
            }
            pendingSttLang = null;
        }
    }
}
