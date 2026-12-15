import Foundation
import AVFoundation
import Speech
import Capacitor
import UIKit
import BackgroundTasks

/// "Transkribieren": records from the microphone and turns speech into text
/// entirely on the device. Keeps running while the app is in the background or the
/// iPad is locked (UIBackgroundModes: audio). The transcript and the audio are saved
/// continuously, so a lesson survives a crash or the app being closed.
///
/// iPadOS 26+: SpeechAnalyzer + SpeechTranscriber (made for long-form audio).
/// Older systems: SFSpeechRecognizer with on-device recognition, restarted every minute.
@objc(LectureRecorderPlugin)
public class LectureRecorderPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LectureRecorderPlugin"
    public let jsName = "LectureRecorder"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "availability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAccess", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pause", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "resume", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "mark", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "current", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saved", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "transcribeAudio", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setTopic", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "remove", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restore", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "aiAvailability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "analyze", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelAnalysis", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "downloadModel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancelDownload", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeModel", returnType: CAPPluginReturnPromise),
    ]
    private var analysis: Task<Void, Never>?

    private var session: LectureSession { LectureSession.shared }

    public override func load() {
        session.onChange = { [weak self] payload in self?.notifyListeners("change", data: payload) }
        #if DEBUG
        SampleLecture.install()
        #endif
        AIModel.shared.onChange = { [weak self] payload in DispatchQueue.main.async { self?.notifyListeners("aiModel", data: payload) } }
        // „Genau erkennen“ (a large speech model) was removed: free the space of a model downloaded earlier (about 0.6 GB).
        DispatchQueue.global(qos: .utility).async {
            let old = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Whisper", isDirectory: true)
            if FileManager.default.fileExists(atPath: old.path) { try? FileManager.default.removeItem(at: old); log("Altes Sprachmodell gelöscht") }
            UserDefaults.standard.removeObject(forKey: "whisperUsesGPU")
        }
    }

    @objc func availability(_ call: CAPPluginCall) {
        let locale = Locale(identifier: call.getString("locale") ?? "de-DE")
        Task {
            let info = await LectureSession.availability(locale: locale)
            call.resolve(info)
        }
    }

    @objc func requestAccess(_ call: CAPPluginCall) {
        AVAudioSession.sharedInstance().requestRecordPermission { mic in
            SFSpeechRecognizer.requestAuthorization { status in
                call.resolve(["microphone": mic, "speech": status == .authorized])
            }
        }
    }

    @objc func start(_ call: CAPPluginCall) {
        let locale = call.getString("locale") ?? "de-DE"
        let room = call.getString("room") ?? "near", subject = call.getString("subject") ?? "general"
        let terms = (call.getArray("terms") as? [String] ?? []).prefix(100).map { String($0.prefix(60)) }
        let live = call.getBool("live") ?? true
        let second = call.getString("secondLocale")
        let secondTerms = (call.getArray("secondTerms") as? [String] ?? []).prefix(100).map { String($0.prefix(60)) }
        let continueId = call.getString("continueId")
        Task {
            do { call.resolve(try await session.start(locale: locale, room: room, subject: subject, terms: Array(terms), live: live, secondLocale: second, secondTerms: Array(secondTerms), continueId: continueId)) }
            catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func pause(_ call: CAPPluginCall) { session.pause(reason: "user"); call.resolve(session.snapshot()) }
    @objc func resume(_ call: CAPPluginCall) {
        do { try session.resume(); call.resolve(session.snapshot()) } catch { call.reject(error.localizedDescription) }
    }
    @objc func mark(_ call: CAPPluginCall) { call.resolve(["t": session.mark()]) }

    @objc func stop(_ call: CAPPluginCall) {
        Task { call.resolve(await session.stop()) }
    }

    @objc func current(_ call: CAPPluginCall) { call.resolve(session.snapshot()) }

    @objc func saved(_ call: CAPPluginCall) { call.resolve(["lessons": LectureStore.all(except: session.id).filter { $0["id"] as? String != session.id }]) }

    @objc func transcribeAudio(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("Keine Aufnahme angegeben."); return }
        Task {
            do { call.resolve(try await LectureSession.transcribeSaved(id: id)) }
            catch { call.reject(error.localizedDescription) }
        }
    }

    @objc func setTopic(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), var data = LectureStore.load(id) else { call.reject("Das Transkript wurde nicht gefunden."); return }
        let topic = String((call.getString("topic") ?? "").trimmingCharacters(in: .whitespacesAndNewlines).prefix(120))
        data["topic"] = topic
        guard LectureStore.save(data, id: id) else { call.reject("Das Thema konnte nicht gespeichert werden."); return }
        call.resolve(["topic": topic])
    }

    @objc func remove(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), id != session.id else { call.reject("Diese Aufnahme läuft noch."); return }
        if call.getBool("audioOnly") == true {
            try? FileManager.default.removeItem(at: LectureStore.audio(id)); call.resolve(); return
        }
        LectureStore.remove(id: id); call.resolve()
    }

    /// A transcript from the library (e.g. after loading a backup on a new iPad) is written back, so topic and analysis work again.
    @objc func restore(_ call: CAPPluginCall) {
        guard var lesson = call.getObject("lesson"), let id = lesson["id"] as? String, !id.isEmpty,
              id.range(of: "^[A-Za-z0-9-]{1,80}$", options: .regularExpression) != nil else { call.reject("Das Transkript wurde nicht gefunden."); return }
        if LectureStore.load(id) == nil {
            for key in ["state", "hasAudio", "audioMB", "volatile", "level", "prep", "progress"] { lesson[key] = nil }
            lesson["state"] = "stopped"
            guard LectureStore.save(lesson as [String: Any], id: id) else { call.reject("Das Transkript konnte nicht gespeichert werden."); return }
        }
        call.resolve()
    }

    // MARK: KI-Analyse (local model through llama.cpp, downloaded once over Wi-Fi)

    @objc func aiAvailability(_ call: CAPPluginCall) { call.resolve(LessonAnalyzer.availability()) }

    @objc func downloadModel(_ call: CAPPluginCall) {
        do { try AIModel.shared.download(); call.resolve(LessonAnalyzer.availability()) } catch { call.reject(error.localizedDescription) }
    }

    @objc func cancelDownload(_ call: CAPPluginCall) { AIModel.shared.cancel(); call.resolve() }

    @objc func removeModel(_ call: CAPPluginCall) { AIModel.shared.remove(); call.resolve() }

    @objc func analyze(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { call.reject("Das Transkript wurde nicht gefunden."); return }
        let language = call.getString("language") ?? "de", subject = call.getString("subject") ?? ""
        let topic = call.getString("topic") ?? ""
        analysis?.cancel()
        let background = AnalysisBackground.shared
        background.onExpire = { [weak self] in self?.analysis?.cancel() }
        background.begin(title: topic.isEmpty ? "KI-Analyse" : "KI-Analyse: \(topic)")
        analysis = Task { [weak self] in
            do {
                let text = try await LessonAnalyzer.analyze(id: id, language: language, subject: subject) { value in
                    background.progress(value)
                    DispatchQueue.main.async { self?.notifyListeners("analysis", data: ["id": id, "progress": value]) }
                }
                background.end(success: true)
                call.resolve(["text": text])
            } catch is CancellationError { background.end(success: false); call.reject("Abgebrochen.")
            } catch { background.end(success: false); call.reject(error.localizedDescription) }
        }
    }

    @objc func cancelAnalysis(_ call: CAPPluginCall) { analysis?.cancel(); analysis = nil; call.resolve() }
}

