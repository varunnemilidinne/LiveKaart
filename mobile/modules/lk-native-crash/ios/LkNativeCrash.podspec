Pod::Spec.new do |s|
  s.name           = 'LkNativeCrash'
  s.version        = '1.0.0'
  s.summary        = 'Native crash and hang reports via MetricKit'
  s.author         = 'LiveKaart'
  s.homepage       = 'https://livekaart.com'
  s.license        = 'MIT'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'MetricKit'
  s.source_files   = '**/*.swift'
end
