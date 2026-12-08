import Foundation
import Network
import CryptoKit
#if canImport(llama)
import llama
#endif

/// „KI-Analyse“: summarises a saved transcript with a language model (Qwen3.5 4B, about 2.7 GB)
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
        // Only the topic is looked up online (an encyclopedia article); the transcript never leaves the iPad.
        let reference = await Reference.lookup(topic, english: language == "en")
        log("KI-Analyse: Lexikon \(reference == nil ? "nicht gefunden" : "\(reference!.count) Zeichen")")
        // The work runs on its own thread; cancelling the caller cancels it too.
        let worker = Task.detached(priority: .utility) {
            let engine = try LlamaEngine(path: path)
            return try Runner(engine: engine, topic: topic, subject: subject, english: language == "en", reference: reference, progress: progress).run(text)
        }
        let result = try await withTaskCancellationHandler { try await worker.value } onCancel: { worker.cancel() }
        var saved = LectureStore.load(id) ?? data
        saved["analysis"] = result; saved["analysisTopic"] = topic; saved["analysisStale"] = nil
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
    static let fileName = "Qwen3.5-4B-Q4_K_M.gguf"
    static let size: Int64 = 2_740_937_888
    static let sha256 = "00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4"
    static let source = URL(string: "https://huggingface.co/unsloth/Qwen3.5-4B-GGUF/resolve/main/Qwen3.5-4B-Q4_K_M.gguf")!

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
        // An older, smaller model from an earlier version is no longer used: free the space.
        for old in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where old.pathExtension == "gguf" && old.lastPathComponent != Self.fileName { try? FileManager.default.removeItem(at: old) }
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
    /// The prompt whose computed state is still in memory.
    private var lastPrompt: [llama_token] = []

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
        // Saves power: the start that equals the last prompt (the same instructions, as in the many short checks) is kept
        // in memory and not computed again. Where the model cannot cut its memory there, everything is computed anew.
        let memory = llama_get_memory(ctx)
        var i = min(zip(lastPrompt, tokens).prefix { $0 == $1 }.count, tokens.count - 1)
        if i < 16 || !llama_memory_seq_rm(memory, 0, Int32(i), -1) { llama_memory_clear(memory, true); i = 0 }
        lastPrompt = tokens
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
        hitLimit = generated >= maxTokens
        return String(decoding: bytes, as: UTF8.self)
            .replacingOccurrences(of: "<think>", with: "").replacingOccurrences(of: "</think>", with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    struct TooLong: Error {}
    /// The last answer stopped at `maxTokens` (its last line may be unfinished).
    private(set) var hitLimit = false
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
    /// Part of an encyclopedia article about the topic: only for getting names, roles, terms and spelling right.
    var reference: String? = nil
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

    /// The recording also catches private talk; only the lesson goes into the result (anything that might belong to it stays).
    private var offTopic: String {
        "The recording also catches private conversations (students chatting with each other, talk about free time, friends, games or other people) and remarks that have nothing to do with the lesson. Separate them from the lesson and leave them out completely: do not mention, summarise or hint at them. Also leave out discipline (\"sit down\", \"be quiet\") and how the class is organised (forming groups, who presents, rewards, grades, whether something may be copied). Worked tasks and their results are content, not organisation: always keep them. Keep everything that could belong to the lesson, even when it sounds casual: content, examples, students' questions and answers, tasks and announcements. When unsure, keep it."
    }

    private var addressing: String { english ? "" : "Speak to the student as \"du\" (never \"Sie\")." }

    /// Formulas readable on the iPad and in handwriting: Unicode symbols instead of LaTeX.
    private var mathStyle: String {
        "Write formulas in plain text with symbols such as π, ², ³, √, ∫, ·, ≈, ≤ (for example: V = π · ∫ f(x)² dx from a to b). Never use LaTeX, never use $ signs or backslashes. A rough number the teacher reads out loud as a calculation is written as digits. Only write a function, formula or result that is clearly said in the transcript; never reconstruct or calculate one yourself. If it is unclear, describe the step in words."
    }

    /// The article goes along with the lesson, clearly marked as background only.
    private var referenceBlock: String {
        guard let reference else { return "" }
        return "Encyclopedia article about the topic (background only: use it to get names, roles of people, technical terms and their spelling right; never add facts from it that were not said in the lesson):\n\(reference)\n\n"
    }

    /// Small models like to fill gaps: mixing up topics, adding first names, years or causes. Only what was said.
    private var faithful: String {
        "Only write what was really said in the transcript, the way it was said. Never mix up different topics, groups, people or events, and never invent causes or connections between them. Use names, numbers and dates exactly as in the transcript; never add first names, years, numbers or examples of your own. Leave out anything that is unclear or garbled instead of guessing. No reflections and no general remarks about what the lesson shows."
    }

    /// One section → content notes and, separately, the homework and dates mentioned in it.
    /// Dates are collected apart so that no condensing step can lose them.
    private func notes(_ section: String, step: (Double) -> Void, depth: Int = 0) throws -> (content: String, dates: [String]) {
        let system = """
        You write study notes for a student. \(context)
        Write in \(language). Use exactly this format:
        NOTES:
        - 6 to 10 bullet points (full sentences, at most 30 words each) with everything that was explained in this section: facts, definitions, technical terms, names, numbers, examples and steps, in the order of the lesson
        DATES:
        - every homework, test, appointment and deadline that is mentioned in this section, with exactly the details that were said (day, date, time, room, page); never add a detail that was not said; or "- \(none)"
        Lines starting with [WICHTIG] were marked as important by the student: always include their content.
        \(offTopic) \(faithful) \(answerIn)
        """
        do {
            let answer = try engine.generate(system: system, user: "Transcript section:\n\n\(section)", maxTokens: 700, step: step)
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
        Write at most 16 bullet points in \(language), each starting with "- ", in full sentences. Keep the order of the lesson and cover every part of the notes, the end as well as the beginning. Keep explanations, examples and numbers.
        Keep every point marked as important. Remove repetitions and anything private that has nothing to do with the lesson. Do not change facts and do not add anything. \(answerIn)
        """
        let answer = try engine.generate(system: system, user: "Notes:\n\n\(batch)", maxTokens: 900, step: step)
        trace?("CONDENSED\n\(answer)")
        return answer
    }

    private func final(_ notes: String, dates: [String], step: (Double) -> Void) throws -> String {
        let h = headings
        let system = """
        You help a student (about 13 years old) work through a school lesson so that they can learn from it without the recording. \(context)
        Write in \(language), in clear and simple sentences. \(addressing) Only use what is in the notes and never add knowledge of your own.
        \(mathStyle)
        \(offTopic)
        \(faithful)
        Cover the whole lesson from the beginning to the end, but keep every point short and clear.
        Use exactly this format and nothing before or after:
        \(detailFormat)
        \(answerIn)
        """
        let answer = try engine.generate(system: system, user: "\(referenceBlock)Notes of the whole lesson:\n\n\(notes)", maxTokens: 1700, step: step)
        trace?("FINAL (\(engine.lastStats))\n\(answer)")
        let list = dates.isEmpty ? "- \(h[4])" : dates.map { "- " + $0 }.joined(separator: "\n")
        return Self.insert("## \(h[3])\n\(list)", after: h[0], into: Self.dropUnfinished(answer, cut: engine.hitLimit))
    }

    /// Small models tend to write endless lists: at most 10 points per heading (homework and dates stay complete).
    static func trim(_ text: String) -> String {
        var out: [String] = [], count = 0, keepAll = false
        for line in text.components(separatedBy: "\n") {
            let t = line.trimmingCharacters(in: .whitespaces)
            if t.hasPrefix("#") { count = 0; keepAll = t.contains("Aufgaben") || t.contains("Homework"); out.append(line); continue }
            if t.hasPrefix("- ") || t.hasPrefix("* ") || t.hasPrefix("• ") {
                count += 1
                if count > 10 && !keepAll { continue }
            }
            out.append(line)
        }
        return out.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private var headings: [String] { english ? ["Summary", "The lesson in detail", "Terms", "Homework and dates", "None mentioned.", "Preparing for the next lesson", "Possible test questions", "Test yourself", "Don't forget"]
        : ["Zusammenfassung", "Die Stunde im Detail", "Wichtige Begriffe", "Aufgaben und Termine", "Keine genannt.", "Vorbereitung auf die nächste Stunde", "Mögliche Klausurfragen", "Teste dich selbst", "Nicht vergessen"] }

    /// The worked-up lesson: summary, every part of the lesson with its details, and the terms.
    private var detailFormat: String {
        let h = headings
        return """
        ## \(h[0])
        Three or four short sentences: what the lesson was about and its most important results.
        ## \(h[1])
        ### <short title of the first topic>
        One or two sentences with the core of this topic.
        - **<keyword>:** one or two sentences with what was explained about it: facts, names, years, causes and consequences, exactly as they were said
        - 4 to 7 such bullet points per topic; the people, groups, places and examples that were named belong in them
        - in maths and science: the formulas and rules exactly as they were given, and every worked task with its number, what was calculated and the result
        ### <short title of the next topic>
        …
        (one ### part for every topic of the subject matter, in the order of the lesson, usually 4 to 6 parts; a film or text shown in the lesson belongs to it. Before you write, go through the whole transcript and find every topic, also those in the middle and at the end; never leave a topic out. How the class is organised is not a topic: leave out group work, who presents, seating, rewards, films, grades and whether something may be copied, unless it is homework or a date)
        ## \(h[2])
        - **<term>:** short explanation as it was given in the lesson (only terms that were explained, 3 to 8)
        """
    }

    /// Small models sometimes write a topic as „## …“: only the known headings stay on the top level, the rest become topics.
    func levels(_ text: String) -> String {
        let known = headings
        return text.components(separatedBy: "\n").map { line in
            guard line.hasPrefix("## ") else { return line }
            let title = line.dropFirst(3).trimmingCharacters(in: .whitespaces)
            return known.contains(where: { title.hasPrefix($0) }) ? line : "### " + title
        }.joined(separator: "\n")
    }

    /// Stopped at the length limit: drop the unfinished last line (a complete answer stays as it is).
    static func dropUnfinished(_ text: String, cut: Bool) -> String {
        guard cut else { return text }
        var lines = text.components(separatedBy: "\n")
        if let last = lines.last, !last.isEmpty, !".!?)“\"".contains(last.last!) { lines.removeLast() }
        return lines.joined(separator: "\n")
    }

    /// The whole lesson in one pass: much faster, used whenever the transcript fits into the model's memory.
    /// Homework and dates are not part of it: a small model invents details there when it reads the whole lesson.
    private func direct(_ text: String, step: (Double) -> Void) throws -> String {
        let system = """
        You help a student (about 13 years old) work through a school lesson so that they can learn from it without the recording. \(context)
        Write in \(language), in clear and simple sentences. \(addressing) Only use what is said in the transcript and never add knowledge of your own.
        \(mathStyle)
        Lines starting with [WICHTIG] were marked as important by the student: always include their content.
        Cover the whole lesson from the beginning to the end, but keep every point short and clear.
        \(offTopic)
        \(faithful)
        Use exactly this format and nothing before or after:
        \(detailFormat)
        \(answerIn)
        """
        let answer = try engine.generate(system: system, user: "\(referenceBlock)Transcript of the whole lesson:\n\n\(text)", maxTokens: 2200, step: step)
        trace?("DIRECT (\(engine.lastStats))\n\(answer)")
        return Self.dropUnfinished(answer, cut: engine.hitLimit)
    }

    /// „Vorbereitung auf die nächste Stunde“ from the worked-up lesson: what to revise and questions to test yourself.
    /// Homework and dates are added from the list, not written by the model.
    private func preparation(_ worked: String, dates: String, step: (Double) -> Void) throws -> String {
        let h = headings
        let system = """
        You help a student (about 13 years old) prepare for the next lesson of the same subject. \(context)
        Below is the worked-up content of today's lesson. Only use what is in it and never add facts of your own: every point and every answer must be found in it as it is written there. Only ask about the subject matter of the lesson, never about private conversations.
        Write in \(language). Use exactly this format and nothing before or after:
        ### \(h[6])
        - 4 or 5 questions like in a written test, each starting with a task word such as "Erkläre", "Beschreibe", "Vergleiche", "Nenne" or "Erläutere" (in English: "Explain", "Describe", "Compare", "Name"), each about one important part of today's lesson, without answers
        ### \(h[7])
        - 3 short questions about today's lesson, each followed by the short answer from the content in brackets (one line per question; no multiple choice, no checkboxes)
        \(addressing) \(mathStyle)
        \(answerIn)
        """
        let answer = try engine.generate(system: system, user: "Today's lesson:\n\n\(worked)", maxTokens: 520, step: step)
        trace?("PREPARATION (\(engine.lastStats))\n\(answer)")
        var out = "## \(h[5])\n" + Self.tidy(Self.dropUnfinished(answer, cut: engine.hitLimit).trimmingCharacters(in: .whitespacesAndNewlines))
        let todo = dates.components(separatedBy: "\n").filter { $0.hasPrefix("- ") && !$0.contains(h[4]) }
        if !todo.isEmpty { out += "\n### \(h[8])\n" + todo.joined(separator: "\n") }
        return out
    }

    /// Double-check: every statement of the result is compared on its own with the places of the transcript that talk about it.
    /// A small model checks one short statement against a short excerpt far more reliably than a whole list against the whole lesson.
    /// What it cannot find there, and every number that does not occur in the transcript, is taken out.
    private func check(_ result: String, source: String, step: (Double) -> Void) throws -> String {
        // The summary is written anew from the checked points afterwards (`summary`), homework is checked on its own.
        let pieces = Self.pieces(result, skip: [headings[0], headings[3]])
        let checkable = pieces.indices.filter { pieces[$0].check }
        guard checkable.count > 2 else { return result }
        let index = Self.Evidence(source)
        // Only what is wrong goes: strict YES/NO checks made a small model throw out half of the correct points.
        let system = """
        You check one statement from the study notes of a school lesson. \(context)
        You get the statement and the places of the transcript that talk about it. Decide whether the statement is WRONG.
        It is WRONG if the places say something different or the opposite, if it says something about a different person, group, event or time than the places do, if it turns a question or a rejected student answer into a fact, or if it contains a name, number, year or event that appears nowhere in the places.
        It is fine if it uses other words, shortens, leaves details out, or if the places contain recognition errors (garbled words that sound similar).
        Answer with one word: WRONG or FINE.
        """
        var drop = Set<Int>(), rejected = 0
        for (k, i) in checkable.enumerated() {
            step(Double(k) / Double(checkable.count))
            let text = Self.statement(pieces[i].text)
            if Self.foreignNumbers(text, in: source) { drop.insert(i); trace?("CHECK ✗ number: \(text)"); continue }
            let places = index.places(for: text)
            if places.isEmpty { drop.insert(i); rejected += 1; trace?("CHECK ✗ nothing found: \(text)"); continue }
            guard let answer = try? engine.generate(system: system, user: "Places in the transcript:\n\(places)\n\nStatement: \(text)\n\nWRONG or FINE?", maxTokens: 4, step: { _ in }) else { continue }
            let no = answer.uppercased().contains("WRONG")
            trace?("CHECK \(no ? "✗" : "✓") [\(engine.lastStats)] \(text)")
            if no { drop.insert(i); rejected += 1 }
        }
        // If the model rejects nearly everything, it has misunderstood the task: then only the numbers decide.
        if rejected * 4 > checkable.count * 3 { drop = Set(checkable.filter { Self.foreignNumbers(Self.statement(pieces[$0].text), in: source) }) }
        trace?("CHECK removes \(drop.count) of \(checkable.count)")
        step(1)
        return Self.rebuild(pieces, dropping: drop)
    }

    /// Last pass: spelling, grammar and wrong names or roles (with the encyclopedia article) are corrected, nothing else.
    /// If the answer changes the structure or the length noticeably, the text stays as it was.
    private func proofread(_ text: String, step: (Double) -> Void) throws -> String {
        let system = """
        You proofread the worked-up notes of a school lesson for a student. \(context)
        Correct every spelling and grammar mistake (wrong word, wrong ending, wrong case, misspelled word) and make garbled sentences read correctly.\(reference == nil ? "" : " Also correct names, roles of people and technical terms that contradict the encyclopedia article (for example: a person is called the author, but in the article he is a judge in the play). Never add new content from the article.")
        Keep everything else exactly as it is: the same headings, the same lines and bullet points, in the same order and the same format. Do not add, remove, merge or shorten anything.
        Output only the corrected text, nothing before or after. \(answerIn)
        """
        let before = text.components(separatedBy: "\n").filter { $0.hasPrefix("#") }.count
        guard let answer = try? engine.generate(system: system, user: "\(referenceBlock)Text to correct:\n\n\(text)", maxTokens: engine.tokenize(text).count + 300, step: step), !engine.hitLimit else { return text }
        let fixed = answer.trimmingCharacters(in: .whitespacesAndNewlines)
        let ratio = Double(fixed.count) / Double(max(1, text.count))
        let after = fixed.components(separatedBy: "\n").filter { $0.hasPrefix("#") }.count
        trace?("PROOFREAD (\(engine.lastStats)) ratio \(ratio) headings \(before)→\(after)")
        return after == before && ratio > 0.85 && ratio < 1.2 ? fixed : text
    }

    /// The summary at the top is written anew from the checked points, so that it says nothing the check has taken out.
    private func summary(_ checked: String, step: (Double) -> Void) throws -> String {
        let h = headings
        let points = Self.section(h[1], in: checked).components(separatedBy: "\n").filter { $0.hasPrefix("- ") || $0.hasPrefix("### ") }
        guard points.filter({ $0.hasPrefix("- ") }).count >= 2 else { return checked }
        let system = """
        You write the short summary at the top of the worked-up notes of a school lesson, for a student (about 13 years old). \(context)
        Below are the checked points of the lesson. Write 2 to 4 short, clear sentences in \(language) that say what the lesson was about. Only use what is in the points; never add anything, never change who did what.
        Write only the sentences: no heading, no list. \(answerIn)
        """
        guard let answer = try? engine.generate(system: system, user: "Points of the lesson:\n\n\(points.joined(separator: "\n"))", maxTokens: 220, step: step) else { return checked }
        trace?("SUMMARY (\(engine.lastStats))\n\(answer)")
        let text = Self.dropUnfinished(answer, cut: engine.hitLimit).components(separatedBy: "\n")
            .map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty && !$0.hasPrefix("#") && !$0.hasPrefix("-") }.joined(separator: " ")
        guard text.count > 40 else { return checked }
        var out: [String] = [], inside = false
        for line in checked.components(separatedBy: "\n") {
            if line.hasPrefix("## ") { if inside { out += [text, ""] }; inside = line.contains(h[0]); out.append(line); continue }
            if !inside { out.append(line) }
        }
        if inside { out.append(text) }
        return out.joined(separator: "\n")
    }

    /// Homework and dates are checked the same way: only what the teacher clearly announces to the class stays.
    private func checkDates(_ list: String, source: String, step: (Double) -> Void) throws -> String {
        let lines = list.components(separatedBy: "\n").filter { $0.hasPrefix("- ") && !$0.contains(headings[4]) }
        guard !lines.isEmpty else { return list }
        let index = Self.Evidence(source)
        let system = """
        You check one homework, test or date from a school lesson. \(context)
        You get the point and the places of the transcript that talk about it. Answer YES only if the teacher clearly announces it to the class there and every detail (day, date, page, task) is the same as there.
        Answer NO if it is unclear, if it is something the teacher does herself (for example correcting tests), if students only talk about it among themselves or about another course, or if a detail is different or missing there.
        Answer with one word: YES or NO.
        """
        var kept: [String] = []
        for (k, line) in lines.enumerated() {
            step(Double(k) / Double(lines.count))
            let text = Self.statement(line)
            // „Mittwoch, 7.8., am Donnerstag“: two different days for one point cannot both be right.
            if Self.weekdays(text) > 1 { trace?("DATE ✗ two days: \(text)"); continue }
            let places = index.places(for: text)
            guard !places.isEmpty else { trace?("DATE ✗ nothing found: \(text)"); continue }
            let answer = (try? engine.generate(system: system, user: "Places in the transcript:\n\(places)\n\nPoint: \(text)\n\nYES or NO?", maxTokens: 4, step: { _ in })) ?? "YES"
            let no = Self.saysNo(answer)
            trace?("DATE \(no ? "✗" : "✓") \(text)")
            if !no { kept.append(line) }
        }
        step(1)
        return kept.isEmpty ? "- \(headings[4])" : kept.joined(separator: "\n")
    }

    /// Sentences of a text; „im 19. Jahrhundert“ or „z. B.“ do not end a sentence.
    static func sentences(_ text: String) -> [String] {
        var out: [String] = []
        text.enumerateSubstrings(in: text.startIndex..., options: [.bySentences, .localized]) { s, _, _, _ in
            guard let s = s?.trimmingCharacters(in: .whitespacesAndNewlines), !s.isEmpty else { return }
            if let last = out.last, last.range(of: #"(\d+|\b[zZ]\. ?B|\bbzw|\bca|\bJh|\bNr|\bS|\bu\. ?a|\bd\. ?h)\.$"#, options: .regularExpression) != nil {
                out[out.count - 1] = last + " " + s
            } else { out.append(s) }
        }
        return out
    }

    /// A line without its bullet.
    static func statement(_ line: String) -> String {
        line.trimmingCharacters(in: .whitespaces).drop(while: { "-*• ".contains($0) }).trimmingCharacters(in: .whitespaces)
    }

    /// „NO“, „No.“, „NEIN“ → true; „YES“ → false.
    static func saysNo(_ answer: String) -> Bool {
        let a = answer.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        return a.hasPrefix("NO") || a.hasPrefix("NEIN")
    }

    static func weekdays(_ text: String) -> Int {
        let t = text.lowercased()
        return ["montag", "dienstag", "mittwoch", "donnerstag", "freitag", "samstag", "sonntag", "monday", "tuesday", "wednesday", "thursday", "friday"].filter { t.contains($0) }.count
    }

    /// Finds the sentences of the transcript that share the most words with a statement (with the sentence before and after).
    struct Evidence {
        let sentences: [String], words: [Set<String>]
        init(_ text: String) {
            sentences = Runner.sentences(text); words = sentences.map(Evidence.words)
        }
        private static let common: Set<String> =  Set("aber about also auch dami dann dass dies dort durc eben eine from ganz gibt habe halt hatt have heut hier ihre imme into jetz kann konn lehr mehr muss nach nich noch oder scho schü sehr sein sich sind soll stun that they this unte viel wenn werd were what when wied will wird with woll wurd wurde über".split(separator: " ").map(String.init))
        /// Words of four or more letters, cut to their first four letters so that „Verfolgung“ and „verfolgt“ match.
        static func words(_ s: String) -> Set<String> {
            Set(s.lowercased().components(separatedBy: CharacterSet.letters.inverted).filter { $0.count >= 4 }.map { String($0.prefix(4)) }.filter { !common.contains($0) })
        }
        func places(for statement: String, limit: Int = 1600) -> String {
            let w = Evidence.words(statement)
            guard !w.isEmpty else { return "" }
            let need = w.count >= 4 ? 2 : 1
            var scored: [(i: Int, n: Int)] = []
            for i in words.indices {
                let n = words[i].intersection(w).count
                if n >= need { scored.append((i: i, n: n)) }
            }
            scored.sort { a, b in a.n != b.n ? a.n > b.n : a.i < b.i }
            var keep = Set<Int>()
            for s in scored.prefix(4) { for j in max(0, s.i - 1)...min(sentences.count - 1, s.i + 1) { keep.insert(j) } }
            var out = "", last = -2
            for i in keep.sorted() {
                let piece = (i == last + 1 ? " " : (out.isEmpty ? "" : "\n… ")) + sentences[i]
                if out.count + piece.count > limit { break }
                out += piece; last = i
            }
            return out
        }
    }

    /// Small models number their lists („- 1. …“) or put the answer in brackets on its own line: one clean bullet per point.
    static func tidy(_ text: String) -> String {
        var out: [String] = []
        for raw in text.components(separatedBy: "\n") {
            var line = raw.trimmingCharacters(in: .whitespaces)
            if line.hasPrefix("#") || line.isEmpty { out.append(line); continue }
            line = String(line.drop(while: { "-*• ".contains($0) }))
            if let r = line.range(of: #"^\d+[.)]\s*"#, options: .regularExpression) { line.removeSubrange(r) }
            if line.hasPrefix("["), line.hasSuffix("]"), let prev = out.last, prev.hasPrefix("- ") {
                out[out.count - 1] = prev + " (" + line.dropFirst().dropLast() + ")"; continue
            }
            out.append("- " + line)
        }
        return out.joined(separator: "\n")
    }

    /// One line of a result, or one sentence of the summary text. `check`: a statement about the lesson.
    struct Piece { var text: String; var check: Bool; var paragraph: Int? }

    static func pieces(_ text: String, skip: [String]) -> [Piece] {
        var out: [Piece] = [], section = ""
        for (n, line) in text.components(separatedBy: "\n").enumerated() {
            let t = line.trimmingCharacters(in: .whitespaces)
            if t.hasPrefix("## ") { section = t }
            if t.isEmpty || t.hasPrefix("#") || skip.contains(where: { section.contains($0) }) { out.append(Piece(text: line, check: false)); continue }
            if t.hasPrefix("- ") || t.hasPrefix("* ") || t.hasPrefix("• ") { out.append(Piece(text: line, check: true)); continue }
            // Running text (the summary): every sentence on its own.
            var sentences = Self.sentences(t)
            if sentences.isEmpty { sentences = [t] }
            out += sentences.map { Piece(text: $0, check: true, paragraph: n) }
        }
        return out
    }

    static func rebuild(_ pieces: [Piece], dropping drop: Set<Int>) -> String {
        var lines: [String] = [], i = 0
        while i < pieces.count {
            if let p = pieces[i].paragraph {
                var j = i, kept: [String] = []
                while j < pieces.count, pieces[j].paragraph == p { if !drop.contains(j) { kept.append(pieces[j].text) }; j += 1 }
                lines.append((kept.isEmpty ? [pieces[i].text] : kept).joined(separator: " ")) // a summary never disappears completely
                i = j
            } else {
                if !drop.contains(i) { lines.append(pieces[i].text) }
                i += 1
            }
        }
        // A part whose points were all taken out loses its title too.
        var out: [String] = []
        for (k, line) in lines.enumerated() {
            if line.hasPrefix("### ") {
                let rest = lines[(k + 1)...].prefix { !$0.hasPrefix("#") }
                if !rest.contains(where: { !$0.trimmingCharacters(in: .whitespaces).isEmpty }) { continue }
            }
            out.append(line)
        }
        return out.joined(separator: "\n")
    }

    /// A number with two or more digits that never occurs in the source was made up („12–14 Stunden“, an invented year).
    static func foreignNumbers(_ text: String, in source: String) -> Bool {
        let digits = text.split(whereSeparator: { !$0.isNumber }).map(String.init).filter { $0.count >= 2 }
        return digits.contains { !source.contains($0) }
    }

    /// The homework section of a result (to repeat it under „Nicht vergessen“).
    static func section(_ heading: String, in text: String) -> String {
        var lines: [String] = [], inside = false
        for line in text.components(separatedBy: "\n") {
            if line.hasPrefix("## ") { inside = line.contains(heading); continue }
            if inside { lines.append(line) }
        }
        return lines.joined(separator: "\n")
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
        Leave out tasks that are done during the lesson itself and private plans of students (meeting friends, sports, parties). Only take what the teacher announces to the class; leave out what students tell each other about tests in other courses or subjects. Every point must say clearly what to do; leave out points that stay unclear. Never write remarks like "not mentioned" or "not exactly said": a point without a clear task or test is left out. What the teacher does herself (for example correcting tests) is not a task for the students. If nothing is announced, write only "- \(headings[4])".
        Write in \(language). \(answerIn)
        """
        let answer = try engine.generate(system: system, user: "Excerpts:\n\n\(excerpt)", maxTokens: 400, step: step)
        trace?("DATES PASS (\(engine.lastStats))\n\(answer)")
        let lines = answer.components(separatedBy: .newlines).map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { $0.hasPrefix("-") || $0.hasPrefix("*") || $0.hasPrefix("•") }
            .map { "- " + $0.drop(while: { "-*• ".contains($0) }) }
            // „Termin: Freitag (Raum nicht genannt)“: the model itself is unsure what was announced. „Bis Freitag korrigieren“ is the teacher's work.
            .filter { $0.range(of: #"nicht (genau )?(genannt|benannt|gesagt)|not (exactly )?(mentioned|said|named)|unklar|unclear|korrigier|correcting"#, options: [.regularExpression, .caseInsensitive]) == nil }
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
        let refTokens = reference.map { engine.tokenize($0).count + 80 } ?? 0
        if engine.tokenize(text).count + 2900 + refTokens < engine.contextTokens {
            progress(0.02)
            let list = try dates(Self.dateExcerpt(text), step: { progress(0.04 + 0.1 * $0) })
            // Reading the lesson takes a while, then the worked-up lesson is written, then the preparation.
            progress(0.22)
            let draft = Self.trim(levels(try direct(text, step: { progress(min(0.98, 0.22 + 0.5 * $0)) })))
            let main = try summary(try check(draft, source: text, step: { progress(min(0.98, 0.72 + 0.1 * $0)) }), step: { progress(min(0.98, 0.82 + 0.02 * $0)) })
            let tasks = try checkDates(list, source: text, step: { progress(min(0.98, 0.84 + 0.03 * $0)) })
            let prep = try preparation(main, dates: tasks, step: { progress(min(0.9, 0.87 + 0.03 * $0)) })
            let full = Self.insert("## \(headings[3])\n\(tasks)", after: headings[0], into: main) + "\n\n" + prep
            let done = try proofread(full, step: { progress(min(0.99, 0.9 + 0.09 * $0)) })
            progress(1)
            return done
        }
        let sections = LessonAnalyzer.split(text, limit: LessonAnalyzer.sectionChars)
        // Weights: every section 1, condensing about one step per 3 sections, the final pass 2.
        let total = Double(sections.count) + Double(sections.count / 3) + 3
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
        done = max(done, total - 3)
        let tasks = try checkDates(dates.isEmpty ? "" : dates.map { "- " + $0 }.joined(separator: "\n"), source: text, step: { report($0, 0.2) })
        let draft = Self.trim(levels(try final(joined, dates: tasks.components(separatedBy: "\n").filter { $0.hasPrefix("- ") && !$0.contains(headings[4]) }.map { String($0.dropFirst(2)) }, step: { report($0, 1.3) })))
        done = total - 1.5
        // Checked against the transcript itself, not the notes: the notes may already contain a mix-up.
        let result = try summary(try check(draft, source: text, step: { report($0, 0.4) }), step: { report($0, 0.1) })
        done = total - 1
        let prep = try preparation(result, dates: Self.section(headings[3], in: result), step: { report($0, 0.6) })
        done = total - 0.4
        let full = try proofread(result + "\n\n" + prep, step: { report($0, 0.4) })
        progress(1)
        return full
    }
}
#endif

/// Looks the topic up in the online encyclopedia (only the topic is sent, never the transcript).
/// Gives the start of the best matching article, or nil when offline, nothing fits or it takes too long.
enum Reference {
    static func lookup(_ topic: String, english: Bool, limit: Int = 5000) async -> String? {
        let query = topic.trimmingCharacters(in: .whitespacesAndNewlines)
        guard query.count >= 3 else { return nil }
        var c = URLComponents(string: "https://\(english ? "en" : "de").wikipedia.org/w/api.php")!
        c.queryItems = [.init(name: "action", value: "query"), .init(name: "format", value: "json"), .init(name: "formatversion", value: "2"),
                        .init(name: "generator", value: "search"), .init(name: "gsrsearch", value: String(query.prefix(120))), .init(name: "gsrlimit", value: "1"),
                        .init(name: "prop", value: "extracts"), .init(name: "explaintext", value: "1"), .init(name: "exlimit", value: "1"), .init(name: "redirects", value: "1")]
        guard let url = c.url else { return nil }
        var request = URLRequest(url: url, timeoutInterval: 10)
        request.setValue("Handwritten-iPad-App/1.0", forHTTPHeaderField: "User-Agent")
        guard let (data, response) = try? await URLSession.shared.data(for: request), (response as? HTTPURLResponse)?.statusCode == 200,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let page = ((json["query"] as? [String: Any])?["pages"] as? [[String: Any]])?.first,
              let title = page["title"] as? String, let extract = page["extract"] as? String, extract.count > 200 else { return nil }
        // Leave out reference lists and the like at the end; cut at a sentence end.
        var text = extract.components(separatedBy: "\n").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty && !$0.hasPrefix("==") }.joined(separator: "\n")
        if text.count > limit { let cut = text.prefix(limit); text = cut.range(of: ". ", options: .backwards).map { String(cut[..<$0.upperBound]) } ?? String(cut) }
        return "\(title)\n\(text)"
    }
}
