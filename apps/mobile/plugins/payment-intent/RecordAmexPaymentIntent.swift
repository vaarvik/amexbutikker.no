import AppIntents

/// "Registrer Amex-betaling": the action a Shortcuts "Transaksjon" automation runs after an
/// Apple Pay payment. It saves the payment for the app and posts "Privat eller felles?"; the app
/// handles it as the `amexbutikker://paid?merchant=…&amount=…` link when it next becomes active
/// (docs/wallet-shortcut.md). The amount goes to Bonus on the phone; only the merchant name and
/// position reach the API.
@available(iOS 16.0, *)
struct RecordAmexPaymentIntent: AppIntent {
  static var title: LocalizedStringResource = "Registrer Amex-betaling"
  static var description = IntentDescription(
    "Sender et varsel: privat eller felles? Stedet og beløpet lagres når du åpner Tar de Amex?."
  )
  static var openAppWhenRun: Bool = false

  @Parameter(title: "Forhandler")
  var merchant: String

  @Parameter(title: "Beløp")
  var amount: String?

  static var parameterSummary: some ParameterSummary {
    Summary("Registrer betaling hos \(\.$merchant) på \(\.$amount)")
  }

  func perform() async throws -> some IntentResult {
    let paid = [merchant, amount].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
    await PaymentInbox.add(
      ["merchant": merchant, "amount": amount],
      title: "Betalt: \(paid)",
      body: "Privat eller felles? Trykk for å velge."
    )
    return .result()
  }
}
