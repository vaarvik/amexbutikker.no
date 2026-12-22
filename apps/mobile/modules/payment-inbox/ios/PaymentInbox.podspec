Pod::Spec.new do |s|
  s.name           = 'PaymentInbox'
  s.version        = '1.0.0'
  s.summary        = 'Payments saved by the Shortcuts payment action, for amexbutikker'
  s.description    = 'Reads and clears the payments the App Intents saved while the app was closed.'
  s.author         = 'amexbutikker'
  s.homepage       = 'https://github.com/vaarvik/amexbutikker.no'
  s.license        = { :type => 'UNLICENSED' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { :git => '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
end
