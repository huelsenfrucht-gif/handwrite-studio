import Foundation
import UIKit
import Vision
import UniformTypeIdentifiers
import Capacitor
import WidgetKit
import UserNotifications

/// Native helpers for the web app:
/// - Apple Vision text recognition (printed text, board photos, handwriting)
/// - photos handed over by the share extension ("Teilen mit Handwritten")
@objc(HandwriteNativePlugin)
public class HandwriteNativePlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HandwriteNativePlugin"
    public let jsName = "HandwriteNative"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "recognizeText", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "recognizeDocument", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takeSharedImages", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "adContext", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "takePendingAction", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "teacherApp", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "solveSync", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "solveTake", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "solveNotifications", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "inviteKey", returnType: CAPPluginReturnPromise),
    ]

    static let sharePasteboard = "de.vonhuelsen.handwritten.share"

    // MARK: Ads

    /// Where this build comes from and what the user chose in Google's consent form.
    /// - distribution: "debug" (Xcode), "testflight" (sandbox receipt) or "appstore". Test builds must only
    ///   request Google's test ads, the App Store version real ones – decided here, so nobody can forget a switch.
    /// - storageConsent: TCF purpose 1 ("store/access information on a device"); nil outside the EU form.
    @objc func adContext(_ call: CAPPluginCall) {
        var distribution = "appstore"
        #if DEBUG
        distribution = "debug"
        #else
        if Bundle.main.appStoreReceiptURL?.lastPathComponent == "sandboxReceipt" { distribution = "testflight" }
        #endif
        var result: [String: Any] = ["distribution": distribution]
        // „Nicht einwilligen“ leaves no (or an empty) purpose string: inside the EU form that also means no consent.
        let defaults = UserDefaults.standard
        let purposes = defaults.string(forKey: "IABTCF_PurposeConsents") ?? ""
        if !purposes.isEmpty || defaults.integer(forKey: "IABTCF_gdprApplies") == 1 {
            result["storageConsent"] = purposes.first == "1"
        }
        call.resolve(result)
    }

    // MARK: Text recognition

    @objc func recognizeText(_ call: CAPPluginCall) {
        guard let base64 = call.getString("image"), let data = Data(base64Encoded: base64), let image = UIImage(data: data), let cgImage = image.cgImage else {
            call.reject("Das Bild konnte nicht gelesen werden."); return
        }
        let languages = call.getArray("languages", String.self) ?? ["de-DE", "en-US"]
        DispatchQueue.global(qos: .userInitiated).async {
            let request = VNRecognizeTextRequest()
            request.recognitionLevel = .accurate
            request.usesLanguageCorrection = true
            request.recognitionLanguages = languages
            let handler = VNImageRequestHandler(cgImage: cgImage, orientation: .up, options: [:])
            do {
                try handler.perform([request])
                let lines: [[String: Any]] = (request.results ?? []).compactMap { observation in
                    guard let best = observation.topCandidates(1).first else { return nil }
                    let box = observation.boundingBox // normalised, origin bottom-left
                    return ["text": best.string, "confidence": best.confidence, "x": box.minX, "y": 1 - box.maxY, "width": box.width, "height": box.height]
                }
                call.resolve(["lines": lines])
            } catch {
                call.reject("Texterkennung fehlgeschlagen: \(error.localizedDescription)")
            }
        }
    }

    // MARK: Document structure (iOS 26): paragraphs, exact lines and tables

    /// Reads a photo of a board, a book page or a worksheet as a document: every printed line stays a line,
    /// tables come back as "| a | b |" rows, blocks are separated by an empty line. Not available → reject.
    @objc func recognizeDocument(_ call: CAPPluginCall) {
        guard let base64 = call.getString("image"), let data = Data(base64Encoded: base64), let image = UIImage(data: data), let cgImage = image.cgImage else {
            call.reject("Das Bild konnte nicht gelesen werden."); return
        }
        guard #available(iOS 26.0, *) else { call.reject("unavailable"); return }
        Task {
            do {
                var request = RecognizeDocumentsRequest()
                request.textRecognitionOptions.recognitionLanguages = [Locale.Language(identifier: "de-DE"), Locale.Language(identifier: "en-US")]
                request.textRecognitionOptions.useLanguageCorrection = true
                let observations = try await request.perform(on: cgImage)
                // Blocks in Vision's reading order with their position (top-left origin, normalised).
                var blocks: [[String: Any]] = []
                func rect(_ r: NormalizedRect) -> [String: Any] { ["x": r.origin.x, "y": 1 - r.origin.y - r.height, "width": r.width, "height": r.height] }
                for observation in observations {
                    let doc = observation.document
                    var tableBoxes: [CGRect] = []
                    for table in doc.tables {
                        let rows = table.rows.map { row in row.map { $0.content.text.transcript.replacingOccurrences(of: "\n", with: " ").trimmingCharacters(in: .whitespacesAndNewlines) } }
                        let box = table.boundingRegion.boundingBox
                        tableBoxes.append(CGRect(x: box.origin.x, y: box.origin.y, width: box.width, height: box.height))
                        blocks.append(["kind": "table", "rows": rows].merging(rect(box)) { a, _ in a })
                    }
                    for paragraph in doc.paragraphs {
                        let box = paragraph.boundingRegion.boundingBox
                        let c = CGPoint(x: box.origin.x + box.width / 2, y: box.origin.y + box.height / 2)
                        if tableBoxes.contains(where: { $0.insetBy(dx: -0.005, dy: -0.005).contains(c) }) { continue }
                        let lines: [[String: Any]] = paragraph.lines.compactMap { line in
                            guard let t = line.topCandidates(1).first?.string, !t.isEmpty else { return nil }
                            return ["text": t].merging(rect(line.boundingBox)) { a, _ in a }
                        }
                        if lines.isEmpty { continue }
                        blocks.append(["kind": "text", "lines": lines].merging(rect(box)) { a, _ in a })
                    }
                }
                call.resolve(["blocks": blocks])
            } catch {
                call.reject("Dokumenterkennung fehlgeschlagen: \(error.localizedDescription)")
            }
        }
    }

    // MARK: Home-screen widgets

    /// An action requested by a widget ("new"), handed to the web app once.
    @objc func takePendingAction(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let action = WidgetLinks.pendingAction
            WidgetLinks.pendingAction = nil
            call.resolve(action.map { ["action": $0] } ?? [:])
        }
    }

    /// Which app the teacher button opens: read without "app", set with "app".
    // MARK: „Lösen“ from Control Center

    /// The web app hands over what the background solve needs: server, consent, free answers and coins.
    @objc func solveSync(_ call: CAPPluginCall) {
        guard let data = try? JSONSerialization.data(withJSONObject: call.options as Any), let c = try? JSONDecoder().decode(SolveNative.Config.self, from: data) else { call.reject("bad config"); return }
        SolveNative.sync(c); call.resolve()
    }
    /// Costs of answers given from Control Center, booked by the web app (coins live there).
    @objc func solveTake(_ call: CAPPluginCall) { call.resolve(["charges": SolveNative.take()]) }
    /// Asks once whether answers may appear as a notification (from Control Center, in any app).
    @objc func solveNotifications(_ call: CAPPluginCall) {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert]) { ok, _ in call.resolve(["granted": ok]) }
    }

    // MARK: Invite friends

    /// A random key for „Freunde einladen“, kept in the keychain of this device: unlike app data it survives
    /// deleting and reinstalling the app, so nobody can enter an invite code again and again on one iPad.
    /// Never leaves the device as is; the app derives its invite code and a pseudonymous device id from it.
    @objc func inviteKey(_ call: CAPPluginCall) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "de.vonhuelsen.handwritten.invite",
            kSecAttrAccount as String: "key",
        ]
        var item: CFTypeRef?
        let find = query.merging([kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne], uniquingKeysWith: { $1 })
        if SecItemCopyMatching(find as CFDictionary, &item) == errSecSuccess,
           let data = item as? Data, let key = String(data: data, encoding: .utf8), key.count == 64 {
            call.resolve(["key": key]); return
        }
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { call.reject("Kein Zufall verfügbar."); return }
        let key = bytes.map { String(format: "%02x", $0) }.joined()
        SecItemDelete(query as CFDictionary)
        // Only on this device (not moved to a new iPad through a backup), readable after the first unlock.
        let add = query.merging([
            kSecValueData as String: Data(key.utf8),
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ], uniquingKeysWith: { $1 })
        let status = SecItemAdd(add as CFDictionary, nil)
        guard status == errSecSuccess else { call.reject("Schlüsselbund nicht verfügbar."); return }
        call.resolve(["key": key])
    }

    @objc func teacherApp(_ call: CAPPluginCall) {
        if let app = call.getString("app") {
            TeacherTarget.app = app
            // The widget and the Control Center button change with the choice (pause only vs. open an app).
            WidgetCenter.shared.reloadAllTimelines()
            if #available(iOS 18.0, *) { ControlCenter.shared.reloadAllControls() }
        }
        call.resolve(["app": TeacherTarget.app])
    }

    // MARK: Photos from the share extension

    @objc func takeSharedImages(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let board = UIPasteboard.general
            // Checking the marker type does not read the clipboard (no paste prompt);
            // only photos handed over by our share extension are taken.
            guard board.contains(pasteboardTypes: [HandwriteNativePlugin.sharePasteboard]) else { call.resolve(["images": []]); return }
            let images = board.items.compactMap { item -> String? in
                if let data = item[UTType.jpeg.identifier] as? Data { return data.base64EncodedString() }
                return (item[UTType.jpeg.identifier] as? UIImage)?.jpegData(compressionQuality: 0.88)?.base64EncodedString()
            }
            board.items = []
            call.resolve(["images": images])
        }
    }
}

