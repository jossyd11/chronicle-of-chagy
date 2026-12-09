package app.chronicleofchagy.diag

import android.annotation.SuppressLint
import android.app.Activity
import android.os.Bundle
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient
import app.chronicleofchagy.BootHooks

/**
 * Test builds only: a bare Android web view (no Capacitor, no plugins, not the game) that creates
 * a WebGL context and draws for a few seconds. Tells apart "the phone's web view or 3D fails"
 * from "the app's own parts fail". The result goes into the report.
 */
class WebViewTestActivity : Activity() {
    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        DiagApp.webTestFile(this).writeText("started ${java.util.Date()}\n")
        BootHooks.stage("webtest: create web view")
        val web = WebView(this)
        BootHooks.stage("webtest: web view created")
        web.settings.javaScriptEnabled = true
        web.addJavascriptInterface(Result(), "Diag")
        web.webChromeClient = object : WebChromeClient() {
            override fun onConsoleMessage(m: ConsoleMessage): Boolean {
                record("console ${m.messageLevel()} ${m.message()}")
                return true
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                record("RENDERER GONE crashed=${detail.didCrash()} priority=${detail.rendererPriorityAtExit()}")
                finish()
                return true
            }
        }
        setContentView(web)
        web.loadDataWithBaseURL("https://localhost/", PAGE, "text/html", "utf-8", null)
    }

    private fun record(line: String) {
        BootHooks.stage("webtest: $line")
        runCatching { DiagApp.webTestFile(this).appendText("$line\n") }
    }

    private inner class Result {
        @JavascriptInterface
        fun report(line: String) = record(line)
    }

    companion object {
        private const val PAGE = """<!doctype html><html><body style="margin:0;background:#05070d;color:#d8f6f2;font:16px sans-serif">
<canvas id="c" width="640" height="360" style="width:100%;display:block"></canvas><pre id="o" style="padding:12px;white-space:pre-wrap"></pre>
<script>
const o=document.getElementById('o');const say=(s)=>{o.textContent+=s+'\n';try{Diag.report(s)}catch(e){}};
say('user agent: '+navigator.userAgent);
const c=document.getElementById('c');
for(const k of ['webgl2','webgl']){try{const g=c.getContext(k,{antialias:true});if(!g){say(k+': not available');continue;}
const d=g.getExtension('WEBGL_debug_renderer_info');say(k+': OK renderer='+(d?g.getParameter(d.UNMASKED_RENDERER_WEBGL):g.getParameter(g.RENDERER))+' maxTexture='+g.getParameter(g.MAX_TEXTURE_SIZE));
const vs=g.createShader(g.VERTEX_SHADER);g.shaderSource(vs,'attribute vec2 p;uniform float t;void main(){float a=t;gl_Position=vec4(p.x*cos(a)-p.y*sin(a),p.x*sin(a)+p.y*cos(a),0.,1.);}');g.compileShader(vs);
const fs=g.createShader(g.FRAGMENT_SHADER);g.shaderSource(fs,'precision mediump float;void main(){gl_FragColor=vec4(.1,.89,.79,1.);}');g.compileShader(fs);
const pr=g.createProgram();g.attachShader(pr,vs);g.attachShader(pr,fs);g.linkProgram(pr);g.useProgram(pr);
const b=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,b);g.bufferData(g.ARRAY_BUFFER,new Float32Array([0,.7,-.6,-.5,.6,-.5]),g.STATIC_DRAW);
const l=g.getAttribLocation(pr,'p');g.enableVertexAttribArray(l);g.vertexAttribPointer(l,2,g.FLOAT,false,0,0);const u=g.getUniformLocation(pr,'t');
let n=0;const t0=performance.now();(function f(){g.clearColor(.02,.03,.05,1);g.clear(g.COLOR_BUFFER_BIT);g.uniform1f(u,(performance.now()-t0)/500);g.drawArrays(g.TRIANGLES,0,3);n++;
if(performance.now()-t0<4000)requestAnimationFrame(f);else say('drew '+n+' frames in 4 s: 3D WORKS. Go back and start the game.');})();
break;}catch(e){say(k+' error: '+e);}}
</script></body></html>"""
    }
}
