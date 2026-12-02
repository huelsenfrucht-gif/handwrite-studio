import AppIntents
import SwiftUI
import WidgetKit

// Home-screen widgets for Handwritten. A tap opens the app through its own link scheme
// (handwritestudio://…); the app then does the work (see WidgetLinks.swift in the app target).
// Which app the teacher button switches to is chosen once in Handwritten (Einstellungen → Lehrer-Knopf).

@main
struct HandwrittenWidgets: WidgetBundle {
    var body: some Widget {
        TeacherWidget()
        RecordWidget()
        NewNoteWidget()
        if #available(iOS 18.0, *) { TeacherControl(); PauseControl() }
    }
}

// MARK: - Colours ("Graphit & Papier")

private extension Color {
    static let ink = Color(red: 0x1c / 255, green: 0x1d / 255, blue: 0x21 / 255)
    static let night = Color(red: 0x0d / 255, green: 0x0d / 255, blue: 0x0f / 255)
    static let paper = Color(red: 0xf4 / 255, green: 0xf3 / 255, blue: 0xef / 255)
    static let rule = Color(red: 0xe2 / 255, green: 0xdf / 255, blue: 0xd8 / 255)
    static let alarm = Color(red: 0xe5 / 255, green: 0x48 / 255, blue: 0x4d / 255)
    static let alarmLight = Color(red: 0xf0 / 255, green: 0x6a / 255, blue: 0x6e / 255)
    static let highlight = Color(red: 0xf6 / 255, green: 0xdc / 255, blue: 0x6b / 255)
}

/// Deep black with a soft top light, like the reference widgets.
private struct NightBackground: View {
    var body: some View {
        ZStack {
            Color.night
            LinearGradient(colors: [.white.opacity(0.07), .clear], startPoint: .top, endPoint: .center)
        }
    }
}

struct StaticEntry: TimelineEntry { let date: Date }

struct StaticProvider: TimelineProvider {
    func placeholder(in context: Context) -> StaticEntry { StaticEntry(date: .now) }
    func getSnapshot(in context: Context, completion: @escaping (StaticEntry) -> Void) { completion(StaticEntry(date: .now)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<StaticEntry>) -> Void) {
        completion(Timeline(entries: [StaticEntry(date: .now)], policy: .never))
    }
}

// MARK: - Teacher button

/// The teacher is coming: a figure walking straight at you, glasses on, with a flashing alarm light on its head.
struct TeacherScene: View {
    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            ZStack {
                // Light rays of the alarm
                ForEach([-1.0, 1.0], id: \.self) { side in
                    ForEach(0..<3, id: \.self) { i in
                        Capsule()
                            .fill(Color.highlight.opacity(0.95))
                            .frame(width: w * 0.1, height: w * 0.03)
                            .rotationEffect(.degrees(side * (Double(i) * 28 - 28)))
                            .offset(x: side * w * 0.27, y: -h * 0.33 + CGFloat(i - 1) * h * 0.075)
                    }
                }
                // Alarm light on the head
                Image(systemName: "light.beacon.max.fill")
                    .resizable().scaledToFit()
                    .foregroundStyle(Color.highlight, .white)
                    .frame(width: w * 0.3, height: h * 0.24)
                    .offset(y: -h * 0.34)
                    .shadow(color: Color.highlight.opacity(0.8), radius: w * 0.06)
                // The teacher, facing you
                Image(systemName: "person.fill")
                    .resizable().scaledToFit()
                    .foregroundStyle(.white)
                    .frame(width: w * 0.78, height: h * 0.66)
                    .offset(y: h * 0.2)
                Image(systemName: "eyeglasses")
                    .resizable().scaledToFit()
                    .foregroundStyle(Color(red: 0.62, green: 0.1, blue: 0.14))
                    .frame(width: w * 0.26, height: h * 0.1)
                    .offset(y: h * 0.0)
            }
            .frame(width: w, height: h)
        }
    }
}

struct TeacherWidgetView: View {
    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            TeacherScene()
                .frame(width: s * 0.72, height: s * 0.72)
                .shadow(color: .black.opacity(0.18), radius: s * 0.02, y: s * 0.01)
                .frame(width: geo.size.width, height: geo.size.height)
        }
        .containerBackground(for: .widget) {
            ZStack {
                LinearGradient(colors: [Color(red: 0.95, green: 0.33, blue: 0.36), Color(red: 0.78, green: 0.16, blue: 0.2)], startPoint: .top, endPoint: .bottom)
                LinearGradient(colors: [.white.opacity(0.16), .clear], startPoint: .top, endPoint: .center)
            }
        }
        .accessibilityLabel(Text("Lehrer-Knopf"))
    }
}

