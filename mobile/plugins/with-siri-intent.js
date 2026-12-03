// Adds the "Ask LiveKaart" Siri App Intent to the iOS app target at prebuild.
// The ios/ folder is generated (not committed), so the Swift file lives in
// plugins/siri and is copied in and linked here on every prebuild.
const fs = require("fs")
const path = require("path")
const { IOSConfig, withDangerousMod, withXcodeProject } = require("@expo/config-plugins")

const FILE = "AskLiveKaartIntent.swift"

function withSiriIntent(config) {
  config = withDangerousMod(config, ["ios", async (cfg) => {
    const name = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
    fs.copyFileSync(path.join(__dirname, "siri", FILE), path.join(cfg.modRequest.platformProjectRoot, name, FILE))
    return cfg
  }])
  return withXcodeProject(config, (cfg) => {
    const name = IOSConfig.XcodeUtils.getProjectName(cfg.modRequest.projectRoot)
    const filepath = `${name}/${FILE}`
    if (!cfg.modResults.hasFile(filepath)) {
      IOSConfig.XcodeUtils.addBuildSourceFileToGroup({ filepath, groupName: name, project: cfg.modResults })
    }
    return cfg
  })
}

module.exports = withSiriIntent
