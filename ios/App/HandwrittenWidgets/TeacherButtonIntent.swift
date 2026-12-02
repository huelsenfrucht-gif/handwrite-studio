import AppIntents
import Foundation
#if !WIDGET_EXTENSION
import UIKit
#endif

/// Shared by the app and the widget extension (both targets compile this file).
/// The choice of app lives in the shared app group, so the widget and Control Center know it too.
enum TeacherTarget {
    static let group = "group.de.vonhuelsen.handwritten"
    static let key = "hs-teacher-app"
    /// "none" = only pause the recording and stay in the current app.
    static let none = "none"
    /// Public link schemes of the apps the teacher button can switch to (ids shared with src/native.ts).
    static let schemes: [String: String] = [
        "goodnotes": "goodnotes://", "notes": "mobilenotes://", "freeform": "freeform://", "files": "shareddocuments://",
        "photos": "photos-redirect://", "calendar": "calshow://", "reminders": "x-apple-reminderkit://", "books": "ibooks://",
        "music": "music://", "mail": "message://", "messages": "messages://", "maps": "maps://",
        "onenote": "onenote://", "word": "ms-word://", "powerpoint": "ms-powerpoint://", "teams": "msteams://",
        "googledocs": "googledocs://", "googledrive": "googledrive://", "youtube": "youtube://",
    ]
    private static var store: UserDefaults { UserDefaults(suiteName: group) ?? .standard }
    static var app: String {
        get { store.string(forKey: key) ?? UserDefaults.standard.string(forKey: key) ?? "goodnotes" }
        set { store.set(newValue, forKey: key); UserDefaults.standard.set(newValue, forKey: key) }
    }
    static var url: URL? { schemes[app].flatMap(URL.init(string:)) }
    static var opensApp: Bool { app != none }
}

/// Pauses a running recording without bringing Handwritten to the front: a LiveActivityIntent runs in the
/// app's own process (in the background), where the recording lives. Used when "Keine App" is chosen.
struct PauseRecordingIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Aufnahme pausieren"
    static var description = IntentDescription("Pausiert die laufende Aufnahme. Du bleibst in der App, in der du gerade bist.")
    static var isDiscoverable = false
    init() {}
    func perform() async throws -> some IntentResult {
        #if !WIDGET_EXTENSION
        LectureSession.shared.pause(reason: "user")
        #endif
        return .result()
    }
}

/// Pauses the recording (in the app's process, without showing Handwritten) and opens the chosen app.
@available(iOS 18.0, *)
struct TeacherButtonIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Lehrer-Knopf"
    static var description = IntentDescription("Pausiert die Aufnahme und öffnet sofort deine Notiz-App.")
    static var isDiscoverable = false
    init() {}
    func perform() async throws -> some IntentResult & OpensIntent {
        #if !WIDGET_EXTENSION
        LectureSession.shared.pause(reason: "user")
        #endif
        // "Keine App" chosen: open Handwritten itself (the Control Center button cannot stay put; "Aufnahme pausieren" can).
        return .result(opensIntent: OpenURLIntent(TeacherTarget.url ?? URL(string: "handwritestudio://lehrer")!))
    }
}
