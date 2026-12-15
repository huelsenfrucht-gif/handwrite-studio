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
        MarkWidget()
        NewNoteWidget()
        if #available(iOS 18.0, *) { TeacherControl(); PauseControl(); MarkControl(); SolveControl(); NewNoteControl() }
    }
}

// MARK: - Colours ("Graphit & Papier")

private extension Color {
    static let ink = Color(red: 0x1c / 255, green: 0x1d / 255, blue: 0x21 / 255)
    static let paper = Color(red: 0xf4 / 255, green: 0xf3 / 255, blue: 0xef / 255)
    static let rule = Color(red: 0xe2 / 255, green: 0xdf / 255, blue: 0xd8 / 255)
    static let alarm = Color(red: 0xe5 / 255, green: 0x48 / 255, blue: 0x4d / 255)
    static let alarmLight = Color(red: 0xf0 / 255, green: 0x6a / 255, blue: 0x6e / 255)
    static let highlight = Color(red: 0xf6 / 255, green: 0xdc / 255, blue: 0x6b / 255)
}


struct StaticEntry: TimelineEntry { let date: Date }

struct StaticProvider: TimelineProvider {
    func placeholder(in context: Context) -> StaticEntry { StaticEntry(date: .now) }
    func getSnapshot(in context: Context, completion: @escaping (StaticEntry) -> Void) { completion(StaticEntry(date: .now)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<StaticEntry>) -> Void) {
        completion(Timeline(entries: [StaticEntry(date: .now)], policy: .never))
    }
}

// MARK: - One look for all widgets ("Graphit & Papier")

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

/// Every widget: a round badge on lined paper and a serif name underneath (the style of "Neues Blatt").
struct PaperTile<Badge: View>: View {
    let name: LocalizedStringKey
    var marker = false
    @ViewBuilder var badge: (CGFloat) -> Badge
    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            VStack(spacing: s * 0.07) {
                badge(s * 0.46)
                    .frame(width: s * 0.46, height: s * 0.46)
                    .shadow(color: .black.opacity(0.22), radius: s * 0.03, y: s * 0.02)
                Text(name)
                    .font(.system(size: s * 0.11, weight: .semibold, design: .serif))
                    .foregroundStyle(Color.ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
                    .padding(.horizontal, s * 0.03)
                    .background(alignment: .bottom) {
                        // A stroke of the highlighter behind the name ("Markieren").
                        if marker { Capsule().fill(Color.highlight.opacity(0.75)).frame(height: s * 0.075).offset(y: -s * 0.005) }
                    }
            }
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .containerBackground(for: .widget) { RuledPaper() }
    }
}

// MARK: - Teacher button

/// A teacher in front of the board, in a red alarm button with a soft glow.
struct TeacherBadge: View {
    let size: CGFloat
    var body: some View {
        ZStack {
            Circle().fill(Color.alarm.opacity(0.16)).padding(-size * 0.1)
            Circle().fill(LinearGradient(colors: [.alarmLight, .alarm], startPoint: .top, endPoint: .bottom))
            Image(systemName: "rectangle.inset.filled.and.person.filled")
                .font(.system(size: size * 0.4, weight: .semibold))
                .foregroundStyle(.white)
            Image(systemName: "exclamationmark")
                .font(.system(size: size * 0.17, weight: .black))
                .foregroundStyle(Color.ink)
                .frame(width: size * 0.32, height: size * 0.32)
                .background(Circle().fill(Color.highlight))
                .overlay(Circle().stroke(Color.paper, lineWidth: size * 0.04))
                .offset(x: size * 0.36, y: -size * 0.36)
        }
    }
}

struct TeacherWidgetView: View {
    var body: some View {
        PaperTile(name: "Lehrer-Knopf") { TeacherBadge(size: $0) }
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

/// One frame of the gently moving sound wave.
struct WaveEntry: TimelineEntry { let date: Date; let phase: Int }

/// WidgetKit cannot run an animation on its own. Instead the timeline holds a new wave shape every two seconds,
/// and the bars glide from one shape to the next. One timeline lasts 20 minutes, so the widget asks for a new one
/// only about 70 times a day (within what iPadOS allows).
struct WaveProvider: TimelineProvider {
    static let step: TimeInterval = 2, count = 600
    func placeholder(in context: Context) -> WaveEntry { WaveEntry(date: .now, phase: 0) }
    func getSnapshot(in context: Context, completion: @escaping (WaveEntry) -> Void) { completion(WaveEntry(date: .now, phase: 0)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<WaveEntry>) -> Void) {
        let start = Date.now
        let entries = (0..<Self.count).map { WaveEntry(date: start.addingTimeInterval(Double($0) * Self.step), phase: $0) }
        completion(Timeline(entries: entries, policy: .atEnd))
    }
}

/// A sound wave: tall in the middle, low at the edges; the middle glows red like "live".
struct SoundWave: View {
    var phase: Int
    static let count = 7
    static func height(_ i: Int, phase: Int) -> Double {
        let x = Double(i) / Double(count - 1) * 2 - 1           // -1 … 1
        let envelope = 0.3 + 0.7 * (1 - x * x)                 // high in the middle
        let p = Double(phase)
        let wobble = 0.6 + 0.4 * sin(p * 1.7 + Double(i) * 0.9) * cos(p * 0.6 + Double(i) * 0.35)
        return envelope * wobble
    }
    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            let bar = w / (CGFloat(Self.count) * 1.75)
            HStack(alignment: .center, spacing: bar * 0.75) {
                ForEach(0..<Self.count, id: \.self) { i in
                    Capsule()
                        .fill(abs(i - Self.count / 2) <= 1 ? AnyShapeStyle(LinearGradient(colors: [.alarmLight, .alarm], startPoint: .top, endPoint: .bottom)) : AnyShapeStyle(Color.paper))
                        .frame(width: bar, height: max(bar, h * Self.height(i, phase: phase)))
                }
            }
            .frame(width: w, height: h)
            .animation(.easeInOut(duration: 1.8), value: phase)
        }
    }
}

