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
    /// Apps that iPadOS refuses to open straight from a widget or Control Center (tested: Goodnotes).
    /// Handwritten opens them itself, right after pausing (it flashes up for a moment).
    static let viaHandwritten: Set<String> = ["goodnotes"]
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
/// Handwritten itself never comes to the front, also not for Goodnotes.
@available(iOS 18.0, *)
struct TeacherButtonIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Lehrer-Knopf"
    static var description = IntentDescription("Pausiert die Aufnahme und öffnet sofort deine Notiz-App.")
    static var isDiscoverable = false
    @available(iOS 26.0, *)
    static var supportedModes: IntentModes { [.background, .foreground(.dynamic)] }
    init() {}
    func perform() async throws -> some IntentResult & OpensIntent {
        // Older iPadOS: open the app directly (for "Keine App": Handwritten itself).
        var link = TeacherTarget.url ?? URL(string: "handwritestudio://lehrer")!
        #if !WIDGET_EXTENSION
        LectureSession.shared.pause(reason: "user")
        if #available(iOS 26.0, *), TeacherTarget.viaHandwritten.contains(TeacherTarget.app) {
            // Goodnotes: Handwritten comes to the front and opens it at once.
            try await continueInForeground(nil, alwaysConfirm: false)
            if let target = TeacherTarget.url { await MainActor.run { WidgetLinks.openSoon(target) } }
            link = URL(string: "handwritestudio://lehrer?app=none")!
        }
        #endif
        return .result(opensIntent: OpenURLIntent(link))
    }
}

/// Marks the current moment of a running recording as important, like the star in Handwritten.
/// Runs in the app's process in the background, so you stay in the app you are in.
struct MarkMomentIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Stelle markieren"
    static var description = IntentDescription("Markiert die aktuelle Stelle der laufenden Aufnahme als wichtig.")
    static var isDiscoverable = false
    init() {}
    func perform() async throws -> some IntentResult {
        #if !WIDGET_EXTENSION
        let session = LectureSession.shared
        if session.status == "recording" { _ = session.mark(); log("Stelle markiert (Widget)") }
        #endif
        return .result()
    }
}

/// Opens a new blank document (Control Center). Handwritten picks it up through its own link.
@available(iOS 18.0, *)
struct NewNoteIntent: AppIntent {
    static var title: LocalizedStringResource = "Neues Blatt"
    static var description = IntentDescription("Öffnet sofort ein neues leeres Dokument.")
    static var isDiscoverable = false
    init() {}
    func perform() async throws -> some IntentResult & OpensIntent {
        .result(opensIntent: OpenURLIntent(URL(string: "handwritestudio://neu")!))
    }
}

/// „Lösen“ from Control Center: finds the last question of the running recording and shows the answer as a
/// notification from the top, in whatever app you are in. Runs in the app's process (SolveNative).
struct SolveIntent: LiveActivityIntent {
    static var title: LocalizedStringResource = "Lösen"
    static var description = IntentDescription("Findet die letzte Frage der laufenden Aufnahme und zeigt die Antwort oben als Mitteilung.")
    static var isDiscoverable = false
    init() {}
    func perform() async throws -> some IntentResult {
        #if !WIDGET_EXTENSION
        await SolveNative.run()
        #endif
        return .result()
    }
}