// MARK: - KI-Analyse im Hintergrund

/// Keeps the analysis going when the student switches apps or locks the iPad.
/// iPadOS 26: a "continued processing" task, which the system shows with its progress and which may use
/// the graphics chip on iPads that allow it. Otherwise (or without that permission) the work pauses
/// in the background, because iOS does not let apps in the background use the graphics chip,
/// and simply goes on when the app is back in front.
final class AnalysisBackground {
    static let shared = AnalysisBackground()
    static let identifier = "de.vonhuelsen.handwritten.analysis"
    var onExpire: (() -> Void)?
    private let lock = NSLock()
    private var registered = false
    private var task: AnyObject?
    private var finished: Bool?
    private var gpu = false
    private var inBackground = false

    private init() {
        let center = NotificationCenter.default
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: nil) { [weak self] _ in self?.set { $0.inBackground = true } }
        center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: nil) { [weak self] _ in self?.set { $0.inBackground = false } }
        #if canImport(llama)
        LlamaEngine.gate = { [weak self] in try self?.waitWhileBlocked() }
        #endif
    }

    private func set(_ change: (AnalysisBackground) -> Void) { lock.lock(); change(self); lock.unlock() }

    /// True while the app is in the background and may not use the graphics chip.
    private var blocked: Bool { lock.lock(); defer { lock.unlock() }; return inBackground && !(task != nil && gpu) }

    private func waitWhileBlocked() throws {
        while blocked {
            if Task.isCancelled { throw CancellationError() }
            Thread.sleep(forTimeInterval: 0.5)
        }
    }

    func begin(title: String) {
        set { $0.finished = nil; $0.task = nil; $0.gpu = false }
        guard #available(iOS 26.0, *) else { return }
        let scheduler = BGTaskScheduler.shared
        if !registered {
            registered = scheduler.register(forTaskWithIdentifier: Self.identifier, using: nil) { [weak self] t in self?.attach(t) }
        }
        let request = BGContinuedProcessingTaskRequest(identifier: Self.identifier, title: title, subtitle: "")
        request.strategy = .fail
        let gpuAllowed = BGTaskScheduler.supportedResources.contains(.gpu)
        if gpuAllowed { request.requiredResources = .gpu }
        set { $0.gpu = gpuAllowed }
        do { try scheduler.submit(request) } catch { log("KI-Analyse: Hintergrund nicht möglich (\(error.localizedDescription))") }
    }

    @available(iOS 26.0, *)
    private func attach(_ bgTask: BGTask) {
        guard let t = bgTask as? BGContinuedProcessingTask else { bgTask.setTaskCompleted(success: false); return }
        t.progress.totalUnitCount = 100
        t.expirationHandler = { [weak self] in self?.onExpire?() }
        lock.lock()
        if let done = finished { lock.unlock(); t.setTaskCompleted(success: done); return }
        task = t
        lock.unlock()
    }

    func progress(_ value: Double) {
        guard #available(iOS 26.0, *) else { return }
        lock.lock(); let t = task as? BGContinuedProcessingTask; lock.unlock()
        t?.progress.completedUnitCount = Int64(max(0, min(100, value * 100)))
    }

    func end(success: Bool) {
        lock.lock(); finished = success; let t = task; task = nil; lock.unlock()
        if #available(iOS 26.0, *), let t = t as? BGContinuedProcessingTask {
            t.progress.completedUnitCount = 100
            t.setTaskCompleted(success: success)
        }
    }
}

// MARK: - Storage

enum LectureStore {
    static var folder: URL {
        let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("Lectures", isDirectory: true)
        try? FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        // Lessons stay on this device; they are not part of iCloud backups.
        var values = URLResourceValues(); values.isExcludedFromBackup = true
        var mutable = url; try? mutable.setResourceValues(values)
        return url
    }
    static func json(_ id: String) -> URL { folder.appendingPathComponent("\(id).json") }
    static func audio(_ id: String) -> URL { folder.appendingPathComponent("\(id).m4a") }
    @discardableResult static func save(_ data: [String: Any], id: String) -> Bool {
        guard let bytes = try? JSONSerialization.data(withJSONObject: data) else { return false }
        do { try bytes.write(to: json(id), options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication]); return true }
        catch { return false }
    }
    static func load(_ id: String) -> [String: Any]? {
        guard let bytes = try? Data(contentsOf: json(id)) else { return nil }
        return try? JSONSerialization.jsonObject(with: bytes) as? [String: Any]
    }
    /// Recordings take a lot of space (about 30 MB per lesson). The text stays, the sound goes after a week.
    static let keepAudioDays: Double = 7
    static func all(except running: String? = nil) -> [[String: Any]] {
        let fm = FileManager.default
        let files = (try? fm.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        return files.filter { $0.pathExtension == "json" }.compactMap { load($0.deletingPathExtension().lastPathComponent) }
            .map { var d = $0; let id = d["id"] as? String ?? "", url = audio(id)
                if id != running, let a = try? fm.attributesOfItem(atPath: url.path), let date = a[.modificationDate] as? Date,
                   Date().timeIntervalSince(date) > keepAudioDays * 86400 { try? fm.removeItem(at: url) }
                let size = (try? fm.attributesOfItem(atPath: url.path))?[.size] as? NSNumber
                d["hasAudio"] = size != nil; d["audioMB"] = (size?.doubleValue ?? 0) / 1_000_000
                return d }
            .sorted { ($0["startedAt"] as? Double ?? 0) > ($1["startedAt"] as? Double ?? 0) }
    }
    static func remove(id: String) {
        try? FileManager.default.removeItem(at: json(id))
        try? FileManager.default.removeItem(at: audio(id))
    }
}