/// Dark ink button with the moving sound wave and a small red "live" dot.
struct RecordBadge: View {
    let size: CGFloat, phase: Int
    var body: some View {
        ZStack {
            Circle().fill(Color.ink)
            SoundWave(phase: phase).frame(width: size * 0.58, height: size * 0.46)
            Circle().fill(Color.alarm)
                .frame(width: size * 0.2, height: size * 0.2)
                .overlay(Circle().stroke(Color.paper, lineWidth: size * 0.04))
                .offset(x: size * 0.36, y: -size * 0.36)
        }
    }
}

struct RecordWidgetView: View {
    var entry: WaveEntry
    var body: some View {
        PaperTile(name: "Mitschreiben") { RecordBadge(size: $0, phase: entry.phase) }
            .widgetURL(URL(string: "handwritestudio://aufnahme"))
    }
}

struct RecordWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "StartRecording", provider: WaveProvider()) { entry in RecordWidgetView(entry: entry) }
            .configurationDisplayName("Aufnahme starten")
            .description("Öffnet direkt „Mitschreiben“: Fach wählen und los.")
            .supportedFamilies([.systemSmall])
            .contentMarginsDisabled()
    }
}

// MARK: - Mark an important moment

struct MarkBadge: View {
    let size: CGFloat
    var body: some View {
        ZStack {
            Circle().fill(LinearGradient(colors: [Color(red: 0.99, green: 0.9, blue: 0.5), .highlight], startPoint: .top, endPoint: .bottom))
            Image(systemName: "star.fill")
                .font(.system(size: size * 0.44, weight: .bold))
                .foregroundStyle(Color.ink)
        }
    }
}

/// Marks the current moment in the background; you stay in the app you are in.
struct MarkWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MarkMoment", provider: StaticProvider()) { _ in
            Button(intent: MarkMomentIntent()) {
                PaperTile(name: "Markieren", marker: true) { MarkBadge(size: $0) }
                    .accessibilityLabel(Text("Stelle markieren"))
            }.buttonStyle(.plain)
        }
        .configurationDisplayName("Stelle markieren")
        .description("Markiert die aktuelle Stelle der laufenden Aufnahme als wichtig. Du bleibst in der App, in der du gerade bist.")
        .supportedFamilies([.systemSmall])
        .contentMarginsDisabled()
    }
}

// MARK: - New document

struct NewNoteWidgetView: View {
    var body: some View {
        PaperTile(name: "Neues Blatt") { size in
            ZStack {
                Circle().fill(Color.ink)
                Image(systemName: "plus")
                    .font(.system(size: size * 0.48, weight: .semibold))
                    .foregroundStyle(Color.paper)
            }
        }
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

/// Marks the current moment of the recording as important.
@available(iOS 18.0, *)
struct MarkControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "MarkControl") {
            ControlWidgetButton(action: MarkMomentIntent()) {
                Label("Stelle markieren", systemImage: "star.fill")
            }
            .tint(.yellow)
        }
        .displayName("Stelle markieren")
        .description("Markiert die aktuelle Stelle der laufenden Aufnahme als wichtig.")
    }
}

/// „Lösen“: answers the last question of the recording as a notification, in any app.
@available(iOS 18.0, *)
struct SolveControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "SolveControl") {
            ControlWidgetButton(action: SolveIntent()) {
                Label("Lösen", systemImage: "lightbulb.fill")
            }
            .tint(.orange)
        }
        .displayName("Lösen")
        .description("Findet die letzte Frage der laufenden Aufnahme und zeigt die Antwort oben als Mitteilung.")
    }
}

/// Opens a new blank document in Handwritten.
@available(iOS 18.0, *)
struct NewNoteControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "NewNoteControl") {
            ControlWidgetButton(action: NewNoteIntent()) {
                Label("Neues Blatt", systemImage: "square.and.pencil")
            }
        }
        .displayName("Neues Blatt")
        .description("Öffnet sofort ein neues leeres Dokument.")
    }
}

#Preview(as: .systemSmall) { TeacherWidget() } timeline: { StaticEntry(date: .now) }
#Preview(as: .systemSmall) { RecordWidget() } timeline: { WaveEntry(date: .now, phase: 0); WaveEntry(date: .now, phase: 1) }
#Preview(as: .systemSmall) { MarkWidget() } timeline: { StaticEntry(date: .now) }
#Preview(as: .systemSmall) { NewNoteWidget() } timeline: { StaticEntry(date: .now) }
