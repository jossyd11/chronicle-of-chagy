import UIKit
import Capacitor

/// The game's screen on iPhone and iPad: full screen and sideways, like the Android app.
/// No status bar, the home indicator fades away, the first swipe from an edge goes to the game
/// (a second swipe reaches the system), and the screen stays on while the game is open.
class GameViewController: CAPBridgeViewController {
    override var prefersStatusBarHidden: Bool { true }
    override var prefersHomeIndicatorAutoHidden: Bool { true }
    override var preferredScreenEdgesDeferringSystemGestures: UIRectEdge { .all }
    override var supportedInterfaceOrientations: UIInterfaceOrientationMask { .landscape }
    override var preferredInterfaceOrientationForPresentation: UIInterfaceOrientation { .landscapeRight }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = UIColor(red: 0.02, green: 0.027, blue: 0.05, alpha: 1)
        webView?.isOpaque = false
        webView?.backgroundColor = view.backgroundColor
        // the game draws edge to edge and keeps its own controls clear of the notch (CSS safe-area insets)
        webView?.scrollView.contentInsetAdjustmentBehavior = .never
        webView?.scrollView.isScrollEnabled = false
        webView?.scrollView.bounces = false
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        UIApplication.shared.isIdleTimerDisabled = true
        setNeedsUpdateOfHomeIndicatorAutoHidden()
        setNeedsUpdateOfScreenEdgesDeferringSystemGestures()
    }
}
