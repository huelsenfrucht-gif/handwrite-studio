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
        ResumeWidget()
        MarkWidget()
        NewNoteWidget()
        if #available(iOS 18.0, *) { TeacherControl(); PauseControl(); ResumeControl(); MarkControl() }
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

/// The teacher is coming: a figure facing you, glasses on, pointer stick raised, a flashing alarm light on its head.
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
                // Raised arm with a pointer stick: clearly a teacher
                PointerArm().frame(width: w, height: h)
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

/// The teacher's raised right arm holding a pointer stick (drawn in TeacherScene's own coordinates).
struct PointerArm: View {
    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            let shoulder = CGPoint(x: w * 0.7, y: h * 0.82), fist = CGPoint(x: w * 0.92, y: h * 0.56), tip = CGPoint(x: w * 1.04, y: h * 0.06)
            ZStack {
                Path { p in p.move(to: fist); p.addLine(to: tip) }
                    .stroke(Color.ink, style: StrokeStyle(lineWidth: w * 0.035, lineCap: .round))
                Circle().fill(Color.white).frame(width: w * 0.055).position(tip)
                Path { p in p.move(to: shoulder); p.addLine(to: fist) }
                    .stroke(Color.white, style: StrokeStyle(lineWidth: w * 0.13, lineCap: .round))
                Circle().fill(Color.white).frame(width: w * 0.15).position(fist)
            }
        }
    }
}

struct TeacherWidgetView: View {
    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            TeacherScene()
                .frame(width: s * 0.72, height: s * 0.72)
                .offset(x: -s * 0.04)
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
    static let count = 15
    static func height(_ i: Int, phase: Int) -> Double {
        let x = Double(i) / Double(count - 1) * 2 - 1           // -1 … 1
        let envelope = 0.28 + 0.72 * (1 - x * x)               // high in the middle
        let p = Double(phase)
        let wobble = 0.62 + 0.38 * sin(p * 1.7 + Double(i) * 0.9) * cos(p * 0.6 + Double(i) * 0.35)
        return envelope * wobble
    }
    var body: some View {
        GeometryReader { geo in
            let w = geo.size.width, h = geo.size.height
            let bar = w / (CGFloat(Self.count) * 1.7)
            HStack(alignment: .center, spacing: bar * 0.7) {
                ForEach(0..<Self.count, id: \.self) { i in
                    Capsule()
                        .fill(abs(i - Self.count / 2) <= 2 ? AnyShapeStyle(LinearGradient(colors: [.alarmLight, .alarm], startPoint: .top, endPoint: .bottom)) : AnyShapeStyle(Color.white.opacity(0.9)))
                        .frame(width: bar, height: max(bar, h * Self.height(i, phase: phase)))
                }
            }
            .frame(width: w, height: h)
            .animation(.easeInOut(duration: 1.8), value: phase)
        }
    }
}

struct RecordWidgetView: View {
    var entry: WaveEntry
    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            VStack(spacing: s * 0.1) {
                SoundWave(phase: entry.phase)
                    .frame(width: s * 0.7, height: s * 0.36)
                Text("Mitschreiben")
                    .font(.system(size: s * 0.12, weight: .bold, design: .rounded))
                    .foregroundStyle(.white)
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
            }
            .padding(.horizontal, s * 0.08)
            .offset(y: s * 0.03)
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .containerBackground(for: .widget) { NightBackground() }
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

// MARK: - Continue a paused recording

struct ResumeWidgetView: View {
    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            VStack(spacing: s * 0.1) {
                ZStack {
                    Circle().fill(Color.alarm.opacity(0.2)).frame(width: s * 0.44, height: s * 0.44)
                    Circle()
                        .fill(LinearGradient(colors: [.alarmLight, .alarm], startPoint: .top, endPoint: .bottom))
                        .frame(width: s * 0.34, height: s * 0.34)
                    Image(systemName: "play.fill")
                        .font(.system(size: s * 0.15, weight: .bold))
                        .foregroundStyle(.white)
                        .offset(x: s * 0.012)
                }
                Text("Fortsetzen")
                    .font(.system(size: s * 0.12, weight: .bold, design: .rounded))
                    .foregroundStyle(.white)
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
            }
            .offset(y: -s * 0.01)
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .containerBackground(for: .widget) { NightBackground() }
        .accessibilityLabel(Text("Aufnahme fortsetzen"))
    }
}

