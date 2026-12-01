import UIKit

/// Links from the home-screen widgets (ios/App/HandwrittenWidgets).
/// - handwritestudio://lehrer?app=… : pause a running recording, then switch straight to the chosen app.
/// - handwritestudio://neu          : open a new blank document (picked up by the web app, see takePendingAction).
enum WidgetLinks {
    /// Public link schemes of the apps the teacher button can switch to.
    private static let targets: [String: String] = [
        "goodnotes": "goodnotes://",
        "notes": "mobilenotes://",
        "freeform": "freeform://",
        "files": "shareddocuments://",
        "photos": "photos-redirect://",
    ]

    /// An action the web app still has to carry out ("new"); taken once by HandwriteNativePlugin.takePendingAction.
    static var pendingAction: String?

    /// Handles a widget link. Returns false for every other link, which then goes to Capacitor as before.
    @discardableResult
    static func handle(_ url: URL) -> Bool {
        guard url.scheme == "handwritestudio" else { return false }
        switch url.host {
        case "lehrer":
            // Pausing first: the recording stays safe and can be resumed later in Handwritten.
            LectureSession.shared.pause(reason: "user")
            let app = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "app" }?.value
            if let link = targets[app ?? "goodnotes"], let target = URL(string: link) {
                DispatchQueue.main.async { UIApplication.shared.open(target) }
            }
            return true
        case "neu":
            pendingAction = "new"
            return true
        default:
            return false
        }
    }
}
