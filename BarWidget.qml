import QtQuick
import Quickshell
import Quickshell.Io
import qs.Commons
import qs.Ui
import "Model.js" as Model

BarWidget {
  id: root
  moduleName: "io.github.lukebest.omarsync"

  readonly property string cliPath: Model.pathFromUrl(Qt.resolvedUrl("bin/omarsync"))
  readonly property string manifestPath: Model.pathFromUrl(Qt.resolvedUrl("manifest.json"))
  property string version: ""
  readonly property int outputLimit: 65536
  readonly property int statusDeadlineMs: 90000
  readonly property int localStatusDeadlineMs: 15000
  readonly property int pushDeadlineMs: 300000

  property var status: ({})
  property bool statusReady: false
  property bool statusAborted: false
  property string statusError: ""
  property int rememberedAutoMin: 30
  readonly property bool busy: statusProcess.running || localStatusProcess.running || pushProcess.running || status.running === true

  function trustedEnvironment() {
    var env = {
      "HOME": Quickshell.env("HOME") || "",
      "PATH": "/usr/bin:/bin:/usr/sbin:/usr/share/omarchy/bin",
      "LANG": "C.UTF-8",
      "LC_ALL": "C.UTF-8",
      "OMARCHY_PATH": "/usr/share/omarchy",
      "OMARSYNC_NOTIFY": root.settingBool("notify", true) ? "1" : "0",
      "OMARSYNC_FAST_SHIM": "1"
    }
    var names = [
      "http_proxy", "https_proxy", "all_proxy", "no_proxy",
      "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "NO_PROXY"
    ]
    for (var i = 0; i < names.length; i++) {
      var value = Quickshell.env(names[i]) || ""
      if (value !== "")
        env[names[i]] = value
    }
    return env
  }

  function boundedText(value) {
    var text = String(value || "")
    if (text.length > root.outputLimit)
      return text.substring(0, root.outputLimit)
    return text
  }

  function armProcess(proc) {
    proc.clearEnvironment = true
    proc.environment = root.trustedEnvironment()
  }

  function trustedCommand(args) {
    var command = [root.cliPath]
    for (var index = 0; index < args.length; index++)
      command.push(String(args[index]))
    return command
  }

  function expireProcess(proc, message) {
    if (!proc.running)
      return
    if (proc === statusProcess || proc === localStatusProcess)
      root.statusAborted = true
    root.statusError = message
    proc.signal(15)
    Qt.callLater(function() {
      if (proc.running)
        proc.signal(9)
    })
  }

  readonly property bool dirty: status.dirty === true
  readonly property var icon: Model.iconState(root.status, root.statusError)

  onBusyChanged: if (!busy) button.textRotation = 0

  readonly property bool opened: panelLoader.item ? panelLoader.item.opened === true : false
  readonly property bool popoutSwitchClosing: panelLoader.item
    ? panelLoader.item.popoutSwitchClosing === true
    : false

  function open() {
    if (panelLoader.item) {
      panelLoader.item.open()
      root.refreshLocalStatus()
    }
  }

  function close() {
    if (panelLoader.item)
      panelLoader.item.close()
  }

  function toggle() {
    if (panelLoader.item) {
      var opening = panelLoader.item.opened !== true
      panelLoader.item.toggle()
      if (opening)
        root.refreshLocalStatus()
    }
  }

  function closeForPopoutSwitch() {
    if (panelLoader.item)
      panelLoader.item.closeForPopoutSwitch()
  }

  function injectPanel() {
    var target = panelLoader.item
    if (!target)
      return
    if ("bar" in target)
      target.bar = root.bar
    if ("settings" in target)
      target.settings = root.settings
    if ("anchorItem" in target)
      target.anchorItem = button
    if ("hostWidget" in target)
      target.hostWidget = root
  }

  function settingInt(name, fallback) {
    var value = root.setting(name, fallback)
    var parsed = parseInt(value, 10)
    return isNaN(parsed) ? fallback : parsed
  }

  function settingBool(name, fallback) {
    var value = root.setting(name, fallback)
    if (value === undefined || value === null || value === "")
      return fallback
    return value === true || value === "true"
  }

  function persistSettings(values) {
    var entry = { id: root.moduleName }
    for (var existing in root.settings) {
      if (existing !== "id")
        entry[existing] = root.settings[existing]
    }
    for (var key in values)
      entry[key] = values[key]
    root.settings = entry
    if (panelLoader.item && "settings" in panelLoader.item)
      panelLoader.item.settings = entry
    if (root.bar && root.bar.shell && typeof root.bar.shell.updateEntryInline === "function")
      root.bar.shell.updateEntryInline(root.moduleName, entry)
  }

  function applyStatus(text) {
    if (root.statusAborted) {
      root.statusAborted = false
      return
    }
    var parsed = Model.parseStatus(root.boundedText(text))
    if (!parsed) {
      root.statusError = "Could not read omarsync status"
      return
    }
    root.status = parsed
    root.statusReady = true
    root.statusError = parsed.error || ""
  }

  /** 秒级本地扫描(零网络,打开面板时自动刷新改动文件) */
  function refreshLocalStatus() {
    if (statusProcess.running || localStatusProcess.running || root.cliPath === "")
      return
    var home = Quickshell.env("HOME") || ""
    if (home === "")
      return
    root.statusAborted = false
    root.armProcess(localStatusProcess)
    localStatusProcess.command = root.trustedCommand(["status", "--local", "--json"])
    localStatusDeadline.restart()
    localStatusProcess.running = true
  }

  /** 完整扫描(含远端 GitHub fetch 与签名检查) */
  function refreshStatus() {
    if (statusProcess.running || root.cliPath === "")
      return
    var home = Quickshell.env("HOME") || ""
    if (home === "")
      return
    root.statusAborted = false
    root.armProcess(statusProcess)
    statusProcess.command = root.trustedCommand(["status", "--json"])
    statusDeadline.restart()
    statusProcess.running = true
  }

  function pushNow() {
    if (root.cliPath === "")
      return
    root.runInTerminal(root.quotedCli() + " push")
  }

  function autoPushNow() {
    if (pushProcess.running || root.cliPath === "")
      return
    var home = Quickshell.env("HOME") || ""
    if (home === "")
      return
    root.armProcess(pushProcess)
    pushProcess.command = root.trustedCommand(["push", "--yes"])
    pushDeadline.restart()
    pushProcess.running = true
  }

  function runInTerminal(shellCommand) {
    if (!root.bar || typeof root.bar.run !== "function")
      return
    root.bar.run("omarchy-launch-floating-terminal-with-presentation " + Model.shellQuote(shellCommand))
  }

  function quotedCli() {
    return Model.shellQuote(root.cliPath)
  }

  function login() {
    root.runInTerminal(root.quotedCli() + " login")
  }

  function setup() {
    root.runInTerminal(root.quotedCli() + " setup")
  }

  function openConflicts() {
    root.runInTerminal(root.quotedCli() + " conflicts")
  }

  function runDoctor() {
    root.runInTerminal(root.quotedCli() + " doctor")
  }

  function viewLog() {
    var home = Quickshell.env("HOME") || ""
    if (!root.bar || typeof root.bar.run !== "function" || home === "")
      return
    root.bar.run("omarchy-launch-editor " + Model.shellQuote(home + "/.local/state/omarsync/last.log"))
  }

  function pullAndApply() {
    var sha = Model.fullCommit(root.status.remoteCommit)
    if (sha === "")
      return
    root.runInTerminal(root.quotedCli() + " apply --commit " + sha)
  }

  function openGitHubRepo(repo) {
    if (!Model.safeRepo(repo) || !root.bar || typeof root.bar.run !== "function")
      return
    root.bar.run("xdg-open " + Model.shellQuote("https://github.com/" + repo))
  }

  function openRepo() {
    root.openGitHubRepo(root.status.repo)
  }

  function openDotRepo() {
    var repo = root.status.dotRepo
    var branch = String(root.status.dotBranch || "dotfiles")
    if (!Model.safeRepo(repo) || !/^[A-Za-z0-9._-]+$/.test(branch))
      return
    if (!root.bar || typeof root.bar.run !== "function")
      return
    root.bar.run("xdg-open " + Model.shellQuote("https://github.com/" + repo + "/tree/" + branch))
  }

  function changedFiles() {
    var files = root.status && root.status.changedFiles ? root.status.changedFiles : []
    return files.length ? files : []
  }

  function openFile(rel) {
    var home = Quickshell.env("HOME") || ""
    var clean = String(rel || "")
    if (!root.bar || typeof root.bar.run !== "function" || home === "" || clean === "" || clean.indexOf("..") !== -1 || clean.charAt(0) === "/")
      return
    root.bar.run("omarchy-launch-editor " + Model.shellQuote(home + "/" + clean))
  }

  function openChanges() {
    var home = Quickshell.env("HOME") || ""
    var files = root.changedFiles()
    if (!root.bar || typeof root.bar.run !== "function" || home === "" || files.length === 0)
      return
    var parts = []
    var limit = Math.min(files.length, 10)
    for (var i = 0; i < limit; i++) {
      var rel = String(files[i])
      if (rel.indexOf("..") === -1 && rel.charAt(0) !== "/")
        parts.push(Model.shellQuote(home + "/" + rel))
    }
    if (parts.length > 0)
      root.bar.run("omarchy-launch-editor " + parts.join(" "))
  }

  function editScope() {
    var home = Quickshell.env("HOME") || ""
    if (!root.bar || typeof root.bar.run !== "function" || home === "")
      return
    root.bar.run("omarchy-launch-editor " + Model.shellQuote(home + "/.config/omarsync/scope"))
  }

  function toggleAutoPush() {
    var current = root.settingInt("autoPushIntervalMin", 0)
    if (current > 0) {
      root.rememberedAutoMin = current
      root.persistSettings({ autoPushIntervalMin: 0 })
    } else {
      var restored = root.rememberedAutoMin > 0 ? root.rememberedAutoMin : 30
      root.persistSettings({ autoPushIntervalMin: restored })
    }
  }

  function toggleNotify() {
    root.persistSettings({ notify: !root.settingBool("notify", true) })
  }

  function setScanInterval(seconds) {
    var next = parseInt(seconds, 10)
    if (isNaN(next) || next < 0)
      next = 0
    root.persistSettings({ refreshIntervalSec: next })
  }

  function setLanguage(lang) {
    var next = (lang === "zh" || lang === "en") ? lang : ""
    root.persistSettings({ language: next })
  }

  implicitWidth: button.implicitWidth
  implicitHeight: button.implicitHeight

  onBarChanged: injectPanel()
  onSettingsChanged: injectPanel()

  readonly property int scanIntervalSec: Math.max(0, root.settingInt("refreshIntervalSec", 3600))

  Timer {
    interval: root.scanIntervalSec > 0 ? root.scanIntervalSec * 1000 : 3600000
    running: root.scanIntervalSec > 0
    repeat: true
    triggeredOnStart: true
    onTriggered: root.refreshStatus()
  }

  Timer {
    interval: Math.max(1, root.settingInt("autoPushIntervalMin", 0)) * 60000
    running: root.settingInt("autoPushIntervalMin", 0) > 0
    repeat: true
    onTriggered: root.autoPushNow()
  }

  Timer {
    id: localStatusDeadline
    interval: root.localStatusDeadlineMs
    repeat: false
    onTriggered: root.expireProcess(localStatusProcess, "local status timed out")
  }

  Timer {
    id: statusDeadline
    interval: root.statusDeadlineMs
    repeat: false
    onTriggered: root.expireProcess(statusProcess, "status timed out")
  }

  Timer {
    id: pushDeadline
    interval: root.pushDeadlineMs
    repeat: false
    onTriggered: root.expireProcess(pushProcess, "push timed out")
  }

  Process {
    id: localStatusProcess
    running: false
    clearEnvironment: true
    stdout: StdioCollector {
      waitForEnd: true
      onDataChanged: {
        if (text.length > root.outputLimit)
          root.expireProcess(localStatusProcess, "status output exceeded the limit")
      }
      onStreamFinished: root.applyStatus(text)
    }
    stderr: StdioCollector {
      id: localStatusErr
      waitForEnd: true
      onDataChanged: {
        if (text.length > root.outputLimit)
          root.expireProcess(localStatusProcess, "status output exceeded the limit")
      }
    }
    onExited: function(exitCode, exitStatus) {
      localStatusDeadline.stop()
      var message = root.boundedText(localStatusErr.text).trim()
      if (exitCode !== 0 && message !== "" && !root.statusAborted)
        root.statusError = message
    }
  }

  Process {
    id: statusProcess
    running: false
    clearEnvironment: true
    stdout: StdioCollector {
      id: statusOut
      waitForEnd: true
      onDataChanged: {
        if (text.length > root.outputLimit)
          root.expireProcess(statusProcess, "status output exceeded the limit")
      }
      onStreamFinished: root.applyStatus(text)
    }
    stderr: StdioCollector {
      id: statusErr
      waitForEnd: true
      onDataChanged: {
        if (text.length > root.outputLimit)
          root.expireProcess(statusProcess, "status output exceeded the limit")
      }
    }
    onExited: function(exitCode, exitStatus) {
      statusDeadline.stop()
      var message = root.boundedText(statusErr.text).trim()
      if (exitCode !== 0 && message !== "" && !root.statusAborted)
        root.statusError = message
    }
  }

  Process {
    id: pushProcess
    running: false
    clearEnvironment: true
    stdout: StdioCollector {
      waitForEnd: true
      onDataChanged: {
        if (text.length > root.outputLimit)
          root.expireProcess(pushProcess, "push output exceeded the limit")
      }
    }
    stderr: StdioCollector {
      id: pushErr
      waitForEnd: true
      onDataChanged: {
        if (text.length > root.outputLimit)
          root.expireProcess(pushProcess, "push output exceeded the limit")
      }
    }
    onExited: function(exitCode, exitStatus) {
      pushDeadline.stop()
      var message = root.boundedText(pushErr.text).trim()
      if (exitCode !== 0 && message !== "")
        root.statusError = message
      root.refreshStatus()
    }
  }

  Component.onDestruction: {
    if (localStatusProcess.running)
      localStatusProcess.signal(9)
    if (statusProcess.running)
      statusProcess.signal(9)
    if (pushProcess.running)
      pushProcess.signal(9)
  }

  readonly property string statusPath: (Quickshell.env("HOME") || "") + "/.local/state/omarsync/status.json"

  FileView {
    path: root.manifestPath
    watchChanges: true
    printErrors: false
    onLoaded: root.version = Model.pluginVersion(text())
    onFileChanged: reload()
  }

  FileView {
    path: root.statusPath
    watchChanges: true
    printErrors: false
    onLoaded: {
      if (String(text()).trim() !== "")
        root.applyStatus(text())
    }
    onFileChanged: reload()
  }

  Loader {
    id: panelLoader
    active: true
    source: Qt.resolvedUrl("Panel.qml")
    visible: false
    onLoaded: {
      root.injectPanel()
      Qt.callLater(root.injectPanel)
    }
  }

  BarIconButton {
    id: button
    anchors.fill: parent
    bar: root.bar
    text: root.icon.glyph
    dimmed: root.icon.dimmed
    active: root.icon.alert
    tooltipText: {
      var line = root.version !== "" ? ("Omarsync " + Model.plainText(root.version, 32)) : "Omarsync"
      if (root.busy)
        return line + " · working…"
      var sentence = Model.plainText(Model.statusSentence(root.status))
      if (root.statusError !== "")
        sentence = "Issue: " + Model.plainText(String(root.statusError).split("\n")[0], 140)
      var hint = "\nLeft: panel · Middle: push · Right: scan now"
      var when = root.status.lastPush && root.status.lastPush.time
        ? Model.relativeTime(root.status.lastPush.time)
        : ""
      if (when !== "")
        return line + " · " + sentence + " · last push " + Model.plainText(when, 40) + hint
      return line + " · " + sentence + hint
    }

    RotationAnimation on textRotation {
      from: 0
      to: 360
      duration: Style.duration(1200)
      loops: Animation.Infinite
      running: root.busy
    }

    onPressed: function(buttonCode) {
      if (buttonCode === Qt.MiddleButton)
        root.pushNow()
      else if (buttonCode === Qt.RightButton)
        root.refreshStatus()
      else if (buttonCode === Qt.LeftButton)
        root.toggle()
    }
  }
}