/// Bridge view controller that registers the app's own plugin.
class MainViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(HandwriteNativePlugin())
        bridge?.registerPluginInstance(LectureRecorderPlugin())
    }
}


/// „Lösen“ in Control Center (SolveIntent): runs in the app's process while a recording is going on,
/// asks our server (server/solve) and shows the answer as a notification, in whatever app is in front.
/// Same rules as in the app (src/solve.ts): only the last 2 minutes of text, 1 free a day, then 1 coin per answer.
/// Coins live in the web app, so costs are only noted here and booked there later (solveTake).
enum SolveNative {
    struct Config: Codable { var url: String; var key: String; var device: String; var lang: String; var agreed: Bool; var day: String; var used: Int; var paid: Int; var coins: Int; var freePerDay: Int; var perCoin: Int }
    private static let baseKey = "hs-solve-native", pendingKey = "hs-solve-pending"
    private static let store = UserDefaults.standard
    private static let lock = NSLock()

    static func sync(_ c: Config) { lock.lock(); defer { lock.unlock() }; if let d = try? JSONEncoder().encode(c) { store.set(d, forKey: baseKey) } }
    static func take() -> [String] { lock.lock(); defer { lock.unlock() }; let p = store.stringArray(forKey: pendingKey) ?? []; store.removeObject(forKey: pendingKey); return p }

