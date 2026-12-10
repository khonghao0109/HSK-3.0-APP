# Local Expo module (M7.5b Pha A), shaped as Expo's own module podspecs. Vision is part of iOS: nothing is downloaded.
Pod::Spec.new do |s|
  s.name           = 'HanziOcr'
  s.version        = '0.1.0'
  s.summary        = 'Chinese text recognition on the device with Apple Vision'
  s.license        = 'UNLICENSED'
  s.author         = 'Hán Lộ'
  s.homepage       = 'https://hanlo.invalid'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'Vision', 'ImageIO'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