// MARK: - Transcription engines

/// One recognised passage, in seconds of recorded audio (pauses do not count).
/// One recognised word (or piece of text) with its time in the recording and how sure the recogniser was.
struct Word { var start: Double; var end: Double; var text: String; var confidence: Double }

struct Passage { var start: Double; var end: Double; var text: String; var confidence: Double = 1; var words: [Word] = [] }

/// Lessons in a foreign language mix German and that language. The whole recording is recognised in both
/// languages and compared sentence by sentence: the sentence ends of both recognitions cut the recording into
/// short pieces, and for every piece the language whose words were recognised more surely (and more completely)
/// wins. A recogniser listening to the wrong language produces few, unsure words, so the right one wins.
func mergeLanguages(_ first: [Passage], _ second: [Passage]) -> [Passage] {
    if second.isEmpty { return first }
    if first.isEmpty { return second }
    let words = [first.flatMap { $0.words }, second.flatMap { $0.words }]
    guard !words[0].isEmpty, !words[1].isEmpty else { return first } // older recogniser: no word times
    func sentenceEnds(_ w: [Word]) -> [Double] {
        w.filter { $0.text.trimmingCharacters(in: .whitespaces).last.map { ".?!".contains($0) } ?? false }.map { $0.end }
    }
    let all = words[0] + words[1]
    var cuts = ([all.map { $0.start }.min() ?? 0, all.map { $0.end }.max() ?? 0] + sentenceEnds(words[0]) + sentenceEnds(words[1])
        + first.map { $0.start } + second.map { $0.start }).sorted()
    cuts = cuts.reduce(into: [Double]()) { out, c in if let last = out.last, c - last < 0.6 { return }; out.append(c) }
    var chosen: [(Word, Int)] = []
    for i in 0..<max(0, cuts.count - 1) {
        let from = cuts[i], to = i == cuts.count - 2 ? .infinity : cuts[i + 1]
        let span = max(0.3, min(to, all.map { $0.end }.max() ?? to) - from)
        let inside = words.map { list in list.filter { let mid = ($0.start + $0.end) / 2; return mid >= from && mid < to } }
        let score = inside.map { list in list.reduce(0.0) { $0 + $1.confidence * max(0.05, $1.end - $1.start) } / span }
        let winner = score[1] > score[0] ? 1 : 0
        chosen += inside[winner].map { ($0, winner) }
    }
    // Back to passages: a new one where the language changes or after a longer pause.
    var out: [Passage] = []
    var piece: [Word] = [], lang = -1
    func flush() {
        guard let a = piece.first, let b = piece.last else { return }
        var text = ""
        for w in piece {
            let t = w.text.trimmingCharacters(in: .whitespaces)
            if t.isEmpty { continue }
            text += text.isEmpty || t.first.map({ ".,!?;:".contains($0) }) == true ? t : " " + t
        }
        let conf = piece.reduce(0.0) { $0 + $1.confidence } / Double(piece.count)
        if !text.isEmpty { out.append(Passage(start: a.start, end: b.end, text: text, confidence: conf, words: piece)) }
        piece = []
    }
    for (w, l) in chosen.sorted(by: { $0.0.start < $1.0.start }) {
        if l != lang || (piece.last.map { w.start - $0.end > 2 } ?? false) { flush(); lang = l }
        piece.append(w)
    }
    flush()
    return out
}

protocol Transcriber: AnyObject {
    var onFinal: ((Passage) -> Void)? { get set }
    var onVolatile: ((String) -> Void)? { get set }
    func append(_ buffer: AVAudioPCMBuffer, at time: Double)
    func finish() async
}

enum LectureError: LocalizedError {
    case noAccess, unavailable(String), busy
    var errorDescription: String? {
        switch self {
        case .noAccess: return "Bitte erlaube Mikrofon und Spracherkennung in den Einstellungen des iPad."
        case .unavailable(let why): return why
        case .busy: return "Es läuft bereits eine Aufnahme."
        }
    }
}

/// `terms`: names and technical words of the subject; the recogniser prefers them.
func makeTranscriber(locale: Locale, terms: [String] = [], progress: ((Double) -> Void)? = nil) async throws -> Transcriber {
    if #available(iOS 26.0, *), SpeechTranscriber.isAvailable {
        if let t = try? await AnalyzerTranscriber(locale: locale, terms: terms, progress: progress) { return t }
    }
    return try ClassicTranscriber(locale: locale, terms: terms)
}

@available(iOS 26.0, *)
final class AnalyzerTranscriber: Transcriber {
    var onFinal: ((Passage) -> Void)?
    var onVolatile: ((String) -> Void)?
    private let transcriber: SpeechTranscriber
    /// A second, quicker recogniser only for the live text: it answers within about a second, while the careful
    /// one above (which makes the saved transcript) waits for more context. Its results are never saved.
    private let fast: SpeechTranscriber
    private let analyzer: SpeechAnalyzer
    private let input: AsyncStream<AnalyzerInput>.Continuation
    private let format: AVAudioFormat
    private var converter: AVAudioConverter?
    private var results: Task<Void, Never>?
    private var fastResults: Task<Void, Never>?
    /// Unfinished text by audio range. The recogniser sends it piece by piece (one range after another) and
    /// finalises each piece later; showing only the newest piece made the live text look as if it were deleted.
    private var pieces: [(start: Double, end: Double, text: String)] = []
    private let piecesLock = NSLock()
    private var finalizedUntil = 0.0

