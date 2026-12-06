import Foundation
import Network
import CryptoKit
#if canImport(llama)
import llama
#endif

/// „KI-Analyse“: summarises a saved transcript with a small language model (Qwen3.5 2B, about 1.3 GB)
/// that runs entirely on the device through llama.cpp. The model is downloaded once, only over Wi-Fi,
/// when the student first asks for an analysis. The transcript never leaves the device.
///
/// A double lesson has 10,000 words or more. The model reads it in sections of about 3,000 tokens,
/// writes notes for each, condenses the notes if they are still too long, and writes the result last.
enum LessonAnalyzer {
    /// Characters of transcript per section (German: roughly 3.3 characters per token).
    static let sectionChars = 18000
    /// Notes handed to one condensing or final pass.
    static let notesChars = 9000

    static func availability() -> [String: Any] {
        var out = AIModel.shared.status()
        out["available"] = false
        #if canImport(llama)
        if #available(iOS 16.4, *) {
            if ProcessInfo.processInfo.physicalMemory < 3_500_000_000 {
                out["reason"] = "Für die KI-Analyse hat dieses iPad leider zu wenig Arbeitsspeicher."
            } else { out["available"] = true; out["reason"] = "" }
        } else { out["reason"] = "Die KI-Analyse braucht eine neuere Systemversion." }
        #else
        out["reason"] = "Die KI-Analyse läuft nur auf einem echten iPad, nicht im Simulator."
        #endif
        return out
    }

    /// The lesson as plain text: passages in order, marked moments flagged.
    static func lessonText(_ data: [String: Any]) -> String {
        let markers = data["markers"] as? [Double] ?? []
        let passages = (data["passages"] as? [[String: Any]] ?? []).compactMap { p -> (Double, Double, String)? in
            guard let text = p["text"] as? String, !text.trimmingCharacters(in: .whitespaces).isEmpty else { return nil }
            return (p["start"] as? Double ?? 0, p["end"] as? Double ?? 0, text.trimmingCharacters(in: .whitespacesAndNewlines))
        }.sorted { $0.0 < $1.0 }
        return passages.map { p in
            markers.contains { $0 >= p.0 - 5 && $0 <= p.1 + 3 } ? "[WICHTIG] \(p.2)" : p.2
        }.joined(separator: "\n")
    }

    /// Splits text into pieces of at most `limit` characters, at sentence ends where possible.
    static func split(_ text: String, limit: Int) -> [String] {
        var out: [String] = [], current = ""
        var sentences: [String] = []
        text.enumerateSubstrings(in: text.startIndex..., options: [.bySentences, .localized]) { s, _, _, _ in if let s { sentences.append(s) } }
        if sentences.isEmpty { sentences = [text] }
        for s in sentences {
            var piece = s
            while piece.count > limit { // a very long "sentence" (no punctuation from the recogniser)
                let cut = piece.index(piece.startIndex, offsetBy: limit)
                let space = piece[..<cut].lastIndex(of: " ") ?? cut
                if !current.isEmpty { out.append(current); current = "" }
                out.append(String(piece[..<space])); piece = String(piece[space...])
            }
            if current.count + piece.count > limit, !current.isEmpty { out.append(current); current = "" }
            current += piece
        }
        if !current.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { out.append(current) }
        // A tiny last piece is better read together with the one before it.
        if out.count > 1, let last = out.last, last.count < limit / 4 { out.removeLast(); out[out.count - 1] += last }
        return out
    }

    static func analyze(id: String, language: String, subject: String, progress: @escaping (Double) -> Void) async throws -> String {
        guard let data = LectureStore.load(id) else { throw AnalysisError("Das Transkript wurde nicht gefunden.") }
        let text = lessonText(data)
        guard text.count > 40 else { throw AnalysisError("Das Transkript enthält noch zu wenig Text für eine Analyse.") }
        let topic = (data["topic"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        #if canImport(llama)
        guard AIModel.shared.isReady else { throw AnalysisError("Lade zuerst das KI-Modell herunter.") }
        let path = AIModel.shared.file.path
        // The work runs on its own thread; cancelling the caller cancels it too.
        let worker = Task.detached(priority: .utility) {
            let engine = try LlamaEngine(path: path)
            return try Runner(engine: engine, topic: topic, subject: subject, english: language == "en", progress: progress).run(text)
        }
        let result = try await withTaskCancellationHandler { try await worker.value } onCancel: { worker.cancel() }
        var saved = LectureStore.load(id) ?? data
        saved["analysis"] = result; saved["analysisTopic"] = topic
        LectureStore.save(saved, id: id)
        return result
        #else
        throw AnalysisError(availability()["reason"] as? String ?? "")
        #endif
    }
}

struct AnalysisError: LocalizedError {
    let message: String
    init(_ message: String) { self.message = message }
    var errorDescription: String? { message }
}

// MARK: - The model file (download once, Wi-Fi only)

final class AIModel: NSObject, URLSessionDownloadDelegate {
    static let shared = AIModel()
    static let fileName = "Qwen3.5-2B-Q4_K_M.gguf"
    static let size: Int64 = 1_280_835_840
    static let sha256 = "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223"
    static let source = URL(string: "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/main/Qwen3.5-2B-Q4_K_M.gguf")!

    /// Called (on any thread) whenever state or progress changes.
    var onChange: (([String: Any]) -> Void)?
    private(set) var state = "missing" // missing, downloading, checking, ready
    private var progress = 0.0, error = "", lastSent = 0.0
    private let lock = NSLock()
    private let monitor = NWPathMonitor()
    private var path: NWPath?

    let folder: URL = {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("Models", isDirectory: true)
    }()
    var file: URL { folder.appendingPathComponent(Self.fileName) }
    var isReady: Bool { state == "ready" }

    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.background(withIdentifier: "de.vonhuelsen.handwritten.model")
        c.allowsCellularAccess = false
        c.allowsExpensiveNetworkAccess = false
        c.allowsConstrainedNetworkAccess = false
        c.isDiscretionary = false
        c.sessionSendsLaunchEvents = true
        return URLSession(configuration: c, delegate: self, delegateQueue: nil)
    }()

    private override init() {
        super.init()
        monitor.pathUpdateHandler = { [weak self] p in self?.path = p }
        monitor.start(queue: DispatchQueue(label: "ai-model-path"))
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues(); values.isExcludedFromBackup = true
        var dir = folder; try? dir.setResourceValues(values)
        let have = (try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int64) ?? nil
        if have == Self.size { state = "ready" } else if have != nil { try? FileManager.default.removeItem(at: file) }
        // A download started earlier may still be running in the background.
        if state != "ready" {
            session.getAllTasks { [weak self] tasks in
                guard let self, tasks.contains(where: { $0.state == .running || $0.state == .suspended }) else { return }
                self.update { $0.state = "downloading" }
            }
        }
    }

    func status() -> [String: Any] {
        lock.lock(); defer { lock.unlock() }
        return ["model": state, "progress": progress, "size": Double(Self.size), "error": error]
    }

    private func update(_ change: (AIModel) -> Void, force: Bool = true) {
        lock.lock(); change(self); let now = Date().timeIntervalSince1970
        let send = force || now - lastSent > 0.25
        if send { lastSent = now }
        lock.unlock()
        if send { onChange?(status()) }
    }

    /// Starts (or resumes) the download. Throws with a message for the student if that is not possible now.
    func download() throws {
        if state == "ready" || state == "downloading" || state == "checking" { return }
        if let p = path {
            guard p.status == .satisfied else { throw AnalysisError("Keine Internetverbindung. Verbinde das iPad mit einem WLAN.") }
            if p.isExpensive || p.isConstrained || !(p.usesInterfaceType(.wifi) || p.usesInterfaceType(.wiredEthernet)) {
                throw AnalysisError("Das KI-Modell wird nur im WLAN geladen. Verbinde das iPad mit einem WLAN.")
            }
        }
        let free = (try? folder.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]).volumeAvailableCapacityForImportantUsage) ?? nil
        if let free, free < Self.size + 400_000_000 {
            throw AnalysisError("Auf diesem iPad ist nicht genug Speicherplatz frei. Für das KI-Modell werden etwa 1,7 GB gebraucht.")
        }
        let task: URLSessionDownloadTask
        if let resume = try? Data(contentsOf: folder.appendingPathComponent("resume.data")) {
            task = session.downloadTask(withResumeData: resume)
            try? FileManager.default.removeItem(at: folder.appendingPathComponent("resume.data"))
        } else {
            task = session.downloadTask(with: Self.source)
        }
        task.countOfBytesClientExpectsToReceive = Self.size
        update { $0.state = "downloading"; $0.error = "" }
        task.resume()
    }

    func cancel() {
        session.getAllTasks { [weak self] tasks in
            for t in tasks { (t as? URLSessionDownloadTask)?.cancel(byProducingResumeData: { [weak self] data in
                guard let self, let data else { return }
                try? data.write(to: self.folder.appendingPathComponent("resume.data"))
            }) }
        }
        update { $0.state = "missing" }
    }

    func remove() {
        cancel()
        try? FileManager.default.removeItem(at: file)
        try? FileManager.default.removeItem(at: folder.appendingPathComponent("resume.data"))
        update { $0.state = "missing"; $0.progress = 0 }
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData _: Int64, totalBytesWritten: Int64, totalBytesExpectedToWrite: Int64) {
        let total = totalBytesExpectedToWrite > 0 ? totalBytesExpectedToWrite : Self.size
        update({ $0.state = "downloading"; $0.progress = min(1, Double(totalBytesWritten) / Double(total)) }, force: false)
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        // The temporary file is deleted after this call returns, so it is moved right away and checked afterwards.
        let checking = folder.appendingPathComponent("checking.gguf")
        try? FileManager.default.removeItem(at: checking)
        let status = (downloadTask.response as? HTTPURLResponse)?.statusCode ?? 200
        guard status == 200, (try? FileManager.default.moveItem(at: location, to: checking)) != nil else {
            log("KI-Modell: Download fehlgeschlagen (HTTP \(status))")
            update { $0.state = "missing"; $0.error = "Das KI-Modell konnte nicht geladen werden. Versuche es noch einmal." }
            return
        }
        update { $0.state = "checking"; $0.progress = 1 }
        DispatchQueue.global(qos: .userInitiated).async { [self] in
            if Self.hash(checking) == Self.sha256 {
                try? FileManager.default.removeItem(at: file)
                try? FileManager.default.moveItem(at: checking, to: file)
                update { $0.state = "ready" }
            } else {
                try? FileManager.default.removeItem(at: checking)
                log("KI-Modell: Prüfsumme stimmt nicht")
                update { $0.state = "missing"; $0.progress = 0; $0.error = "Das KI-Modell konnte nicht geladen werden. Versuche es noch einmal." }
            }
        }
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        guard let error else { return }
        let ns = error as NSError
        if let data = ns.userInfo[NSURLSessionDownloadTaskResumeData] as? Data {
            try? data.write(to: folder.appendingPathComponent("resume.data"))
        }
        if ns.code == NSURLErrorCancelled { return }
        log("KI-Modell: \(error.localizedDescription)")
        update { $0.state = "missing"; $0.error = "Der Download wurde unterbrochen. Tippe noch einmal, dann geht es weiter." }
    }

    private static func hash(_ url: URL) -> String {
        guard let handle = try? FileHandle(forReadingFrom: url) else { return "" }
        defer { try? handle.close() }
        var hasher = SHA256()
        while let chunk = try? handle.read(upToCount: 8 << 20), !chunk.isEmpty { hasher.update(data: chunk) }
        return hasher.finalize().map { String(format: "%02x", $0) }.joined()
    }
}

