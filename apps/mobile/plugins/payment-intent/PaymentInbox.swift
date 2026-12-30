import CoreLocation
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
    // The day it was paid, in the phone's calendar: the app may handle it days later.
    let day = DateFormatter()
    day.calendar = Calendar(identifier: .gregorian)
    day.locale = Locale(identifier: "en_US_POSIX")
    day.dateFormat = "yyyy-MM-dd"
    entry["date"] = day.string(from: Date())
    // Where the phone paid, so the place is matched there and not where the app is opened.
    if let here = await lastPosition() {
      entry["lat"] = String(here.coordinate.latitude)
      entry["lng"] = String(here.coordinate.longitude)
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

  /// The phone's last known position if it is recent and fairly precise. It is the one iOS
  /// already has (visit detection keeps it fresh), so the action does not wait for a new fix.
  @MainActor
  private static func lastPosition() -> CLLocation? {
    guard let location = CLLocationManager().location,
      abs(location.timestamp.timeIntervalSinceNow) < maxAge,
      location.horizontalAccuracy >= 0, location.horizontalAccuracy < maxAccuracy
    else { return nil }
    return location
  }

  private static let maxAge: TimeInterval = 10 * 60
  private static let maxAccuracy: CLLocationAccuracy = 500
}