    private func updatePieces(start: Double, end: Double, text: String?, final: Bool) -> String {
        piecesLock.lock(); defer { piecesLock.unlock() }
        if final { pieces.removeAll { $0.start < end - 0.05 }; finalizedUntil = max(finalizedUntil, end) }
        else if end <= finalizedUntil + 0.05 { /* the careful text for this part is already there */ }
        else {
            // A newer guess for a range replaces what was there from that point on.
            pieces.removeAll { $0.end > start + 0.05 }
            if let text, !text.isEmpty { pieces.append((start, end, text)) }
        }
        return pieces.map(\.text).joined(separator: " ")
    }

    init(locale: Locale, terms: [String] = [], progress: ((Double) -> Void)? = nil) async throws {
        guard let supported = await SpeechTranscriber.supportedLocale(equivalentTo: locale) else { throw LectureError.unavailable("Diese Sprache wird auf diesem iPad nicht unterstützt.") }
        transcriber = SpeechTranscriber(locale: supported, transcriptionOptions: [], reportingOptions: [.volatileResults], attributeOptions: [.audioTimeRange, .transcriptionConfidence])
        fast = SpeechTranscriber(locale: supported, transcriptionOptions: [], reportingOptions: [.volatileResults, .fastResults], attributeOptions: [.audioTimeRange])
        // The language model is downloaded once by the system and then works offline.
        if let request = try await AssetInventory.assetInstallationRequest(supporting: [transcriber, fast]) {
            let poll = Task { while !Task.isCancelled { progress?(request.progress.fractionCompleted); try? await Task.sleep(nanoseconds: 300_000_000) } }
            defer { poll.cancel() }
            try await request.downloadAndInstall()
        }
        analyzer = SpeechAnalyzer(modules: [transcriber, fast])
        if !terms.isEmpty {
            let context = AnalysisContext()
            context.contextualStrings[.general] = terms
            try? await analyzer.setContext(context)
        }
        guard let best = await SpeechAnalyzer.bestAvailableAudioFormat(compatibleWith: [transcriber, fast]) else { throw LectureError.unavailable("Kein passendes Audioformat.") }
        format = best
        let (stream, continuation) = AsyncStream<AnalyzerInput>.makeStream()
        input = continuation
        let analyzer = self.analyzer
        Task { do { try await analyzer.start(inputSequence: stream) } catch { log("Spracherkennung: Start fehlgeschlagen \(error.localizedDescription)") } }
        let transcriber = self.transcriber
        results = Task { [weak self] in
            do {
                for try await result in transcriber.results {
                    let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
                    if result.isFinal {
                        // Every word with its time and how sure the recogniser was (for lessons in two languages).
                        var words: [Word] = []
                        for run in result.text.runs {
                            let piece = String(result.text[run.range].characters)
                            guard let range = run.audioTimeRange else { if !words.isEmpty { words[words.count - 1].text += piece }; continue }
                            words.append(Word(start: range.start.seconds, end: range.end.seconds, text: piece, confidence: run.transcriptionConfidence ?? 0.5))
                        }
                        let confidence = words.isEmpty ? 0.5 : words.reduce(0.0) { $0 + $1.confidence } / Double(words.count)
                        if !text.isEmpty { self?.onFinal?(Passage(start: result.range.start.seconds, end: result.range.end.seconds, text: text, confidence: confidence, words: words)) }
                        if let rest = self?.updatePieces(start: result.range.start.seconds, end: result.range.end.seconds, text: nil, final: true) { self?.onVolatile?(rest) }
                    }
                    // Unfinished guesses come from the quick recogniser below.
                }
            } catch { log("Spracherkennung: Fehler \(error.localizedDescription)") }
        }
        let fast = self.fast
        fastResults = Task { [weak self] in
            do {
                for try await result in fast.results {
                    let text = String(result.text.characters).trimmingCharacters(in: .whitespacesAndNewlines)
                    // Shown until the careful recogniser has finished that part (then it is removed above).
                    if let all = self?.updatePieces(start: result.range.start.seconds, end: result.range.end.seconds, text: text, final: false) { self?.onVolatile?(all) }
                }
            } catch { log("Schnelle Erkennung: Fehler \(error.localizedDescription)") }
        }
    }

    func append(_ buffer: AVAudioPCMBuffer, at time: Double) {
        guard let converted = convert(buffer) else { return }
        input.yield(AnalyzerInput(buffer: converted))
    }

    private func convert(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        if buffer.format == format { return buffer }
        if converter == nil || converter?.inputFormat != buffer.format { converter = AVAudioConverter(from: buffer.format, to: format) }
        guard let converter else { return nil }
        let capacity = AVAudioFrameCount(Double(buffer.frameLength) * format.sampleRate / buffer.format.sampleRate) + 32
        guard let out = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else { return nil }
        var fed = false, error: NSError?
        converter.convert(to: out, error: &error) { _, status in
            if fed { status.pointee = .noDataNow; return nil }
            fed = true; status.pointee = .haveData; return buffer
        }
        return error == nil && out.frameLength > 0 ? out : nil
    }

    func finish() async {
        input.finish()
        try? await analyzer.finalizeAndFinishThroughEndOfInput()
        _ = await results?.value
        fastResults?.cancel()
    }
}

/// Pre-iPadOS 26: on-device SFSpeechRecognizer. A request is restarted about every
/// 50 seconds so long lessons never hit the recogniser's limits.
final class ClassicTranscriber: Transcriber {
    var onFinal: ((Passage) -> Void)?
    var onVolatile: ((String) -> Void)?
    private let recognizer: SFSpeechRecognizer
    private let terms: [String]
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var requestStart = 0.0
    private var pending = 0
    private var generation = 0
    private var drained: CheckedContinuation<Void, Never>?