// MARK: - llama.cpp

#if canImport(llama)
/// One loaded model with one context. Not thread-safe: use from a single task.
final class LlamaEngine {
    private let model: OpaquePointer
    private let ctx: OpaquePointer
    private let vocab: OpaquePointer
    let contextTokens: Int

    init(path: String, contextTokens: Int = 20480) throws {
        llama_backend_init()
        var mp = llama_model_default_params()
        mp.n_gpu_layers = 99
        guard let m = llama_model_load_from_file(path, mp) else {
            throw AnalysisError("Das KI-Modell konnte nicht geöffnet werden. Lade es noch einmal herunter.")
        }
        var cp = llama_context_default_params()
        cp.n_ctx = UInt32(contextTokens)
        cp.n_batch = 512
        cp.n_ubatch = 512
        // The graphics chip does the work; two CPU threads are enough and save power.
        let threads: Int32 = 2
        cp.n_threads = threads
        cp.n_threads_batch = threads
        guard let c = llama_init_from_model(m, cp) else {
            llama_model_free(m)
            throw AnalysisError("Für die KI-Analyse ist gerade nicht genug Arbeitsspeicher frei. Schließe andere Apps und versuche es noch einmal.")
        }
        model = m; ctx = c; vocab = llama_model_get_vocab(m)
        self.contextTokens = contextTokens
    }

