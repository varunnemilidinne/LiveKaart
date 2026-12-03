import ExpoModulesCore
import MetricKit

// Reads MetricKit crash and hang diagnostics. iOS delivers these after the fact
// (usually on the next launch, sometimes up to a day later); each report is
// returned once, then remembered in UserDefaults so it is not sent twice.
public class LkNativeCrashModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LkNativeCrash")

    OnCreate {
      LkCrashCollector.shared.start()
    }

    AsyncFunction("takeReports") { () -> [[String: Any]] in
      return LkCrashCollector.shared.take()
    }
  }
}

final class LkCrashCollector: NSObject, MXMetricManagerSubscriber {
  static let shared = LkCrashCollector()
  private let lock = NSLock()
  private var pending: [[String: Any]] = []
  private var started = false
  private let seenKey = "lk_native_crash_seen"

  func start() {
    lock.lock()
    if started { lock.unlock(); return }
    started = true
    lock.unlock()
    MXMetricManager.shared.add(self)
    collect(MXMetricManager.shared.pastDiagnosticPayloads)
  }

  func take() -> [[String: Any]] {
    lock.lock(); defer { lock.unlock() }
    let out = pending
    pending = []
    return out
  }

  func didReceive(_ payloads: [MXDiagnosticPayload]) {
    collect(payloads)
  }

  private func collect(_ payloads: [MXDiagnosticPayload]) {
    let defaults = UserDefaults.standard
    var seen = Set(defaults.stringArray(forKey: seenKey) ?? [])
    var fresh: [[String: Any]] = []
    for p in payloads {
      let stamp = p.timeStampEnd.timeIntervalSince1970 * 1000
      for (i, c) in (p.crashDiagnostics ?? []).enumerated() {
        let id = "c-\(stamp)-\(i)"
        if seen.contains(id) { continue }
        seen.insert(id)
        var parts: [String] = []
        if let t = c.exceptionType { parts.append("exception \(t)") }
        if let s = c.signal { parts.append("signal \(s)") }
        if let r = c.terminationReason { parts.append(r) }
        fresh.append(["kind": "crash_native", "reason": parts.joined(separator: ", "), "ts": stamp,
                      "version": c.metaData.applicationBuildVersion])
      }
      for (i, h) in (p.hangDiagnostics ?? []).enumerated() {
        let id = "h-\(stamp)-\(i)"
        if seen.contains(id) { continue }
        seen.insert(id)
        let secs = h.hangDuration.converted(to: .seconds).value
        fresh.append(["kind": "hang", "reason": String(format: "hang %.1f s", secs), "ts": stamp,
                      "version": h.metaData.applicationBuildVersion])
      }
    }
    defaults.set(Array(seen.suffix(500)), forKey: seenKey)
    lock.lock()
    pending.append(contentsOf: fresh)
    lock.unlock()
  }
}