    init(locale: Locale, terms: [String] = []) throws {
        self.terms = terms
        guard let r = SFSpeechRecognizer(locale: locale), r.isAvailable else { throw LectureError.unavailable("Die Spracherkennung ist auf diesem iPad gerade nicht verfügbar.") }
        guard r.supportsOnDeviceRecognition else { throw LectureError.unavailable("Dieses iPad kann diese Sprache nicht ohne Internet erkennen.") }
        recognizer = r
    }

    private func begin(at time: Double) {
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.requiresOnDeviceRecognition = true
        req.shouldReportPartialResults = true
        if #available(iOS 16.0, *) { req.addsPunctuation = true }
        req.taskHint = .dictation
        if !terms.isEmpty { req.contextualStrings = terms }
        let offset = time
        generation += 1
        let mine = generation
        pending += 1
        task = recognizer.recognitionTask(with: req) { [weak self] result, error in
            guard let self else { return }
            if let result {
                let text = result.bestTranscription.formattedString
                if result.isFinal {
                    let segs = result.bestTranscription.segments
                    if !text.isEmpty { self.onFinal?(Passage(start: offset + (segs.first?.timestamp ?? 0), end: offset + ((segs.last.map { $0.timestamp + $0.duration }) ?? 0), text: text)) }
                    if mine == self.generation { self.onVolatile?("") }
                } else if mine == self.generation { self.onVolatile?(text) }
            }
            if result?.isFinal == true || error != nil { self.done() }
        }
        request = req; requestStart = time
    }

    private func done() {
        pending -= 1
        if pending <= 0, let c = drained { drained = nil; c.resume() }
    }

    func append(_ buffer: AVAudioPCMBuffer, at time: Double) {
        if request == nil { begin(at: time) }
        else if time - requestStart > 50 { request?.endAudio(); begin(at: time) }
        request?.append(buffer)
    }

    func finish() async {
        request?.endAudio(); request = nil
        guard pending > 0 else { return }
        await withCheckedContinuation { (c: CheckedContinuation<Void, Never>) in
            drained = c
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) { [weak self] in if let c = self?.drained { self?.drained = nil; c.resume() } }
        }
    }
}

// MARK: - Recording session

final class LectureSession {
    static let shared = LectureSession()
    var onChange: (([String: Any]) -> Void)?

    private(set) var id: String?
    private var state = "idle" // idle | recording | paused
    private var pauseReason = ""
    private var startedAt = Date()
    private var locale = "de-DE"
    private var room = "near" // near | classroom | hall
    private var subject = "general"
    private var terms: [String] = []
    private var secondLocale: String? // foreign-language lesson: also recognised in this language afterwards
    private var secondTerms: [String] = []
    private var voice = VoiceLift(room: "near")
    private var passages: [Passage] = []
    private var markers: [Double] = []
    private var volatile = ""
    private var engine: AVAudioEngine?
    private var file: AVAudioFile?
    private var transcriber: Transcriber?
    private var recorded = 0.0 // seconds of audio, pauses excluded
    private var audioOffset = 0.0 // continued recording: where the current sound file starts in the transcript
    private var prep = "idle" // loading | ready | unavailable
    private var prepProgress = 0.0
    private var level = 0.0
    private var lastLevelSent = Date.distantPast
    private var pending: [(AVAudioPCMBuffer, Double)] = [] // audio held back until speech recognition is ready
    private var pendingSeconds = 0.0
    private var missedText = false
    private let queue = DispatchQueue(label: "lecture.state")
    private var observers: [NSObjectProtocol] = []

    static func availability(locale: Locale) async -> [String: Any] {
        var engine = "none", why = ""
        if #available(iOS 26.0, *), SpeechTranscriber.isAvailable, await SpeechTranscriber.supportedLocale(equivalentTo: locale) != nil { engine = "analyzer" }
        else if let r = SFSpeechRecognizer(locale: locale), r.supportsOnDeviceRecognition { engine = "classic" }
        else { why = "Dieses iPad kann diese Sprache nicht ohne Internet erkennen." }
        return ["available": engine != "none", "engine": engine, "reason": why,
                "microphone": AVAudioSession.sharedInstance().recordPermission == .granted,
                "speech": SFSpeechRecognizer.authorizationStatus() == .authorized]
    }

    func snapshot() -> [String: Any] { queue.sync { snapshotLocked() } }

    /// Call only on `queue`.
    private func snapshotLocked() -> [String: Any] {
        do {
            var d: [String: Any] = ["state": state, "reason": pauseReason, "duration": recorded, "volatile": volatile, "prep": prep, "progress": prepProgress, "level": level, "missedText": missedText]
            if let id { d["id"] = id; d["startedAt"] = startedAt.timeIntervalSince1970 * 1000; d["locale"] = locale; d["room"] = room; d["subject"] = subject; if let secondLocale { d["secondLocale"] = secondLocale }; if audioOffset > 0 { d["audioOffset"] = audioOffset } }
            d["passages"] = passages.map { ["start": $0.start, "end": $0.end, "text": $0.text] }
            d["markers"] = markers
            return d
        }
    }

    private var sentPassages = -1

    /// Tells the app about a change. The full text goes along only when it changed: the small updates several
    /// times a second (level, live words) would otherwise carry the whole lesson each time and make the app lag.
    private func changed(persist: Bool = false) {
        let (snap, withText, extra) = queue.sync { () -> ([String: Any], Bool, [String: Any]) in
            let snap = snapshotLocked()
            let count = passages.count
            var send = false
            if persist || count != sentPassages { sentPassages = count; send = true }
            return (snap, send, ["terms": terms, "secondTerms": secondTerms])
        }
        // Keep what the recording itself does not know (topic, analysis) when saving.
        if persist, let id = snap["id"] as? String { var d = (LectureStore.load(id) ?? [:]).merging(snap) { $1 }; d["volatile"] = nil; d.merge(extra) { $1 }; LectureStore.save(d, id: id) }
        var event = snap
        if !withText { event["passages"] = nil }
        DispatchQueue.main.async { self.onChange?(event) }
    }