    deinit { llama_free(ctx); llama_model_free(model) }

    func tokenize(_ text: String) -> [llama_token] {
        let length = Int32(text.utf8.count)
        var tokens = [llama_token](repeating: 0, count: Int(length) + 16)
        var n = llama_tokenize(vocab, text, length, &tokens, Int32(tokens.count), false, true)
        if n < 0 {
            tokens = [llama_token](repeating: 0, count: Int(-n))
            n = llama_tokenize(vocab, text, length, &tokens, Int32(tokens.count), false, true)
        }
        return Array(tokens.prefix(Int(max(0, n))))
    }

    /// Qwen chat format with thinking switched off (an empty think block, as the model's own template does).
    func prompt(system: String, user: String) -> String {
        "<|im_start|>system\n\(system)<|im_end|>\n<|im_start|>user\n\(user)<|im_end|>\n<|im_start|>assistant\n<think>\n\n</think>\n\n"
    }

    /// Runs one prompt and returns the answer. `step` gets 0…1 while the answer is written.
    func generate(system: String, user: String, maxTokens: Int, step: (Double) -> Void) throws -> String {
        let tokens = tokenize(prompt(system: system, user: user))
        guard tokens.count + maxTokens < contextTokens else { throw TooLong() }
        let t0 = Date()
        llama_memory_clear(llama_get_memory(ctx), true)
        var i = 0
        while i < tokens.count {
            if Task.isCancelled { throw CancellationError() }
            var slice = Array(tokens[i..<min(i + 512, tokens.count)])
            try slice.withUnsafeMutableBufferPointer { try decode($0.baseAddress!, Int32($0.count)) }
            i += 512
        }
        let chain = llama_sampler_chain_init(llama_sampler_chain_default_params())
        defer { llama_sampler_free(chain) }
        // Summaries should stick to the transcript: always the most likely word, with a mild penalty against loops.
        llama_sampler_chain_add(chain, llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), 256, 1.05, 0, 0.3))
        llama_sampler_chain_add(chain, llama_sampler_init_greedy())
        let t1 = Date(); var generated = 0
        defer { lastStats = "prompt \(tokens.count) tok \(String(format: "%.1f", t1.timeIntervalSince(t0)))s, answer \(generated) tok \(String(format: "%.1f", Date().timeIntervalSince(t1)))s" }
        var bytes: [UInt8] = []
        var buffer = [CChar](repeating: 0, count: 256)
        for n in 0..<maxTokens {
            if Task.isCancelled { throw CancellationError() }
            var token = llama_sampler_sample(chain, ctx, -1)
            if llama_vocab_is_eog(vocab, token) { break }
            generated += 1
            let len = llama_token_to_piece(vocab, token, &buffer, Int32(buffer.count), 0, false)
            if len > 0 { bytes.append(contentsOf: buffer[0..<Int(len)].map { UInt8(bitPattern: $0) }) }
            if n % 8 == 0 { step(Double(n) / Double(maxTokens)) }
            try decode(&token, 1)
        }
        return String(decoding: bytes, as: UTF8.self)
            .replacingOccurrences(of: "<think>", with: "").replacingOccurrences(of: "</think>", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    struct TooLong: Error {}
    /// Timing of the last answer (for the log).
    private(set) var lastStats = ""

    /// Called before every step on the graphics chip. In the background without permission to use it,
    /// the app waits here until it is back in front (set by the app, nil on the Mac).
    static var gate: (() throws -> Void)?

    /// One step on the graphics chip. A step refused (e.g. right when the app went to the background) is repeated.
    private func decode(_ tokens: UnsafeMutablePointer<llama_token>, _ count: Int32) throws {
        for attempt in 0..<5 {
            try Self.gate?()
            if Task.isCancelled { throw CancellationError() }
            let rc = llama_decode(ctx, llama_batch_get_one(tokens, count))
            if rc == 0 { return }
            if rc == 1 { throw TooLong() }
            log("KI-Analyse: Schritt fehlgeschlagen (\(rc)), Versuch \(attempt + 1)")
            Thread.sleep(forTimeInterval: 0.5)
        }
        throw AnalysisError("Die KI-Analyse ist fehlgeschlagen. Versuche es noch einmal.")
    }
}

