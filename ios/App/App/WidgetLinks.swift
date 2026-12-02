import UIKit

/// Links from the home-screen widgets (ios/App/HandwrittenWidgets).
/// - handwritestudio://lehrer?app=… : pause a running recording, then switch straight to the chosen app.
/// - handwritestudio://neu          : open a new blank document (picked up by the web app, see takePendingAction).
/// - handwritestudio://aufnahme     : open „Transkribieren“ (subject choice, then start).
enum WidgetLinks {
    /// Public link schemes of the apps the teacher button can switch to.
    private static let targets: [String: String] = [
        "goodnotes": "goodnotes://",
        "notes": "mobilenotes://",
        "freeform": "freeform://",
        "files": "shareddocuments://",
        "photos": "photos-redirect://",
    ]

    /// The notes app chosen in Handwritten (Einstellungen → Lehrer-Knopf); Goodnotes when nothing was chosen.
    static let teacherAppKey = "hs-teacher-app"
    static var teacherApp: String {
        get { UserDefaults.standard.string(forKey: teacherAppKey) ?? "goodnotes" }
        set { UserDefaults.standard.set(newValue, forKey: teacherAppKey) }
    }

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
            if let link = targets[app ?? teacherApp] ?? targets["goodnotes"], let target = URL(string: link) {
                // A moment later, once Handwritten is in front: iOS only opens other apps from the active app.
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { UIApplication.shared.open(target) }
            }
            return true
        case "neu":
            pendingAction = "new"
            return true
        case "aufnahme":
            pendingAction = "record"
            return true
        default:
            return false
        }
    }
}