    /// Recording starts at once; speech recognition (and a first-time language download)
    /// is prepared alongside. Audio recorded meanwhile is handed over as soon as it is ready.
    func start(locale: String, room: String = "near", subject: String = "general", terms: [String] = [], live: Bool = true, secondLocale: String? = nil, secondTerms: [String] = [], continueId: String? = nil) async throws -> [String: Any] {
        log("start(\(locale)) aufgerufen, läuft schon: \(id != nil), fortsetzen: \(continueId ?? "-")")
        if id != nil { return snapshot() } // already running: show it instead of failing
        guard AVAudioSession.sharedInstance().recordPermission == .granted, SFSpeechRecognizer.authorizationStatus() == .authorized else { throw LectureError.noAccess }
        // Continuing a finished (or accidentally stopped) recording: same transcript, new text is added at the end.
        let old = continueId.flatMap { LectureStore.load($0) }
        if continueId != nil && old == nil { throw LectureError.unavailable("Die Aufnahme wurde nicht gefunden.") }
        let newId = continueId ?? "lesson-\(Int(Date().timeIntervalSince1970))"
        let locale = old?["locale"] as? String ?? locale, room = old?["room"] as? String ?? room, subject = old?["subject"] as? String ?? subject
        let terms = old?["terms"] as? [String] ?? terms, secondLocale = old == nil ? secondLocale : old?["secondLocale"] as? String, secondTerms = old?["secondTerms"] as? [String] ?? secondTerms
        let oldPassages: [Passage] = (old?["passages"] as? [[String: Any]] ?? []).compactMap { p in
            guard let s = (p["start"] as? NSNumber)?.doubleValue, let e = (p["end"] as? NSNumber)?.doubleValue, let t = p["text"] as? String else { return nil }
            return Passage(start: s, end: e, text: t)
        }
        let oldMarkers = (old?["markers"] as? [NSNumber] ?? []).map { $0.doubleValue }
        // A short gap between the old and the new part, so they become separate paragraphs.
        let offset = old == nil ? 0 : max((old?["duration"] as? NSNumber)?.doubleValue ?? 0, oldPassages.map(\.end).max() ?? 0) + 5
        let started = (old?["startedAt"] as? NSNumber).map { Date(timeIntervalSince1970: $0.doubleValue / 1000) } ?? Date()
        if old != nil {
            // The analysis described the old text only.
            if var d = old, d["analysis"] != nil { d["analysisStale"] = true; LectureStore.save(d, id: newId) }
            try? FileManager.default.removeItem(at: LectureStore.audio(newId)) // a new sound file is started; the text stays
        }
        queue.sync {
            id = newId; self.locale = locale; self.room = room; self.subject = subject; self.terms = terms; self.secondLocale = secondLocale; self.secondTerms = secondTerms; voice = VoiceLift(room: room); startedAt = started; passages = oldPassages; markers = oldMarkers; volatile = ""; recorded = offset; audioOffset = offset; pauseReason = ""
            prep = live ? "loading" : "off"; prepProgress = 0; pending = []; pendingSeconds = 0; missedText = !live && old != nil; transcriber = nil; sentPassages = -1 // continued without live text: recognise the new part afterwards
        }
        do { try configureAudioSession(); try startEngine() }
        catch { queue.sync { id = nil; state = "idle"; prep = "idle" }; file = nil; if old == nil { LectureStore.remove(id: newId) }; throw error }
        observe()
        changed(persist: true)
        // Without live text only the sound is recorded (saves battery); the text is recognised afterwards.
        if live { prepareTranscriber(locale: locale, terms: terms, for: newId) } else { log("Live-Text aus: nur Aufnahme") }
        return snapshot()
    }

    private func prepareTranscriber(locale: String, terms: [String], for lesson: String) {
        Task {
            log("Spracherkennung: vorbereiten")
            let t = try? await makeTranscriber(locale: Locale(identifier: locale), terms: terms) { [weak self] fraction in
                self?.queue.async { self?.prepProgress = fraction }; self?.changed()
            }
            guard queue.sync(execute: { id }) == lesson else { await t?.finish(); return } // stopped meanwhile
            log("Spracherkennung: \(t.map { String(describing: type(of: $0)) } ?? "nicht verfügbar")")
            guard let t else { queue.sync { prep = "unavailable"; pending = []; missedText = true }; changed(persist: true); return }
            t.onFinal = { [weak self] p in self?.queue.async { self?.passages.append(p) }; self?.changed(persist: true) }
            t.onVolatile = { [weak self] text in self?.queue.async { self?.volatile = text } } // sent with the next level update (every 0.2 s)
            queue.sync {
                for (buffer, time) in pending { t.append(buffer, at: time) }
                pending = []; pendingSeconds = 0; transcriber = t; prep = "ready"
            }
            changed()
        }
    }

    private static func copy(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer? {
        guard let out = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: buffer.frameLength) else { return nil }
        out.frameLength = buffer.frameLength
        let n = Int(buffer.frameLength), channels = Int(buffer.format.channelCount)
        if let src = buffer.floatChannelData, let dst = out.floatChannelData { for c in 0..<channels { dst[c].update(from: src[c], count: n) } }
        else if let src = buffer.int16ChannelData, let dst = out.int16ChannelData { for c in 0..<channels { dst[c].update(from: src[c], count: n) } }
        return out
    }

    private func configureAudioSession() throws {
        let s = AVAudioSession.sharedInstance()
        log("Audio-Sitzung: Kategorie setzen")
        // playAndRecord + mixWithOthers: works next to other audio in the app (e.g. an ad video)
        // instead of having to tear it down first, which can block the audio system.
        // Far away speakers: "measurement" switches off the system's voice processing, which is tuned
        // for someone talking right into the iPad and tends to swallow a distant voice. VoiceLift evens the level instead.
        let far = queue.sync(execute: { room }) != "near"
        try s.setCategory(.playAndRecord, mode: far ? .measurement : .default, options: [.mixWithOthers, .defaultToSpeaker, .allowBluetoothA2DP])
        log("Audio-Sitzung: aktivieren")
        try s.setActive(true, options: [])
        log("Audio-Sitzung: aktiv")
        if far { preferRoomMicrophone(s, hall: queue.sync(execute: { room }) == "hall") }
    }

