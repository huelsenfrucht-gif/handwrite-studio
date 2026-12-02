import AppIntents
import Foundation

/// The teacher button in Control Center. It is part of the app and of the widget extension: iOS only lets a
/// control open its app when the action also exists in the app. Running it opens Handwritten, which pauses a
/// running recording and switches to the chosen notes app (WidgetLinks.swift).
@available(iOS 18.0, *)
struct TeacherButtonIntent: AppIntent {
    static var title: LocalizedStringResource = "Lehrer-Knopf"
    static var description = IntentDescription("Pausiert die Aufnahme und öffnet sofort deine Notiz-App.")
    static var openAppWhenRun = true
    static var isDiscoverable = false

    init() {}

    @MainActor
    func perform() async throws -> some IntentResult {
        #if !WIDGET_EXTENSION
        if let url = URL(string: "handwritestudio://lehrer") { WidgetLinks.handle(url) }
        #endif
        return .result()
    }
}