/// The summarising steps. Runs synchronously on a background task.
struct Runner {
    let engine: LlamaEngine
    let topic: String, subject: String, english: Bool
    let progress: (Double) -> Void
    /// For testing on the Mac: sees every intermediate result.
    var trace: ((String) -> Void)? = nil

    private var language: String { english ? "English" : "German" }
    private var answerIn: String { english ? "Answer in English." : "Antworte ausschließlich auf Deutsch." }
    private var none: String { english ? "none" : "keine" }
    private var context: String {
        var s = "The text is an automatic speech-to-text transcript of a school lesson"
        if !subject.isEmpty { s += " (subject: \(subject))" }
        s += ". Topic of the lesson: \(topic). The transcript has recognition errors and no speaker names; mostly the teacher speaks, sometimes students."
        return s
    }

    /// One section → content notes and, separately, the homework and dates mentioned in it.
    /// Dates are collected apart so that no condensing step can lose them.
    private func notes(_ section: String, step: (Double) -> Void, depth: Int = 0) throws -> (content: String, dates: [String]) {
        let system = """
        You write study notes for a student. \(context)
        Write in \(language). Use exactly this format:
        NOTES:
        - at most 6 short bullet points (at most 20 words each) with the facts, definitions, technical terms, names, numbers and examples of this section
        DATES:
        - every homework, test, appointment and deadline that is mentioned in this section, with exactly the details that were said (day, date, time, room, page); never add a detail that was not said; or "- \(none)"
        Lines starting with [WICHTIG] were marked as important by the student: always include their content.
        Leave out small talk, discipline and classroom organisation. Only use what is in the text, never add knowledge of your own. \(answerIn)
        """
        do {
            let answer = try engine.generate(system: system, user: "Transcript section:\n\n\(section)", maxTokens: 420, step: step)
            trace?("NOTES (\(engine.lastStats))\n\(answer)")
            return Self.parse(answer, none: none)
        } catch is LlamaEngine.TooLong where depth < 3 {
            let halves = LessonAnalyzer.split(section, limit: section.count / 2 + 1).map { try? notes($0, step: { _ in }, depth: depth + 1) }
            return (halves.compactMap { $0?.content }.joined(separator: "\n"), halves.flatMap { $0?.dates ?? [] })
        }
    }

