import UIKit

/// Links from the home-screen widgets (ios/App/HandwrittenWidgets).
/// - handwritestudio://lehrer?app=… : pause a running recording, then switch to the chosen app (iOS 17; from iOS 18
///   the widget and Control Center use TeacherButtonIntent / PauseRecordingIntent and never show Handwritten).
/// - handwritestudio://neu          : open a new blank document (picked up by the web app, see takePendingAction).
/// - handwritestudio://aufnahme     : open „Transkribieren“ (subject choice, then start).
/// - handwritestudio://weiter       : continue a paused recording (widget on iPadOS 17–25; from 26 ResumeRecordingIntent).
enum WidgetLinks {
    /// An action the web app still has to carry out ("new"); taken once by HandwriteNativePlugin.takePendingAction.
    static var pendingAction: String?

    /// Opens another app a moment later, once Handwritten is in front: iOS only opens other apps from the active app.
    static func openSoon(_ target: URL) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) {
            UIApplication.shared.open(target) { ok in log("Lehrer-Knopf: \(target.absoluteString) geöffnet: \(ok)") }
        }
    }

    /// Handles a widget link. Returns false for every other link, which then goes to Capacitor as before.
    @discardableResult
    static func handle(_ url: URL) -> Bool {
        guard url.scheme == "handwritestudio" else { return false }
        switch url.host {
        case "lehrer":
            // Pausing first: the recording stays safe and can be resumed later in Handwritten.
            LectureSession.shared.pause(reason: "user")
            let app = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first { $0.name == "app" }?.value ?? TeacherTarget.app
            if app != TeacherTarget.none, let link = TeacherTarget.schemes[app], let target = URL(string: link) { openSoon(target) }
            return true
        case "weiter":
            // Handwritten is coming to the front, so the microphone may start again.
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { try? LectureSession.shared.resume() }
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
