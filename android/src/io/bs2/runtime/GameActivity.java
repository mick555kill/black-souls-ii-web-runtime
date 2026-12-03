package io.bs2.runtime;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.webkit.*;
import android.view.View;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

public class GameActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile List<Uri> documents = Collections.emptyList();
    private volatile byte[] catalog = new byte[0];
    private ValueCallback<Uri[]> upload;
    private String saveText;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        setContentView(web);
        web.setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest r) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest r) {
                try { return serve(r.getUrl()); }
                catch (Exception e) { return new WebResourceResponse("text/plain", "UTF-8", 404, "Unavailable", null, new ByteArrayInputStream(new byte[0])); }
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView w, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (upload != null) upload.onReceiveValue(null);
                upload = callback;
                startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE), 2);
                return true;
            }
        });
        web.addJavascriptInterface(new Picker(), "AndroidFiles");
        web.loadUrl("https://" + HOST + "/index.html");
    }
    public class Picker {
        @JavascriptInterface public void chooseFolder() {
            runOnUiThread(() -> startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE), 1));
        }
        @JavascriptInterface public void exportSave(String name, String json) {
            runOnUiThread(() -> {
                saveText = json;
                startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
                    .addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE, name), 3);
            });
        }
    }
    private void status(String message) {
        runOnUiThread(() -> web.evaluateJavascript("document.querySelector('#status').textContent=" + JSONObject.quote(message), null));
    }
    private void saveStatus(String message) {
        runOnUiThread(() -> web.evaluateJavascript("document.querySelector('#save-transfer-status').textContent=" + JSONObject.quote(message), null));
    }
    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == 2 && upload != null) {
            upload.onReceiveValue(uri == null ? null : new Uri[]{uri});
            upload = null;
        } else if (request == 3) {
            String json = saveText;
            saveText = null;
            if (uri == null) saveStatus("Export canceled");
            if (uri != null && json != null) worker.execute(() -> {
                try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                    out.write(json.getBytes("UTF-8"));
                } catch (Exception e) { saveStatus("Could not export save: " + e.getMessage()); return; }
                saveStatus("Save exported");
            });
        } else if (request == 1 && uri != null) {
            status("Reading game folder…");
            worker.execute(() -> {
                try {
                    List<Uri> files = new ArrayList<>();
                    JSONArray info = new JSONArray();
                    scan(uri, DocumentsContract.getTreeDocumentId(uri), "", files, info);
                    documents = files;
                    catalog = info.toString().getBytes("UTF-8");
                    runOnUiThread(() -> web.evaluateJavascript("startAndroidFolder().catch(e=>document.querySelector('#status').textContent=e.message)", null));
                } catch (Exception e) { status("Could not open folder: " + e.getMessage()); }
            });
        }
    }
    private void scan(Uri tree, String parent, String prefix, List<Uri> files, JSONArray info) throws Exception {
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parent);
        String[] columns = {Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED};
        try (Cursor rows = getContentResolver().query(children, columns, null, null, null)) {
            if (rows == null) throw new IOException("Folder unavailable");
            while (rows.moveToNext()) {
                String id = rows.getString(0), path = prefix + rows.getString(1);
                if (Document.MIME_TYPE_DIR.equals(rows.getString(2))) scan(tree, id, path + "/", files, info);
                else {
                    info.put(new JSONArray().put(files.size()).put(path).put(rows.getLong(3)).put(rows.getLong(4)));
                    files.add(DocumentsContract.buildDocumentUriUsingTree(tree, id));
                }
            }
        }
    }
    private WebResourceResponse serve(Uri uri) throws Exception {
        if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost())) throw new IOException();
        String path = uri.getPath();
        if (path.equals("/catalog")) return new WebResourceResponse("application/json", "UTF-8", new ByteArrayInputStream(catalog));
        if (path.startsWith("/document/")) {
            Uri file = documents.get(Integer.parseInt(path.substring(10)));
            long start = Long.parseLong(uri.getQueryParameter("start")), end = Long.parseLong(uri.getQueryParameter("end"));
            if (start < 0 || end < start || end - start > 64L * 1024 * 1024) throw new IOException("Invalid range");
            byte[] bytes = new byte[(int)(end - start)];
            try (InputStream stream = getContentResolver().openInputStream(file)) {
                long remaining = start;
                while (remaining > 0) {
                    long skipped = stream.skip(remaining);
                    if (skipped == 0) { if (stream.read() < 0) throw new EOFException(); skipped = 1; }
                    remaining -= skipped;
                }
                new DataInputStream(stream).readFully(bytes);
            }
            return new WebResourceResponse("application/octet-stream", null, new ByteArrayInputStream(bytes));
        }
        if (path.contains("..")) throw new IOException();
        String mime = path.endsWith(".js") ? "application/javascript" : path.endsWith(".html") ? "text/html" : path.endsWith(".ttf") ? "font/ttf" : "application/octet-stream";
        return new WebResourceResponse(mime, null, getAssets().open(path.substring(1)));
    }
    @Override protected void onDestroy() { worker.shutdownNow(); web.destroy(); super.onDestroy(); }
}