    /// Classroom and hall: listen all around, so the teacher and the board (behind the iPad) are heard as well as
    /// the student and classmates in front of the screen. The built-in microphones are used together
    /// (omnidirectional); a direction-only pickup is just the fallback. VoiceLift evens out near and far voices.
    /// Only with the built-in microphone (not when a headset or external microphone is in use).
    private func preferRoomMicrophone(_ s: AVAudioSession, hall: Bool) {
        guard s.currentRoute.inputs.first?.portType == .builtInMic, let mic = s.availableInputs?.first(where: { $0.portType == .builtInMic }) else { return }
        let sources = mic.dataSources ?? []
        log("Mikrofon: verfügbar \(sources.map { "\($0.dataSourceName) [\($0.orientation?.rawValue ?? "-")] \(($0.supportedPolarPatterns ?? []).map { $0.rawValue })" })")
        let wanted: [AVAudioSession.PolarPattern] = [.omnidirectional, .subcardioid, .cardioid]
        let back = sources.first { $0.orientation == .back }
        var choice: (AVAudioSessionDataSourceDescription, AVAudioSession.PolarPattern)?
        if let back, let pattern = wanted.first(where: { back.supportedPolarPatterns?.contains($0) == true }) { choice = (back, pattern) }
        else if let any = sources.first(where: { $0.supportedPolarPatterns?.contains(.omnidirectional) == true }) { choice = (any, .omnidirectional) }
        guard let (source, pattern) = choice else { log("Mikrofon: keine passende Richtung verfügbar"); return }
        do {
            try source.setPreferredPolarPattern(pattern)
            try mic.setPreferredDataSource(source)
            try s.setPreferredInput(mic)
            log("Mikrofon: \(source.dataSourceName), \(pattern.rawValue)")
        } catch { log("Mikrofon: \(error.localizedDescription)") }
    }

    private func startEngine() throws {
        guard let id else { return }
        log("Engine: vorbereiten")
        let engine = AVAudioEngine(), input = engine.inputNode, format = input.outputFormat(forBus: 0)
        guard format.sampleRate > 0, format.channelCount > 0 else { throw LectureError.unavailable("Kein Mikrofon gefunden.") }
        if file == nil {
            let url = LectureStore.audio(id)
            let settings: [String: Any] = [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: format.sampleRate, AVNumberOfChannelsKey: format.channelCount, AVEncoderBitRateKey: 48000]
            file = try AVAudioFile(forWriting: url, settings: settings, commonFormat: format.commonFormat, interleaved: format.isInterleaved)
        }
        input.installTap(onBus: 0, bufferSize: 4096, format: format) { [weak self] buffer, _ in
            guard let self else { return }
            self.voice.process(buffer)
            try? self.file?.write(from: buffer)
            let seconds = Double(buffer.frameLength) / format.sampleRate
            var rms: Float = 0
            if let data = buffer.floatChannelData, buffer.frameLength > 0 { let n = Int(buffer.frameLength); var sum: Float = 0; for i in 0..<n { sum += data[0][i] * data[0][i] }; rms = (sum / Float(n)).squareRoot() }
            let send = self.queue.sync { () -> Bool in
                let time = self.recorded
                if let t = self.transcriber { t.append(buffer, at: time) }
                else if self.prep == "loading" {
                    // Hold back up to three minutes; longer gaps are filled from the audio file later.
                    if self.pendingSeconds < 180, let c = LectureSession.copy(buffer) { self.pending.append((c, time)); self.pendingSeconds += seconds } else { self.missedText = true }
                }
                self.recorded += seconds
                self.level = Double(min(1, rms * 6))
                if Date().timeIntervalSince(self.lastLevelSent) > 0.2 { self.lastLevelSent = Date(); return true }
                return false
            }
            if send { self.changed() }
        }
        engine.prepare()
        log("Engine: starten")
        try engine.start()
        log("Engine: läuft")
        self.engine = engine
        queue.sync { state = "recording"; pauseReason = "" }
    }

    private func stopEngine() {
        engine?.inputNode.removeTap(onBus: 0)
        engine?.stop()
        engine = nil
    }

