import Foundation
import UserNotifications

/// Where the payment actions leave a payment for the app. They cannot open the app: iOS refuses
/// when the phone is locked or the app is in the background, which is just when Wallet runs
/// them ("The request to open … failed"). So they save the link parameters and post a
/// notification; the app takes what is saved when it next becomes active
/// (modules/payment-inbox, src/ui/payment-inbox-router.tsx).
enum PaymentInbox {
  /// Shared with modules/payment-inbox/ios/PaymentInboxModule.swift.
  static let key = "amexbutikker.pendingPayments"
  /// Payments kept at most, should the app not be opened for a long time.
  private static let limit = 50

  /// Saves the payment; with a `title`, also posts a notification that opens the app.
  static func add(
    _ values: KeyValuePairs<String, String?>,
    title: String? = nil,
    body: String = ""
  ) async {
    var entry: [String: String] = [:]
    for (key, value) in values {
      if let value, !value.isEmpty { entry[key] = value }
    }
    let defaults = UserDefaults.standard
    var saved = defaults.array(forKey: key) as? [[String: String]] ?? []
    saved.append(entry)
    defaults.set(Array(saved.suffix(limit)), forKey: key)

    guard let title else { return }
    let content = UNMutableNotificationContent()
    content.title = title
    content.body = body
    content.sound = .default
    content.userInfo = ["kind": "payment"]
    let request = UNNotificationRequest(identifier: UUID().uuidString, content: content, trigger: nil)
    // Without permission there is no notification; the payment still waits for the app.
    try? await UNUserNotificationCenter.current().add(request)
  }
}
