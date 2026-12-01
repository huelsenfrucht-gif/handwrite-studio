import AppIntents
import SwiftUI
import WidgetKit

// Home-screen widgets for Handwritten. A tap opens the app through its own link scheme
// (handwritestudio://…); the app then does the work (see WidgetLinks.swift in the app target).

@main
struct HandwrittenWidgets: WidgetBundle {
    var body: some Widget {
        TeacherWidget()
        NewNoteWidget()
    }
}

// MARK: - Colours ("Graphit & Papier")

private extension Color {
    static let ink = Color(red: 0x1c / 255, green: 0x1d / 255, blue: 0x21 / 255)
    static let paper = Color(red: 0xf4 / 255, green: 0xf3 / 255, blue: 0xef / 255)
    static let rule = Color(red: 0xe2 / 255, green: 0xdf / 255, blue: 0xd8 / 255)
    static let ruleStrong = Color(red: 0xcf / 255, green: 0xcc / 255, blue: 0xc4 / 255)
    static let muted = Color(red: 0x6e / 255, green: 0x6c / 255, blue: 0x66 / 255)
    static let alarm = Color(red: 0xe5 / 255, green: 0x48 / 255, blue: 0x4d / 255)
    static let alarmDeep = Color(red: 0xb3 / 255, green: 0x2a / 255, blue: 0x2f / 255)
}

// MARK: - Teacher button

/// Apps the teacher button can switch to. Opened by their public link scheme.
enum TargetApp: String, AppEnum {
    case goodnotes, notes, freeform, files, photos

    static var typeDisplayRepresentation: TypeDisplayRepresentation = "App"
    static var caseDisplayRepresentations: [TargetApp: DisplayRepresentation] = [
        .goodnotes: "Goodnotes",
        .notes: "Notizen",
        .freeform: "Freeform",
        .files: "Dateien",
        .photos: "Fotos",
    ]
}

struct TeacherConfiguration: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "Lehrer-Knopf"
    static var description = IntentDescription("Pausiert die Aufnahme und öffnet sofort eine andere App.")

    @Parameter(title: "Öffnet", default: .goodnotes)
    var app: TargetApp
}

struct TeacherEntry: TimelineEntry {
    let date: Date
    let app: TargetApp
}

struct TeacherProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> TeacherEntry { TeacherEntry(date: .now, app: .goodnotes) }
    func snapshot(for configuration: TeacherConfiguration, in context: Context) async -> TeacherEntry {
        TeacherEntry(date: .now, app: configuration.app)
    }
    func timeline(for configuration: TeacherConfiguration, in context: Context) async -> Timeline<TeacherEntry> {
        Timeline(entries: [TeacherEntry(date: .now, app: configuration.app)], policy: .never)
    }
}

struct TeacherWidgetView: View {
    let entry: TeacherEntry

    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            ZStack {
                // Raised round button with a soft highlight, like a real push button
                Circle()
                    .fill(Color.alarmDeep.opacity(0.55))
                    .frame(width: s * 0.86, height: s * 0.86)
                    .offset(y: s * 0.03)
                    .blur(radius: s * 0.02)
                Circle()
                    .fill(LinearGradient(colors: [Color(red: 0.98, green: 0.42, blue: 0.44), .alarm, .alarmDeep],
                                         startPoint: .top, endPoint: .bottom))
                    .frame(width: s * 0.82, height: s * 0.82)
                    .overlay(
                        Circle()
                            .stroke(LinearGradient(colors: [.white.opacity(0.55), .white.opacity(0)],
                                                   startPoint: .top, endPoint: .center), lineWidth: s * 0.012)
                    )
                // A person in front of a board: the teacher
                Image(systemName: "person.and.background.striped.horizontal")
                    .font(.system(size: s * 0.34, weight: .semibold))
                    .foregroundStyle(.white)
                    .shadow(color: .black.opacity(0.2), radius: s * 0.012, y: s * 0.01)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .containerBackground(for: .widget) {
            LinearGradient(colors: [Color(red: 0.86, green: 0.22, blue: 0.26), Color(red: 0.62, green: 0.1, blue: 0.14)],
                           startPoint: .topLeading, endPoint: .bottomTrailing)
        }
        .widgetURL(URL(string: "handwritestudio://lehrer?app=\(entry.app.rawValue)"))
        .accessibilityLabel(Text("Lehrer-Knopf"))
    }
}

struct TeacherWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "TeacherButton", intent: TeacherConfiguration.self, provider: TeacherProvider()) { entry in
            TeacherWidgetView(entry: entry)
        }
        .configurationDisplayName("Lehrer-Knopf")
        .description("Ein Tipp pausiert die laufende Aufnahme und öffnet sofort eine andere App. Welche, legst du mit „Widget bearbeiten“ fest.")
        .supportedFamilies([.systemSmall])
        .contentMarginsDisabled()
    }
}

// MARK: - New document

struct StaticEntry: TimelineEntry { let date: Date }

struct StaticProvider: TimelineProvider {
    func placeholder(in context: Context) -> StaticEntry { StaticEntry(date: .now) }
    func getSnapshot(in context: Context, completion: @escaping (StaticEntry) -> Void) { completion(StaticEntry(date: .now)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<StaticEntry>) -> Void) {
        completion(Timeline(entries: [StaticEntry(date: .now)], policy: .never))
    }
}

/// Lined paper with a margin, like a page in an exercise book.
struct RuledPaper: View {
    var body: some View {
        GeometryReader { geo in
            let gap = geo.size.height / 7
            ZStack(alignment: .topLeading) {
                Color.paper
                ForEach(1..<7, id: \.self) { i in
                    Rectangle().fill(Color.rule).frame(height: 1).offset(y: gap * CGFloat(i))
                }
                Rectangle().fill(Color.alarm.opacity(0.28)).frame(width: 1).offset(x: geo.size.width * 0.16)
            }
        }
    }
}

struct NewNoteWidgetView: View {
    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            VStack(spacing: s * 0.07) {
                ZStack {
                    Circle()
                        .fill(Color.ink)
                        .frame(width: s * 0.46, height: s * 0.46)
                        .shadow(color: .black.opacity(0.22), radius: s * 0.03, y: s * 0.02)
                    Image(systemName: "plus")
                        .font(.system(size: s * 0.22, weight: .semibold))
                        .foregroundStyle(Color.paper)
                }
                Text("Neues Blatt")
                    .font(.system(size: s * 0.11, weight: .semibold, design: .serif))
                    .foregroundStyle(Color.ink)
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .containerBackground(for: .widget) { RuledPaper() }
        .widgetURL(URL(string: "handwritestudio://neu"))
    }
}

struct NewNoteWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NewNote", provider: StaticProvider()) { _ in NewNoteWidgetView() }
            .configurationDisplayName("Neues Blatt")
            .description("Öffnet sofort ein neues leeres Dokument.")
            .supportedFamilies([.systemSmall])
            .contentMarginsDisabled()
    }
}

#Preview(as: .systemSmall) { TeacherWidget() } timeline: { TeacherEntry(date: .now, app: .goodnotes) }
#Preview(as: .systemSmall) { NewNoteWidget() } timeline: { StaticEntry(date: .now) }
