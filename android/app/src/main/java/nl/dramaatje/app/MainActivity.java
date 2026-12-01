package nl.dramaatje.app;

import android.os.Bundle;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import androidx.lifecycle.Lifecycle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Android kills the WebView's page process when memory runs low (or when the WebView updates). By default
        // the WebView then takes the whole app down the next time it wakes, and a reminder alarm is exactly what
        // wakes it, so the reminder was lost before it could be shown. Handle it instead: rebuild the screen if
        // it's in front, close it if it isn't. The app process stays alive and the reminder still pops up.
        bridge.addWebViewListener(new WebViewListener() {
            @Override
            public boolean onRenderProcessGone(WebView webView, RenderProcessGoneDetail detail) {
                if (!isFinishing()) {
                    if (getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) recreate();
                    else finish();
                }
                return true;
            }
        });
    }
}