    /// Same day format as today() in src/solve.ts.
    private static var today: String { let c = Calendar.current.dateComponents([.year, .month, .day], from: Date()); return "\(c.year!)-\(c.month!)-\(c.day!)" }

    /// What the web app last told us, plus the answers given here since then.
    private static func current() -> Config? {
        guard let d = store.data(forKey: baseKey), var c = try? JSONDecoder().decode(Config.self, from: d) else { return nil }
        if c.day != today { c.day = today; c.used = 0 }
        for cost in store.stringArray(forKey: pendingKey) ?? [] {
            c.used += 1
            if cost == "paid" { c.paid = max(0, c.paid - 1) }
            if cost == "coin" { c.coins = max(0, c.coins - 1); c.paid = c.perCoin - 1 }
        }
        return c
    }
    private static func cost(_ c: Config) -> String? { c.used < c.freePerDay ? "free" : c.paid > 0 ? "paid" : c.coins > 0 ? "coin" : nil }

    static func run() async {
        guard let c = current(), !c.url.isEmpty else { await show(de: "Öffne Handwritten einmal, dann geht „Lösen“ auch hier.", en: "Open Handwritten once, then “Solve” works here too.", lang: "de"); return }
        let en = c.lang.hasPrefix("en")
        func say(_ de: String, _ en: String, title: String? = nil) async { await show(title: title, de: de, en: en, lang: c.lang) }
        guard c.agreed else { await say("Tippe in Handwritten einmal oben im Aufnahme-Balken auf „Lösen“ und bestätige den Hinweis.", "Tap “Solve” in the recording bar in Handwritten once and confirm the note."); return }
        guard let (text, subject) = LectureSession.shared.recentText() else { await say("„Lösen“ geht nur während einer Aufnahme.", "“Solve” only works while recording."); return }
        guard text.count >= 12 else { await say("In den letzten 2 Minuten wurde noch nichts erkannt.", "Nothing was recognised in the last 2 minutes."); return }
        guard let price = cost(c) else { await say("Die kostenlose Lösung für heute ist aufgebraucht und du hast keine Münzen.", "Your free answer for today is used up and you have no coins."); return }
        guard let url = URL(string: c.url.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/solve") else { return }
        var req = URLRequest(url: url, timeoutInterval: 20)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.setValue(c.key, forHTTPHeaderField: "x-handwritten-key")
        req.setValue(c.device, forHTTPHeaderField: "x-device")
        req.httpBody = try? JSONSerialization.data(withJSONObject: ["text": text, "lang": c.lang, "subject": subject])
        do {
            let (data, res) = try await URLSession.shared.data(for: req)
            let status = (res as? HTTPURLResponse)?.statusCode ?? 0
            if status == 503 { await say("Gerade lösen sehr viele gleichzeitig. Versuch es in ein paar Minuten noch einmal.", "Lots of people are solving right now. Try again in a few minutes."); return }
            if status == 429 { await say("Kurz warten, dann noch einmal versuchen.", "Wait a moment, then try again."); return }
            guard status == 200, let r = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { await say("Das hat nicht geklappt. Versuch es noch einmal.", "That did not work. Please try again."); return }
            let answer = (r["answer"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines), question = (r["question"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            guard r["found"] as? Bool == true, !answer.isEmpty else { await say("In den letzten 2 Minuten wurde keine klare Frage gestellt.", "No clear question was asked in the last 2 minutes."); return }
            lock.lock(); store.set((store.stringArray(forKey: pendingKey) ?? []) + [price], forKey: pendingKey); lock.unlock()
            await show(title: question.isEmpty ? (en ? "Solve" : "Lösen") : question, de: answer, en: answer, lang: c.lang)
            log("Lösen (Kontrollzentrum): beantwortet, Kosten \(price)")
        } catch {
            await say("Keine Verbindung zum Server. Lösen braucht Internet.", "No connection to the server. Solve needs the internet.")
        }
    }

    /// A silent banner from the top (no sound: it is used in class).
    private static func show(title: String? = nil, de: String, en: String, lang: String) async {
        let center = UNUserNotificationCenter.current()
        if await center.notificationSettings().authorizationStatus == .notDetermined { _ = try? await center.requestAuthorization(options: [.alert]) }
        let content = UNMutableNotificationContent()
        content.title = title ?? (lang.hasPrefix("en") ? "Solve" : "Lösen")
        content.body = lang.hasPrefix("en") ? en : de
        content.threadIdentifier = "solve"
        try? await center.add(UNNotificationRequest(identifier: "solve-\(UUID().uuidString)", content: content, trigger: nil))
    }
}

/// Shows „Lösen“ answers as a banner also while Handwritten itself is in front.
final class SolveNotificationDelegate: NSObject, UNUserNotificationCenterDelegate {
    static let shared = SolveNotificationDelegate()
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .list] }
}
