import ExpoModulesCore

/// Hands the app the payments "Registrer Amex-betaling" / "Registrer annen betaling" saved
/// (plugins/payment-intent/PaymentInbox.swift). Both run in the app's process and share
/// `UserDefaults.standard`; the key must match `PaymentInbox.key` there.
public class PaymentInboxModule: Module {
  private static let key = "amexbutikker.pendingPayments"

  public func definition() -> ModuleDefinition {
    Name("PaymentInbox")

    /// The saved payments, oldest first, as link parameters; the inbox is empty afterwards.
    Function("takeAll") { () -> [[String: String]] in
      let defaults = UserDefaults.standard
      let saved = defaults.array(forKey: Self.key) as? [[String: String]] ?? []
      defaults.removeObject(forKey: Self.key)
      return saved
    }
  }
}