/// iPadOS 26: continues in the background where possible, otherwise brings Handwritten to the front.
/// Older versions open Handwritten, which then continues (the microphone may only start from the front there).
struct ResumeWidgetEntryView: View {
    var body: some View {
        if #available(iOS 26.0, *) {
            Button(intent: ResumeRecordingIntent()) { ResumeWidgetView() }.buttonStyle(.plain)
        } else {
            ResumeWidgetView().widgetURL(URL(string: "handwritestudio://weiter"))
        }
    }
}

struct ResumeWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ResumeRecording", provider: StaticProvider()) { _ in ResumeWidgetEntryView() }
            .configurationDisplayName("Aufnahme fortsetzen")
            .description("Setzt die pausierte Aufnahme fort.")
            .supportedFamilies([.systemSmall])
            .contentMarginsDisabled()
    }
}

// MARK: - Mark an important moment

struct MarkWidgetView: View {
    var body: some View {
        GeometryReader { geo in
            let s = min(geo.size.width, geo.size.height)
            VStack(spacing: s * 0.1) {
                ZStack {
                    Circle().fill(Color.highlight.opacity(0.18)).frame(width: s * 0.44, height: s * 0.44)
                    Circle()
                        .fill(LinearGradient(colors: [Color(red: 0.98, green: 0.9, blue: 0.5), .highlight], startPoint: .top, endPoint: .bottom))
                        .frame(width: s * 0.34, height: s * 0.34)
                    Image(systemName: "star.fill")
                        .font(.system(size: s * 0.15, weight: .bold))
                        .foregroundStyle(Color.ink)
                }
                Text("Markieren")
                    .font(.system(size: s * 0.12, weight: .bold, design: .rounded))
                    .foregroundStyle(.white)
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
            }
            .offset(y: -s * 0.01)
            .frame(width: geo.size.width, height: geo.size.height)
        }
        .containerBackground(for: .widget) { NightBackground() }
        .accessibilityLabel(Text("Stelle markieren"))
    }
}

/// Marks the current moment in the background; you stay in the app you are in.
struct MarkWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "MarkMoment", provider: StaticProvider()) { _ in
            Button(intent: MarkMomentIntent()) { MarkWidgetView() }.buttonStyle(.plain)
        }
        .configurationDisplayName("Stelle markieren")
        .description("Markiert die aktuelle Stelle der laufenden Aufnahme als wichtig. Du bleibst in der App, in der du gerade bist.")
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

/// Continues the paused recording (in the background, or by bringing Handwritten to the front).
@available(iOS 18.0, *)
struct ResumeControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ResumeControl") {
            ControlWidgetButton(action: ResumeRecordingIntent()) {
                Label("Aufnahme fortsetzen", systemImage: "play.circle.fill")
            }
            .tint(.red)
        }
        .displayName("Aufnahme fortsetzen")
        .description("Setzt die pausierte Aufnahme fort.")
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

#Preview(as: .systemSmall) { TeacherWidget() } timeline: { StaticEntry(date: .now) }
#Preview(as: .systemSmall) { RecordWidget() } timeline: { WaveEntry(date: .now, phase: 0); WaveEntry(date: .now, phase: 1) }
#Preview(as: .systemSmall) { ResumeWidget() } timeline: { StaticEntry(date: .now) }
#Preview(as: .systemSmall) { MarkWidget() } timeline: { StaticEntry(date: .now) }
#Preview(as: .systemSmall) { NewNoteWidget() } timeline: { StaticEntry(date: .now) }
