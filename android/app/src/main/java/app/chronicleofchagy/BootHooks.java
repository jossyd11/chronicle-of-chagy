package app.chronicleofchagy;

/**
 * Start-up markers for test builds. Release builds leave {@link #listener} null, so every call is a
 * no-op there; the debug and staging builds' crash reporter (src/diag) records them, so a report
 * says how far the app got before it stopped.
 */
public final class BootHooks {
    public interface Listener {
        void stage(String what);

        void console(String line);
    }

    public static volatile Listener listener;

    private BootHooks() {}

    public static void stage(String what) {
        Listener l = listener;
        if (l != null) l.stage(what);
    }

    public static void console(String line) {
        Listener l = listener;
        if (l != null) l.console(line);
    }

    public static boolean recording() {
        return listener != null;
    }
}