/// The whole widget is the button. "Keine App": only pause, in the background. Otherwise pause and jump to
/// the chosen app (iPadOS 18) or, on iPadOS 17, through Handwritten.
struct TeacherWidgetEntryView: View {
    var body: some View {
        if !TeacherTarget.opensApp {
            Button(intent: PauseRecordingIntent()) { TeacherWidgetView() }.buttonStyle(.plain)
        } else if #available(iOS 18.0, *) {
            Button(intent: TeacherButtonIntent()) { TeacherWidgetView() }.buttonStyle(.plain)
        } else {
            TeacherWidgetView().widgetURL(URL(string: "handwritestudio://lehrer"))
        }
    }
}

struct TeacherWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "TeacherButton", provider: StaticProvider()) { _ in TeacherWidgetEntryView() }
            .configurationDisplayName("Lehrer-Knopf")
            .description("Ein Tipp pausiert die laufende Aufnahme und öffnet sofort deine Notiz-App. Welche, stellst du in Handwritten unter Einstellungen ein.")
            .supportedFamilies([.systemSmall])
            .contentMarginsDisabled()
    }
}

// MARK: - Start a recording

struct RecordWidgetView: View {
    /// A fixed, natural-looking sound wave; the last third glows red like "live".
    private let bars: [Double] = [0.18, 0.3, 0.22, 0.45, 0.35, 0.62, 0.4, 0.8, 0.55, 1.0, 0.7, 0.9, 0.5, 0.75, 0.42, 0.6, 0.3]
    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: s * 0.04) {
                    Circle().fill(Color.alarm).frame(width: s * 0.05, height: s * 0.05)
                    Text("REC")
                        .font(.system(size: s * 0.085, weight: .heavy, design: .rounded))
                        .foregroundStyle(Color.alarm)
                        .tracking(s * 0.008)
                }
                Spacer(minLength: 0)
                HStack(alignment: .center, spacing: s * 0.018) {
                    ForEach(Array(bars.enumerated()), id: \.offset) { i, h in
                        Capsule()
                            .fill(i >= bars.count - 6 ? AnyShapeStyle(LinearGradient(colors: [.alarmLight, .alarm], startPoint: .top, endPoint: .bottom)) : AnyShapeStyle(Color.white.opacity(0.9)))
                            .frame(width: s * 0.03, height: max(s * 0.04, s * 0.3 * h))
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                Spacer(minLength: 0)
                HStack(alignment: .center) {
                    Text("Aufnahme")
                        .font(.system(size: s * 0.13, weight: .bold, design: .rounded))
                        .foregroundStyle(.white)
                        .minimumScaleFactor(0.7)
                        .lineLimit(1)
                    Spacer(minLength: 0)
                    ZStack {
                        Circle().fill(Color.alarm.opacity(0.22)).frame(width: s * 0.25, height: s * 0.25)
                        Circle().fill(LinearGradient(colors: [.alarmLight, .alarm], startPoint: .top, endPoint: .bottom)).frame(width: s * 0.17, height: s * 0.17)
                    }
                }
            }
            .padding(s * 0.1)
            .frame(width: geo.size.width, height: geo.size.height, alignment: .topLeading)
        }
        .containerBackground(for: .widget) { NightBackground() }
        .widgetURL(URL(string: "handwritestudio://aufnahme"))
    }
}

struct RecordWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "StartRecording", provider: StaticProvider()) { _ in RecordWidgetView() }
            .configurationDisplayName("Aufnahme starten")
            .description("Öffnet direkt „Transkribieren“: Fach wählen und los.")
            .supportedFamilies([.systemSmall])
            .contentMarginsDisabled()
    }
}

// MARK: - New document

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

// MARK: - Teacher button in Control Center (iPadOS 18)

@available(iOS 18.0, *)
struct TeacherControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "TeacherControl") {
            ControlWidgetButton(action: TeacherButtonIntent()) {
                Label("Lehrer-Knopf", systemImage: "light.beacon.max.fill")
            }
            .tint(.red)
        }
        .displayName("Lehrer-Knopf")
        .description("Pausiert die Aufnahme und springt sofort in deine Notiz-App.")
    }
}

/// Only pauses; you stay in the app you are in.
@available(iOS 18.0, *)
struct PauseControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "PauseControl") {
            ControlWidgetButton(action: PauseRecordingIntent()) {
                Label("Aufnahme pausieren", systemImage: "pause.circle.fill")
            }
            .tint(.red)
        }
        .displayName("Aufnahme pausieren")
        .description("Pausiert die laufende Aufnahme. Du bleibst in der App, in der du gerade bist.")
    }
}

#Preview(as: .systemSmall) { TeacherWidget() } timeline: { StaticEntry(date: .now) }
#Preview(as: .systemSmall) { RecordWidget() } timeline: { StaticEntry(date: .now) }
#Preview(as: .systemSmall) { NewNoteWidget() } timeline: { StaticEntry(date: .now) }