    /// Splits an answer into its NOTES and DATES parts.
    static func parse(_ answer: String, none: String) -> (content: String, dates: [String]) {
        var content: [String] = [], dates: [String] = [], inDates = false
        for raw in answer.components(separatedBy: .newlines) {
            let line = raw.trimmingCharacters(in: .whitespaces)
            let upper = line.uppercased().replacingOccurrences(of: "*", with: "")
            if upper.hasPrefix("DATES") || upper.hasPrefix("TERMINE") { inDates = true; continue }
            if upper.hasPrefix("NOTES") || upper.hasPrefix("NOTIZEN") { inDates = false; continue }
            guard line.hasPrefix("-") || line.hasPrefix("•") || line.hasPrefix("*") else { continue }
            let text = line.drop(while: { "-•* ".contains($0) }).trimmingCharacters(in: .whitespaces)
            guard !text.isEmpty else { continue }
            if inDates {
                let lower = text.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: ".\"„“ "))
                if lower != none && lower != "none" && lower != "keine" && !lower.hasPrefix("keine ") && !lower.hasPrefix("none ") && !lower.hasPrefix("no ") { dates.append(text) }
            } else { content.append("- " + text) }
        }
        return (content.joined(separator: "\n"), dates)
    }

    private func condense(_ batch: String, step: (Double) -> Void) throws -> String {
        let system = """
        You merge the study notes of consecutive parts of one school lesson. \(context)
        Write at most 10 bullet points in \(language), each starting with "- ". Keep the order of the lesson and cover every part of the notes, the end as well as the beginning.
        Keep every point marked as important. Remove repetitions. Do not change facts and do not add anything. \(answerIn)
        """
        let answer = try engine.generate(system: system, user: "Notes:\n\n\(batch)", maxTokens: 600, step: step)
        trace?("CONDENSED\n\(answer)")
        return answer
    }

    private func final(_ notes: String, dates: [String], step: (Double) -> Void) throws -> String {
        let h = english ? ["Summary", "Key points", "Terms", "Homework and dates", "None mentioned."]
            : ["Zusammenfassung", "Das Wichtigste", "Fachbegriffe", "Aufgaben und Termine", "Keine genannt."]
        let system = """
        You help a student (about 13 years old) review a school lesson. \(context)
        Write in \(language), in simple and clear sentences. Only use what is in the notes and never add knowledge of your own.
        Use exactly this format with these four headings and nothing before or after:
        ## \(h[0])
        Three or four short sentences about what the lesson was about, from the beginning to the end of the lesson.
        ## \(h[3])
        - every homework, test and appointment from the list of dates; entries about the same thing are merged into one line; or "\(h[4])"
        ## \(h[1])
        - exactly 5 to 7 bullet points with the most important content of the whole lesson
        ## \(h[2])
        - Term: short explanation (4 to 6 terms)
        \(answerIn)
        """
        let list = dates.isEmpty ? "- \(none)" : dates.map { "- " + $0 }.joined(separator: "\n")
        let answer = try engine.generate(system: system, user: "Notes of the whole lesson:\n\n\(notes)\n\nHomework, tests and dates mentioned in the lesson (may contain repetitions):\n\(list)", maxTokens: 1000, step: step)
        trace?("FINAL (\(engine.lastStats))\n\(answer)")
        return answer
    }

    /// Small models tend to write long lists: at most 8 points per heading (homework and dates stay complete).
    static func trim(_ text: String) -> String {
        var out: [String] = [], count = 0, keepAll = false
        for line in text.components(separatedBy: "\n") {
            let t = line.trimmingCharacters(in: .whitespaces)
            if t.hasPrefix("#") { count = 0; keepAll = t.contains("Aufgaben") || t.contains("Homework"); out.append(line); continue }
            if t.hasPrefix("- ") || t.hasPrefix("* ") || t.hasPrefix("• ") {
                count += 1
                if count > 8 && !keepAll { continue }
            }
            out.append(line)
        }
        return out.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var headings: [String] { english ? ["Summary", "Key points", "Terms", "Homework and dates", "None mentioned."]
        : ["Zusammenfassung", "Das Wichtigste", "Fachbegriffe", "Aufgaben und Termine", "Keine genannt."] }

    /// The whole lesson in one pass: much faster, used whenever the transcript fits into the model's memory.
    /// Homework and dates are not part of it: a small model invents details there when it reads the whole lesson.
    private func direct(_ text: String, step: (Double) -> Void) throws -> String {
        let h = headings
        let system = """
        You help a student (about 13 years old) review a school lesson. \(context)
        Write in \(language), in simple and clear sentences. Only use what is said in the transcript and never add knowledge of your own.
        Lines starting with [WICHTIG] were marked as important by the student: always include their content.
        Use exactly this format with these three headings and nothing before or after:
        ## \(h[0])
        Three or four short sentences about what the lesson was about, from the beginning to the end of the lesson.
        ## \(h[1])
        - exactly 5 to 7 bullet points with the most important content of the whole lesson
        ## \(h[2])
        - Term: short explanation (4 to 6 terms)
        \(answerIn)
        """
        var answer = try engine.generate(system: system, user: "Transcript of the whole lesson:\n\n\(text)", maxTokens: 720, step: step)
        trace?("DIRECT (\(engine.lastStats))\n\(answer)")
        // Stopped at the length limit: drop the unfinished last line.
        if let last = answer.components(separatedBy: "\n").last, !last.isEmpty, !".!?)“\"".contains(last.last!) {
            answer = answer.components(separatedBy: "\n").dropLast().joined(separator: "\n")
        }
        return answer
    }

    /// Sentences that may be about homework, tests or dates, each with the sentence after it.
    static func dateExcerpt(_ text: String, limit: Int = 9000) -> String {
        let pattern = #"hausaufgabe|aufgabe|test\b|klassenarbeit|klausur|referat|abgabe|abgeben|vokabel|nachschreib|termin|mitbringen|\bseite\b|\braum\b|\buhr\b|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|morgen|nächste woche|januar|februar|märz|april|\bmai\b|juni|juli|august|september|oktober|november|dezember|homework|\bdue\b|\bpage\b|monday|tuesday|wednesday|thursday|friday|bring"#
        guard let re = try? NSRegularExpression(pattern: pattern, options: [.caseInsensitive]) else { return "" }
        var sentences: [String] = []
        text.enumerateSubstrings(in: text.startIndex..., options: [.bySentences, .localized]) { s, _, _, _ in if let s { sentences.append(s.trimmingCharacters(in: .whitespacesAndNewlines)) } }
        var keep = Set<Int>()
        for (i, s) in sentences.enumerated() where re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)) != nil {
            keep.insert(i); if i + 1 < sentences.count { keep.insert(i + 1) }
        }
        var out = "", last = -2
        for i in keep.sorted() {
            let piece = (i == last + 1 ? " " : "\n… ") + sentences[i]
            if out.count + piece.count > limit { break }
            out += piece; last = i
        }
        return out.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Homework, tests and dates from the sentences that mention them.
    private func dates(_ excerpt: String, step: (Double) -> Void) throws -> String {
        guard !excerpt.isEmpty else { return "- \(headings[4])" }
        let system = """
        You read excerpts of a school lesson transcript. \(context)
        List every homework, test, appointment and deadline that the teacher announces, as bullet points starting with "- ".
        Merge repetitions of the same thing into one point. Write what to do and the day, date, lesson, room and page exactly as said; never add a detail that was not said.
        Leave out tasks that are done during the lesson itself. If nothing is announced, write only "- \(headings[4])".
        Write in \(language). \(answerIn)
        """
        let answer = try engine.generate(system: system, user: "Excerpts:\n\n\(excerpt)", maxTokens: 400, step: step)
        trace?("DATES PASS (\(engine.lastStats))\n\(answer)")
        let lines = answer.components(separatedBy: .newlines).map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { $0.hasPrefix("-") || $0.hasPrefix("*") || $0.hasPrefix("•") }
            .map { "- " + $0.drop(while: { "-*• ".contains($0) }) }
        return lines.isEmpty ? "- \(headings[4])" : lines.joined(separator: "\n")
    }

    /// Puts the homework section right after the summary.
    static func insert(_ section: String, after first: String, into text: String) -> String {
        var lines = text.components(separatedBy: "\n")
        if let i = lines.indices.dropFirst().first(where: { lines[$0].hasPrefix("#") }) {
            lines.insert(contentsOf: [section, ""], at: i)
            return lines.joined(separator: "\n")
        }
        return text + "\n\n" + section
    }

    func run(_ text: String) throws -> String {
        if engine.tokenize(text).count + 1400 < engine.contextTokens {
            progress(0.02)
            let list = try dates(Self.dateExcerpt(text), step: { progress(0.04 + 0.12 * $0) })
            // Reading the lesson takes about a third of the rest, writing the summary the other two thirds.
            progress(0.3)
            let main = Self.trim(try direct(text, step: { progress(min(0.98, 0.3 + 0.68 * $0)) }))
            progress(1)
            return Self.insert("## \(headings[3])\n\(list)", after: headings[0], into: main)
        }
        let sections = LessonAnalyzer.split(text, limit: LessonAnalyzer.sectionChars)
        // Weights: every section 1, condensing about one step per 3 sections, the final pass 2.
        let total = Double(sections.count) + Double(sections.count / 3) + 2
        var done = 0.0
        let report = { (part: Double, weight: Double) in progress(min(0.98, 0.02 + 0.96 * (done + part * weight) / total)) }
        progress(0.02)
        var collected: [String] = [], dates: [String] = []
        for s in sections {
            let n = try notes(s, step: { report($0, 1) })
            collected.append(n.content); dates += n.dates
            done += 1
        }
        var joined = collected.joined(separator: "\n")
        var rounds = 0
        while joined.count > LessonAnalyzer.notesChars && collected.count > 1 && rounds < 4 {
            rounds += 1
            var batches: [String] = [], current = ""
            for n in collected {
                if current.count + n.count > LessonAnalyzer.notesChars / 2, !current.isEmpty { batches.append(current); current = "" }
                current += (current.isEmpty ? "" : "\n") + n
            }
            if !current.isEmpty { batches.append(current) }
            if batches.count == collected.count { // nothing could be grouped: pair them up
                batches = stride(from: 0, to: collected.count, by: 2).map { collected[$0..<min($0 + 2, collected.count)].joined(separator: "\n") }
            }
            let weight = max(0.5, Double(sections.count / 3) / Double(batches.count))
            var next: [String] = []
            for b in batches { next.append(try condense(b, step: { report($0, weight) })); done += weight }
            collected = next; joined = next.joined(separator: "\n")
        }
        // Dates are often repeated by the teacher: drop exact repetitions, keep at most 16.
        var seen = Set<String>()
        dates = Array(dates.filter { seen.insert($0.lowercased()).inserted }.prefix(16))
        trace?("DATES\n\(dates.joined(separator: "\n"))")
        done = max(done, total - 2)
        let result = Self.trim(try final(joined, dates: dates, step: { report($0, 2) }))
        progress(1)
        return result
    }
}
#endif
