import AppIntents

/// "Registrer annen betaling": run by a second "Transaksjon" automation for the user's other
/// cards. It saves `merchant=…&card=other` for the app, which asks "Tok de ikke Amex?" when it
/// next becomes active instead of saving anything. Paying with another card says nothing about Amex by itself.
@available(iOS 16.0, *)
struct RecordOtherPaymentIntent: AppIntent {
  static var title: LocalizedStringResource = "Registrer annen betaling"
  static var description = IntentDescription(
    "Spør om stedet ikke tok Amex neste gang du åpner Tar de Amex?. Beløpet lagres ikke."
  )
  static var openAppWhenRun: Bool = false

  @Parameter(title: "Forhandler")
  var merchant: String

  static var parameterSummary: some ParameterSummary {
    Summary("Registrer annen betaling hos \(\.$merchant)")
  }

  func perform() async throws -> some IntentResult {
    // No notification: most payments with another card need no answer.
    await PaymentInbox.add(["merchant": merchant, "card": "other"])
    return .result()
  }
}