    private func observe() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] note in
            guard let self, let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
            if type == .began { self.pause(reason: "interrupted") }
            else if self.queue.sync(execute: { self.pauseReason }) == "interrupted" { try? self.resume() }
        })
        observers.append(center.addObserver(forName: .AVAudioEngineConfigurationChange, object: nil, queue: .main) { [weak self] _ in
            guard let self, self.queue.sync(execute: { self.state }) == "recording" else { return }
            log("Mikrofon: System hat umgeschaltet, starte neu")
            self.restartEngine(attempt: 1)
        })
    }

    /// Restarts the microphone after the system changed it. Tries a few times; if it still fails, the recording
    /// is shown as paused (with "Fortsetzen") instead of looking as if it were still recording.
    private func restartEngine(attempt: Int) {
        stopEngine()
        do { try startEngine(); changed(); log("Mikrofon: läuft wieder (Versuch \(attempt))") }
        catch {
            log("Mikrofon: Neustart fehlgeschlagen (\(attempt)): \(error.localizedDescription)")
            if attempt < 4 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.4 * Double(attempt)) { [weak self] in
                    guard let self, self.queue.sync(execute: { self.state }) == "recording" else { return }
                    try? AVAudioSession.sharedInstance().setActive(true, options: [])
                    self.restartEngine(attempt: attempt + 1)
                }
            } else {
                queue.sync { state = "paused"; pauseReason = "interrupted" }
                changed(persist: true)
            }
        }
    }

    func pause(reason: String) {
        guard queue.sync(execute: { state }) == "recording" else { return }
        stopEngine()
        queue.sync { state = "paused"; pauseReason = reason }
        changed(persist: true)
    }

    /// idle | recording | paused | stopped
    var status: String { queue.sync { state } }

    /// „Lösen“ from Control Center: only the text of roughly the last `seconds` (like recentText in src/solve.ts).
    func recentText(seconds: Double = 120) -> (text: String, subject: String)? {
        queue.sync {
            guard state == "recording" || state == "paused" else { return nil }
            let from = max(0, recorded - seconds)
            var parts = passages.filter { $0.end >= from }.map { $0.text.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
            let v = volatile.trimmingCharacters(in: .whitespacesAndNewlines)
            if !v.isEmpty { parts.append(v) }
            return (String(parts.joined(separator: " ").suffix(4500)), subject == "general" ? "" : subject)
        }
    }

    func resume() throws {
        guard queue.sync(execute: { state }) == "paused" else { return }
        try configureAudioSession(); try startEngine()
        changed(persist: true)
    }

    func mark() -> Double {
        let t = queue.sync { () -> Double in markers.append(recorded); return recorded }
        changed(persist: true)
        return t
    }

    func stop() async -> [String: Any] {
        guard id != nil else { return snapshot() }
        stopEngine()
        let t = queue.sync { () -> Transcriber? in let t = transcriber; transcriber = nil; if prep == "loading" { missedText = true }; pending = []; prep = "idle"; level = 0; return t }
        await t?.finish()
        file = nil
        observers.forEach(NotificationCenter.default.removeObserver); observers = []
        try? AVAudioSession.sharedInstance().setActive(false, options: [.notifyOthersOnDeactivation])
        queue.sync { state = "stopped"; volatile = "" }
        changed(persist: true)
        var result = (queue.sync(execute: { id }).flatMap { LectureStore.load($0) } ?? [:]).merging(snapshot()) { $1 }; result["hasAudio"] = true; if let id, let size = (try? FileManager.default.attributesOfItem(atPath: LectureStore.audio(id).path))?[.size] as? NSNumber { result["audioMB"] = size.doubleValue / 1_000_000 }
        queue.sync { id = nil; state = "idle" }
        return result
    }

    /// Recognises a whole saved recording in one language.
    static func recognize(id: String, locale: String, terms: [String]) async throws -> ([Passage], Double) {
        let file = try AVAudioFile(forReading: LectureStore.audio(id))
        let t = try await makeTranscriber(locale: Locale(identifier: locale), terms: terms)
        let found = PassageBox()
        t.onFinal = { p in found.add(p) }
        let format = file.processingFormat, chunk: AVAudioFrameCount = 16384
        var time = 0.0
        while file.framePosition < file.length {
            guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: chunk) else { break }
            try file.read(into: buffer, frameCount: chunk)
            if buffer.frameLength == 0 { break }
            t.append(buffer, at: time)
            time += Double(buffer.frameLength) / format.sampleRate
            if t is ClassicTranscriber { try? await Task.sleep(nanoseconds: 2_000_000) }
        }
        await t.finish()
        return (found.sorted(), time)
    }

    /// Turns a saved recording into text again (e.g. when live recognition was not possible).
    static func transcribeSaved(id: String) async throws -> [String: Any] {
        guard var data = LectureStore.load(id) else { throw LectureError.unavailable("Die Aufnahme wurde nicht gefunden.") }
        let mainLocale = data["locale"] as? String ?? "de-DE"
        var (found, time) = try await recognize(id: id, locale: mainLocale, terms: data["terms"] as? [String] ?? [])
        // A continued recording: the sound file holds only the new part, the text before it stays.
        let offset = (data["audioOffset"] as? NSNumber)?.doubleValue ?? 0
        if let second = data["secondLocale"] as? String {
            log("Zweite Sprache: \(second)")
            if let other = try? await recognize(id: id, locale: second, terms: data["secondTerms"] as? [String] ?? []) {
                found = mergeLanguages(found, other.0)
            }
        }
        let before = (data["passages"] as? [[String: Any]] ?? []).filter { offset > 0 && (($0["start"] as? NSNumber)?.doubleValue ?? 0) < offset }
        data["passages"] = before + found.map { ["start": $0.start + offset, "end": $0.end + offset, "text": $0.text] }
        data["duration"] = offset + time
        data["state"] = "stopped"
        LectureStore.save(data, id: id)
        return data
    }
}

/// Thread-safe collection of recognised passages (results arrive on other threads).
/// Makes a distant voice easier to recognise: removes rumble below about 90 Hz (traffic,
/// footsteps, air conditioning) and slowly lifts quiet speech towards a steady level,
/// with a soft limit so loud moments never clip. Does nothing for "near".
final class VoiceLift {
    private let enabled: Bool
    private let maxGain: Float
    private var gain: Float = 1
    private var lastIn: [Float] = [], lastOut: [Float] = []
    init(room: String) {
        enabled = room != "near"
        maxGain = room == "hall" ? 8 : 4
    }
    func process(_ buffer: AVAudioPCMBuffer) {
        guard enabled, let data = buffer.floatChannelData, buffer.frameLength > 0 else { return }
        let n = Int(buffer.frameLength), channels = Int(buffer.format.channelCount)
        let a = Float(exp(-2 * Double.pi * 90 / buffer.format.sampleRate))
        if lastIn.count != channels { lastIn = Array(repeating: 0, count: channels); lastOut = lastIn }
        var sum: Float = 0
        for c in 0..<channels {
            let x = data[c]
            var px = lastIn[c], py = lastOut[c]
            for i in 0..<n { let v = x[i]; let y = a * (py + v - px); px = v; py = y; x[i] = y; if c == 0 { sum += y * y } }
            lastIn[c] = px; lastOut[c] = py
        }
        let rms = (sum / Float(n)).squareRoot()
        // Only follow actual sound, not silence (that would just amplify noise).
        if rms > 0.002 {
            let target = min(maxGain, max(1, 0.06 / rms))
            gain += (target - gain) * (target < gain ? 0.3 : 0.05)
        }
        let g = gain
        for c in 0..<channels { let x = data[c]; for i in 0..<n { x[i] = tanhf(x[i] * g) } }
    }
}

final class PassageBox {
    private var items: [Passage] = []
    private let queue = DispatchQueue(label: "lecture.passages")
    func add(_ p: Passage) { queue.sync { items.append(p) } }
    func sorted() -> [Passage] { queue.sync { items.sorted { $0.start < $1.start } } }
}

/// Diagnostics for the console (visible with `devicectl … --console` or in Xcode).
func log(_ message: String) {
    print("[Transkribieren] \(message)"); fflush(stdout)
}
